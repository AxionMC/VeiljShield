package tech.yanyin.obfuscator.pipeline;

import com.zelix.klassmaster.KlassMaster;
import dev.jnic.JnicMain;
import tech.yanyin.obfuscator.VeilJShield;
import tech.yanyin.obfuscator.config.Config;
import tech.yanyin.obfuscator.watermark.JarWatermarker;

import java.io.File;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.jar.JarFile;
import java.util.stream.Collectors;

/** JDK 17 pipeline using engines compiled directly into the obfuscator. */
public final class PipelineRunner {
    private PipelineRunner() { }

    private enum Engine {
        VEILJ, ZKM, JNIC;

        static Engine parse(Object value) {
            String name = required(value == null ? null : value.toString(), "stage.engine");
            try {
                return valueOf(name.toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException unknown) {
                throw new IllegalArgumentException("Unknown embedded engine: " + name, unknown);
            }
        }
    }

    private record Stage(Engine engine, Path configuration, Map<String, Object> options) { }

    public static void printEngines() {
        System.out.println("veilj : embedded VeilJ bytecode and virtualization transformers");
        System.out.println("zkm   : embedded script engine, renaming, flow, strings, reflection and mapping logs");
        System.out.println("jnic  : embedded JNI translation, native strings/flow, target selection and compression");
        System.out.println("All Java engines are included in VeilJShield.jar and run on JDK 17 in this JVM.");
        System.out.println("JNIC additionally requires a Zig executable and JDK JNI headers.");
    }

