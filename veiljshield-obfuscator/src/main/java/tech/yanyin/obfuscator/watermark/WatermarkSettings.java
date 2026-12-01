package tech.yanyin.obfuscator.watermark;

import tech.yanyin.obfuscator.VeilJShield;
import tech.yanyin.obfuscator.branding.WatermarkCodec;
import tech.yanyin.obfuscator.config.Config;

import java.time.Instant;
import java.util.Map;

public record WatermarkSettings(boolean enabled, String owner, String message, int copies) {
    public static WatermarkSettings read(Config configuration) {
        Object value = configuration.get("watermark");
        if (value == null) return new WatermarkSettings(true, "YanYin", "Protected by VeilJ Shield", 3);
        if (!(value instanceof Map<?, ?> settings)) throw new IllegalArgumentException("watermark must be a mapping");
        Object enabled = settings.get("enabled");
        if (enabled != null && !(enabled instanceof Boolean)) throw new IllegalArgumentException("watermark.enabled must be boolean");
        Object copies = settings.get("copies");
        int count = copies == null ? 3 : Integer.parseInt(copies.toString());
        if (count < 1 || count > 32) throw new IllegalArgumentException("watermark.copies must be between 1 and 32");
        return new WatermarkSettings(enabled == null || (Boolean) enabled,
                text(settings, "owner", "YanYin"), text(settings, "text", "Protected by VeilJ Shield"), count);
    }

    public String marker() {
        return WatermarkCodec.encode(new WatermarkCodec.Details(VeilJShield.VERSION, owner, message, Instant.now()));
    }

    private static String text(Map<?, ?> values, String key, String fallback) {
        Object value = values.get(key);
        return value == null ? fallback : value.toString();
    }
}
