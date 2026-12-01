package tech.yanyin.obfuscator.trace;

import tech.yanyin.obfuscator.branding.WatermarkCodec;

import java.io.DataInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.jar.JarFile;

/** Reads versioned VeilJ Shield attribution without loading protected classes. */
public class Tracer {
    private final File input;

    public Tracer(File input) {
        this.input = input;
    }

    public Set<String> trace() {
        Set<String> results = new LinkedHashSet<>();
        try (JarFile jar = new JarFile(input)) {
            var resource = jar.getJarEntry(WatermarkCodec.RESOURCE);
            if (resource != null) {
                try (var stream = jar.getInputStream(resource)) {
                    WatermarkCodec.decode(new String(stream.readNBytes(16385), StandardCharsets.UTF_8)).ifPresent(results::add);
                }
            }
            var entries = jar.entries();
            while (entries.hasMoreElements()) {
                var entry = entries.nextElement();
                if (entry.isDirectory() || !entry.getName().endsWith(".class")) continue;
                try (DataInputStream stream = new DataInputStream(jar.getInputStream(entry))) {
                    if (stream.readInt() != 0xCAFEBABE) continue;
                    stream.skipNBytes(4);
                    int count = stream.readUnsignedShort();
                    for (int index = 1; index < count; index++) {
                        int tag = stream.readUnsignedByte();
                        switch (tag) {
                            case 1 -> WatermarkCodec.decode(stream.readUTF()).ifPresent(results::add);
                            case 3, 4 -> stream.skipNBytes(4);
                            case 5, 6 -> { stream.skipNBytes(8); index++; }
                            case 7, 8, 16, 19, 20 -> stream.skipNBytes(2);
                            case 9, 10, 11, 12, 17, 18 -> stream.skipNBytes(4);
                            case 15 -> stream.skipNBytes(3);
                            default -> throw new IOException("Unknown constant-pool tag " + tag + " in " + entry.getName());
                        }
                    }
                }
            }
            return results;
        } catch (IOException failure) {
            throw new IllegalStateException("Cannot read VeilJ Shield watermark: " + input, failure);
        }
    }
}