    public static synchronized void run(File configurationFile, Config configuration) throws Exception {
        if (!configuration.has("pipeline")) {
            new VeilJShield(configuration).process();
            return;
        }
        Path base = configurationFile.toPath().toAbsolutePath().normalize().getParent();
        Map<String, Object> pipeline = configuration.getMap("pipeline");
        if (pipeline == null) throw new IllegalArgumentException("pipeline must be a mapping");
        rejectExternalOptions(pipeline, List.of("engines_directory", "java_executable", "timeout_seconds"));
        List<Stage> stages = stages(base, pipeline.get("stages"));
        Path input = resolve(base, required(configuration.getString("input"), "input"));
        Path output = resolve(base, required(configuration.getString("output"), "output"));
        verifyJar(input);
        if (input.equals(output) || (Files.exists(output) && Files.isSameFile(input, output))) {
            throw new IllegalArgumentException("Input and output must be different files");
        }
        boolean overwrite = bool(pipeline, "overwrite", false);
        if (Files.exists(output) && !overwrite) throw new IOException("Output already exists: " + output);
        boolean hasJnic = stages.stream().anyMatch(s -> s.engine() == Engine.JNIC);
        for (int index = 0; index < stages.size(); index++) {
            Stage stage = stages.get(index);
            requireFile(stage.configuration(), "Stage configuration");
            rejectExternalOptions(stage.options(), List.of("jar", "jvm_arguments", "arguments"));
            if (stage.engine() == Engine.JNIC && index != stages.size() - 1) {
                throw new IllegalArgumentException("JNIC must be the final engine so JNI registrations stay valid");
            }
            if (stage.engine() == Engine.VEILJ) {
                Config local = Config.readConfig(stage.configuration().toFile());
                if (local.has("pipeline")) throw new IllegalArgumentException("Nested pipelines are not supported");
                if (hasJnic && local.has("native_obfuscation")) {
                    throw new IllegalArgumentException("Choose one native backend: VeilJ native_obfuscation or JNIC");
                }
            }
        }
        Files.createDirectories(output.getParent());
        Path reports = resolve(base, string(pipeline, "reports_directory", output + ".reports"));
        Files.createDirectories(reports);
        Path work = Files.createTempDirectory(output.getParent(), ".veiljshield-");
        boolean success = false;
        try {
            Path current = input;
            for (int index = 0; index < stages.size(); index++) {
                Stage stage = stages.get(index);
                String label = "%02d-%s".formatted(index + 1, stage.engine().name().toLowerCase(Locale.ROOT));
                Path directory = Files.createDirectories(work.resolve(label));
                Path next = directory.resolve("output.jar");
                System.out.println("[VeilJ Shield] Embedded stage %d/%d: %s".formatted(index + 1, stages.size(), stage.engine()));
                switch (stage.engine()) {
                    case VEILJ -> {
                        Config local = Config.readConfig(stage.configuration().toFile());
                        local.add("input", current.toString());
                        local.add("output", next.toString());
                        // Stamp once after every engine has finished, using the pipeline watermark settings.
                        local.add("watermark", Map.of("enabled", false));
                        if (local.has("libraries")) {
                            local.add("libraries", strings(local.get("libraries"), "libraries").stream()
                                    .map(p -> resolve(stage.configuration().getParent(), p).toString()).toList());
                        }
                        if (local.has("input_mappings_file")) {
                            local.add("input_mappings_file", resolve(stage.configuration().getParent(), local.getString("input_mappings_file")).toString());
                        }
                        new VeilJShield(local).process();
                    }
                    case ZKM -> {
                        Path exported = Files.createDirectories(directory.resolve("saved"));
                        String script = Files.readString(stage.configuration())
                                .replace("@INPUT@", scriptPath(current))
                                .replace("@OUTPUT_DIR@", scriptPath(exported))
                                .replace("@OUTPUT@", scriptPath(exported.resolve(current.getFileName())))
                                .replace("@MAPPINGS@", scriptPath(reports.resolve(label + ".changelog")))
                                .replace("@CLASSPATH@", classpathStatement(base, stage.options()));
                        Path rendered = directory.resolve("pipeline.zkm");
                        Files.writeString(rendered, script);
                        KlassMaster.runEmbedded(rendered, base, reports.resolve(label + ".log"),
                                reports.resolve(label + "-trim.log"), bool(stage.options(), "verbose", false));
                        Path produced = exported.resolve(current.getFileName());
                        verifyJar(produced);
                        Files.move(produced, next);
                    }
                    case JNIC -> {
                        String zig = string(stage.options(), "zig", null);
                        long timeout = Long.parseLong(string(stage.options(), "native_compile_timeout_seconds", "1800"));
                        if (timeout < 1) throw new IllegalArgumentException("native_compile_timeout_seconds must be positive");
                        JnicMain.process(current, next, stage.configuration(), zig == null ? null : resolve(base, zig),
                                bool(stage.options(), "debug", false), timeout);
                    }
                }
                verifyJar(next);
                current = next;
            }
            JarWatermarker.stamp(current, configuration);
            verifyJar(current);
            try {
                if (overwrite) Files.move(current, output, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                else Files.move(current, output);
            } catch (AtomicMoveNotSupportedException unsupported) {
                Files.move(current, output, StandardCopyOption.REPLACE_EXISTING);
            }
            success = true;
            System.out.println("[VeilJ Shield] Output: " + output);
            System.out.println("[VeilJ Shield] Reports: " + reports);
        } finally {
            if (success && !bool(pipeline, "keep_intermediates", false)) cleanup(work);
            else System.out.println("[VeilJ Shield] Intermediate files retained: " + work);
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Stage> stages(Path base, Object value) {
        if (!(value instanceof List<?> values) || values.isEmpty()) throw new IllegalArgumentException("pipeline.stages must be a non-empty list");
        List<Stage> result = new ArrayList<>();
        for (Object element : values) {
            if (!(element instanceof Map<?, ?>)) throw new IllegalArgumentException("Every stage must be a mapping");
            Map<String, Object> options = (Map<String, Object>) element;
            Engine engine = Engine.parse(options.get("engine"));
            String key = engine == Engine.ZKM ? "script" : "config";
            result.add(new Stage(engine, resolve(base, required(string(options, key, null), key)), Map.copyOf(options)));
        }
        return List.copyOf(result);
    }

    private static String classpathStatement(Path base, Map<String, Object> stage) {
        List<String> libraries = strings(stage.get("libraries"), "libraries");
        if (libraries.isEmpty()) return "";
        return "classpath " + libraries.stream().map(p -> "\"" + scriptPath(resolve(base, p)) + "\"")
                .collect(Collectors.joining(" ")) + ";\n";
    }

    private static String scriptPath(Path path) {
        return path.toAbsolutePath().normalize().toString().replace('\\', '/').replace("\"", "\\\"");
    }

    private static Path resolve(Path base, String value) {
        Path path = Path.of(value);
        return (path.isAbsolute() ? path : base.resolve(path)).toAbsolutePath().normalize();
    }

    private static void requireFile(Path path, String label) throws IOException {
        if (!Files.isRegularFile(path) || !Files.isReadable(path)) throw new IOException(label + " is missing or unreadable: " + path);
    }

    private static void verifyJar(Path path) throws IOException {
        requireFile(path, "Stage JAR");
        try (JarFile jar = new JarFile(path.toFile())) {
            if (jar.stream().noneMatch(e -> !e.isDirectory() && e.getName().endsWith(".class"))) {
                throw new IOException("JAR contains no class files: " + path);
            }
        }
    }

    private static void cleanup(Path directory) {
        try (var paths = Files.walk(directory)) {
            for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
        } catch (IOException failure) {
            System.err.println("[VeilJ Shield] Intermediate files retained: " + directory + ": " + failure.getMessage());
        }
    }

    private static List<String> strings(Object value, String label) {
        if (value == null) return List.of();
        if (!(value instanceof List<?> values)) throw new IllegalArgumentException(label + " must be a list");
        return values.stream().map(item -> {
            if (!(item instanceof String text)) throw new IllegalArgumentException(label + " must contain strings");
            return text;
        }).toList();
    }

    private static String string(Map<String, Object> values, String key, String fallback) {
        Object value = values.get(key);
        return value == null ? fallback : value.toString();
    }

    private static String required(String value, String label) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException("Missing " + label);
        return value;
    }

    private static boolean bool(Map<String, Object> values, String key, boolean fallback) {
        Object value = values.get(key);
        if (value == null) return fallback;
        if (value instanceof Boolean flag) return flag;
        throw new IllegalArgumentException(key + " must be boolean");
    }

    private static void rejectExternalOptions(Map<String, Object> values, List<String> keys) {
        for (String key : keys) {
            if (values.containsKey(key)) throw new IllegalArgumentException("Remove external-engine option '" + key + "'; engines now run inside the JDK17 obfuscator");
        }
    }
}
