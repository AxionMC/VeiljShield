package dev.jnic;

import dev.jnic.pipeline.Options;
import dev.jnic.pipeline.Rewriter;
import dev.jnic.util.Log;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

public final class JnicMain {
    private static final String USAGE =
            "java -jar VeilJShield-JNIC.jar <inputJAR> <outputJAR> <configFile> [-debug]";

    public static void main(String[] args) {
        System.exit(run(args));
    }

    public static int run(String[] args) {
        System.out.println();
        System.out.println("JNIC Java Obfuscator 3.7.0");
        System.out.println(" ~ (c) +Vincent Tang 2020-2023");
        System.out.println();
        System.out.println();

        if (args == null || (args.length != 3 && args.length != 4)) {
            System.err.println("Incorrect number of arguments");
            System.err.println(USAGE);
            return 2;
        }
        if (args.length == 4 && !"-debug".equals(args[3])) {
            System.err.println("Unknown option: " + args[3]);
            System.err.println(USAGE);
            return 2;
        }
        Log.setDebug(args.length == 4);

        Path input = Paths.get(args[0]).toAbsolutePath().normalize();
        Path output = Paths.get(args[1]).toAbsolutePath().normalize();
        Path config = Paths.get(args[2]).toAbsolutePath().normalize();
        if (!Files.isRegularFile(input) || !Files.isReadable(input)) {
            System.err.println("Input JAR is not readable: " + input);
            return 2;
        }
        if (!Files.isRegularFile(config) || !Files.isReadable(config)) {
            System.err.println("Configuration file is not readable: " + config);
            return 2;
        }
        if (input.equals(output)) {
            System.err.println("Input and output JAR must be different files");
            return 2;
        }

        Path outputParent = output.getParent();
        if (outputParent != null && !Files.isDirectory(outputParent)) {
            System.err.println("Output directory does not exist: " + outputParent);
            return 2;
        }

        try {
            process(input, output, config, null, args.length == 4, 1800);
            return 0;
        } catch (Exception failure) {
            System.err.println("Failed to inspect input: " + failure.getMessage());
            if (args.length == 4) {
                failure.printStackTrace(System.err);
            }
            return 1;
        }
    }

    /** In-process host API. Only the native Zig compiler starts a child process. */
    public static synchronized void process(Path input, Path output, Path config, Path compilerOverride,
                                             boolean debug, long nativeTimeoutSeconds) throws Exception {
        input = input.toAbsolutePath().normalize();
        output = output.toAbsolutePath().normalize();
        config = config.toAbsolutePath().normalize();
        if (!Files.isRegularFile(input) || !Files.isReadable(input)) throw new IOException("Input JAR is not readable: " + input);
        if (!Files.isRegularFile(config) || !Files.isReadable(config)) throw new IOException("Configuration is not readable: " + config);
        if (input.equals(output) || (Files.exists(output) && Files.isSameFile(input, output))) {
            throw new IOException("Input and output must be different files");
        }
        if (nativeTimeoutSeconds < 1) throw new IllegalArgumentException("Native compile timeout must be positive");
        Path compiler = compilerOverride == null ? findCompiler() : compilerOverride.toAbsolutePath().normalize();
        if (compiler == null || !Files.isRegularFile(compiler)) throw new IOException("No usable Zig compiler found");
        Files.createDirectories(output.getParent());
        Log.setDebug(debug);
        Log.info("Embedded JNIC / VeilJ Shield; compiler: " + compiler);
        CliInspection inspection = inspect(input, config);
        Log.info("Selected up to " + inspection.methodCount + " methods in " + inspection.selectedClassCount + " classes");
        backupExisting(output);
        Rewriter.rewrite(input, output, config, compiler, inspection.targets, nativeTimeoutSeconds);
    }

    private static void backupExisting(Path output) throws IOException {
        if (!Files.exists(output)) {
            return;
        }
        Path backup = output.resolveSibling(output.getFileName() + ".BACKUP");
        Files.deleteIfExists(backup);
        Files.move(output, backup);
        Log.warn(output + " already exists, renamed to " + backup);
    }

