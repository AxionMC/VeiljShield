package tech.yanyin.obfuscator.branding;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Objects;
import java.util.Optional;

/** Versioned product attribution. The checksum detects corruption; it is not an ownership signature. */
public final class WatermarkCodec {
    public static final String PREFIX = "VEILJSHIELD:WATERMARK:1:";
    public static final String RESOURCE = "META-INF/veiljshield/watermark.txt";
    public static final String BRAND_MARKER = "VEILJSHIELD/JDK17/";

    private WatermarkCodec() { }

    public record Details(String version, String owner, String message, Instant createdAt) {
        public Details {
            version = clean(version);
            owner = clean(owner);
            message = clean(message);
            Objects.requireNonNull(createdAt, "createdAt");
        }

        public String text() {
            return "product=VeilJ Shield\nversion=%s\nauthor=YanYin\nowner=%s\ncreated_at=%s\nmessage=%s"
                    .formatted(version, owner, createdAt, message);
        }
    }

    public static String encode(Details details) {
        byte[] payload = details.text().getBytes(StandardCharsets.UTF_8);
        if (payload.length > 8192) throw new IllegalArgumentException("Watermark payload exceeds 8192 bytes");
        return PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(payload)
                + "." + HexFormat.of().formatHex(sha256(payload));
    }

    public static Optional<String> decode(String marker) {
        if (marker == null || !marker.startsWith(PREFIX) || marker.length() > 16384) return Optional.empty();
        int delimiter = marker.lastIndexOf('.');
        if (delimiter <= PREFIX.length()) return Optional.empty();
        try {
            byte[] payload = Base64.getUrlDecoder().decode(marker.substring(PREFIX.length(), delimiter));
            byte[] checksum = HexFormat.of().parseHex(marker.substring(delimiter + 1));
            if (payload.length > 8192 || !MessageDigest.isEqual(checksum, sha256(payload))) return Optional.empty();
            String text = new String(payload, StandardCharsets.UTF_8);
            return text.startsWith("product=VeilJ Shield\n") ? Optional.of(text) : Optional.empty();
        } catch (IllegalArgumentException malformed) {
            return Optional.empty();
        }
    }

    private static byte[] sha256(byte[] bytes) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("JDK 17 must provide SHA-256", impossible);
        }
    }

    private static String clean(String value) {
        return Objects.requireNonNullElse(value, "").replace('\r', ' ').replace('\n', ' ');
    }
}
