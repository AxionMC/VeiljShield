package tech.yanyin.obfuscator.watermark;

import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassWriter;
import tech.yanyin.obfuscator.VeilJShield;
import tech.yanyin.obfuscator.branding.WatermarkCodec;
import tech.yanyin.obfuscator.config.Config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import java.util.jar.JarOutputStream;
import java.util.jar.Manifest;

/** Adds final attribution after the last engine without rewriting method bodies or stack frames. */
public final class JarWatermarker {
    private JarWatermarker() { }

    public static void stamp(Path file, Config configuration) throws IOException {
        WatermarkSettings settings = WatermarkSettings.read(configuration);
        if (!settings.enabled()) return;
        String marker = settings.marker();
        Path temporary = Files.createTempFile(file.toAbsolutePath().getParent(), ".veiljshield-watermark-", ".jar");
        boolean published = false;
        try {
            try (JarFile input = new JarFile(file.toFile())) {
                Manifest original = input.getManifest();
                Manifest manifest = original == null ? new Manifest() : new Manifest(original);
                manifest.getMainAttributes().putValue("Manifest-Version", "1.0");
                manifest.getMainAttributes().putValue("VeilJShield-Version", VeilJShield.VERSION);
                manifest.getMainAttributes().putValue("VeilJShield-Watermark", "1");
                manifest.getMainAttributes().keySet().removeIf(k -> k.toString().toUpperCase(Locale.ROOT).contains("-DIGEST"));
                manifest.getEntries().values().forEach(a -> a.keySet().removeIf(k -> k.toString().toUpperCase(Locale.ROOT).contains("-DIGEST")));
                try (JarOutputStream output = new JarOutputStream(Files.newOutputStream(temporary), manifest)) {
                    output.setComment("VeilJ Shield | YanYin | " + VeilJShield.VERSION);
                    int stamped = 0;
                    var entries = input.entries();
                    while (entries.hasMoreElements()) {
                        JarEntry entry = entries.nextElement();
                        String name = entry.getName();
                        if ("META-INF/MANIFEST.MF".equalsIgnoreCase(name) || WatermarkCodec.RESOURCE.equals(name) || signature(name)) continue;
                        JarEntry copy = new JarEntry(name);
                        if (entry.getTime() >= 0) copy.setTime(entry.getTime());
                        output.putNextEntry(copy);
                        try (var stream = input.getInputStream(entry)) {
                            if (!entry.isDirectory() && name.endsWith(".class") && !name.endsWith("module-info.class") && stamped < settings.copies()) {
                                ClassReader reader = new ClassReader(stream.readAllBytes());
                                ClassWriter writer = new ClassWriter(reader, 0);
                                writer.newUTF8(marker);
                                reader.accept(writer, 0);
                                output.write(writer.toByteArray());
                                stamped++;
                            } else {
                                stream.transferTo(output);
                            }
                        }
                        output.closeEntry();
                    }
                    output.putNextEntry(new JarEntry(WatermarkCodec.RESOURCE));
                    output.write(marker.getBytes(StandardCharsets.UTF_8));
                    output.closeEntry();
                }
            }
            try {
                Files.move(temporary, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING);
            }
            published = true;
        } finally {
            if (!published) Files.deleteIfExists(temporary);
        }
    }

    private static boolean signature(String name) {
        String upper = name.toUpperCase(Locale.ROOT);
        return upper.startsWith("META-INF/") && (upper.endsWith(".SF") || upper.endsWith(".RSA")
                || upper.endsWith(".DSA") || upper.endsWith(".EC") || upper.startsWith("META-INF/SIG-"));
    }
}