    private static CliInspection inspect(Path input, Path config) throws Exception {
        dev.jnic.pipeline.Config selection = dev.jnic.pipeline.Config.readSelection(config);
        int classes = 0;
        int resources = 0;
        int selectedClasses = 0;
        int methods = 0;
        try (JarFile jar = new JarFile(input.toFile())) {
            Enumeration<JarEntry> entries = jar.entries();
            while (entries.hasMoreElements()) {
                JarEntry entry = entries.nextElement();
                if (entry.isDirectory()) {
                    continue;
                }
                if (entry.getName().endsWith(".class")) {
                    classes++;
                    int selected = countTranslatableMethods(jar, entry, selection);
                    if (selected > 0) {
                        selectedClasses++;
                    }
                    methods += selected;
                } else {
                    resources++;
                }
            }
        }

        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        Element root = factory.newDocumentBuilder().parse(config.toFile()).getDocumentElement();
        if (!"jnic".equals(root.getTagName())) {
            throw new IllegalArgumentException("configuration root must be <jnic>");
        }
        ArrayList<String> targets = new ArrayList<>();
        NodeList nodes = root.getElementsByTagName("target");
        for (int index = 0; index < nodes.getLength(); index++) {
            Node node = nodes.item(index);
            String value = node.getTextContent().trim();
            if (!value.isEmpty()) {
                targets.add(value);
            }
        }
        if (targets.isEmpty()) {
            targets.add(platformTarget());
        }

        Options options = Options.INSTANCE;
        Element optionsElement = firstChild(root, "options");
        {
            options.setStringObfuscationEnabled(booleanElement(optionsElement, "stringObf", false));
            options.setFlowObfuscationEnabled(booleanElement(optionsElement, "flowObf", false));
            options.setNativeIntegrityEnabled(booleanElement(optionsElement, "nativeIntegrity", false));
            options.setJarIntegrityEnabled(booleanElement(optionsElement, "jarIntegrity", false));
            options.setAntiDebugEnabled(booleanElement(optionsElement, "antiDebug", false));
            options.setUseIntrinsicsEnabled(booleanElement(optionsElement, "useIntrinsics", false));
            options.setFastCompileEnabled(booleanElement(optionsElement, "fastCompile", false));
        }

        return new CliInspection(classes, resources, selectedClasses, methods, targets);
    }

    private static Element firstChild(Element parent, String name) {
        for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
            if (child.getNodeType() == Node.ELEMENT_NODE && name.equals(child.getNodeName())) {
                return (Element) child;
            }
        }
        return null;
    }

    private static boolean booleanElement(Element parent, String name, boolean fallback) {
        Element element = parent == null ? null : firstChild(parent, name);
        if (element == null) {
            return fallback;
        }
        String value = element.getTextContent().trim();
        if (value.isEmpty()) {
            return fallback;
        }
        return Boolean.parseBoolean(value);
    }

    private static int countTranslatableMethods(JarFile jar, JarEntry entry,
                                                dev.jnic.pipeline.Config selection) throws IOException {
        if (entry.getName().startsWith("dev/jnic/loader/") || entry.getName().endsWith("module-info.class")
                || entry.getName().endsWith("package-info.class")) return 0;
        org.objectweb.asm.tree.ClassNode node = new org.objectweb.asm.tree.ClassNode();
        try (java.io.InputStream in = jar.getInputStream(entry)) {
            new org.objectweb.asm.ClassReader(in).accept(node, 0);
        }
        int unsupported = org.objectweb.asm.Opcodes.ACC_INTERFACE | org.objectweb.asm.Opcodes.ACC_ANNOTATION
                | org.objectweb.asm.Opcodes.ACC_MODULE;
        if ((node.access & unsupported) != 0) return 0;
        int count = 0;
        for (org.objectweb.asm.tree.MethodNode method : node.methods) {
            if (!"<init>".equals(method.name) && selection.isIncluded(node, method)
                    && dev.jnic.translate.NativeMethodTranslator.canTranslate(method)) count++;
        }
        return count;
    }

    private static Path findCompiler() {
        String configured = System.getenv("JNIC_ZIG");
        if (configured != null && !configured.isBlank()) {
            Path candidate = Paths.get(configured).toAbsolutePath().normalize();
            if (Files.isRegularFile(candidate)) {
                return candidate;
            }
        }
        Path current = Paths.get("").toAbsolutePath().normalize();
        for (Path directory = current; directory != null; directory = directory.getParent()) {
            Path bundled = directory.resolve("zig-x86_64-windows-0.17.1")
                    .resolve(isWindows() ? "zig.exe" : "zig");
            if (Files.isRegularFile(bundled)) {
                return bundled;
            }
        }
        String path = System.getenv("PATH");
        if (path != null) {
            for (String item : path.split(File.pathSeparator)) {
                if (item.isBlank()) {
                    continue;
                }
                Path candidate = Paths.get(item).resolve(isWindows() ? "zig.exe" : "zig");
                if (Files.isRegularFile(candidate)) {
                    return candidate.toAbsolutePath().normalize();
                }
            }
        }
        return null;
    }

    private static String platformTarget() {
        String os = System.getProperty("os.name", "").toLowerCase();
        String arch = System.getProperty("os.arch", "").toLowerCase();
        String cpu = arch.contains("aarch64") || arch.contains("arm64") ? "AARCH64" : "X86_64";
        if (os.contains("win")) {
            return "WINDOWS_" + cpu;
        }
        if (os.contains("mac")) {
            return "MACOS_" + cpu;
        }
        return "LINUX_" + cpu;
    }

    private static boolean isWindows() {
        return System.getProperty("os.name", "").toLowerCase().contains("win");
    }

    private static final class CliInspection {
        final int classCount;
        final int resourceCount;
        final int selectedClassCount;
        final int methodCount;
        final ArrayList<String> targets;

        CliInspection(int classCount, int resourceCount, int selectedClassCount,
                      int methodCount, ArrayList<String> targets) {
            this.classCount = classCount;
            this.resourceCount = resourceCount;
            this.selectedClassCount = selectedClassCount;
            this.methodCount = methodCount;
            this.targets = targets;
        }
    }
}
