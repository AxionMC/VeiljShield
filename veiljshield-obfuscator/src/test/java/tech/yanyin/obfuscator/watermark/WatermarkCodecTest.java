package tech.yanyin.obfuscator.watermark;

import org.junit.jupiter.api.Test;
import tech.yanyin.obfuscator.branding.WatermarkCodec;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class WatermarkCodecTest {
    @Test
    void roundTripsUnicodeAttribution() {
        var details = new WatermarkCodec.Details("v1", "砚隐", "玄枢盾", Instant.parse("2026-12-01T00:00:00Z"));
        String marker = WatermarkCodec.encode(details);
        assertEquals(details.text(), WatermarkCodec.decode(marker).orElseThrow());
        assertTrue(marker.startsWith("VEILJSHIELD:WATERMARK:1:"));
    }

    @Test
    void rejectsChangedPayloadAndTruncatedData() {
        String marker = WatermarkCodec.encode(new WatermarkCodec.Details("v1", "YanYin", "Protected", Instant.EPOCH));
        int payloadStart = WatermarkCodec.PREFIX.length();
        char replacement = marker.charAt(payloadStart) == 'A' ? 'B' : 'A';
        String changed = marker.substring(0, payloadStart) + replacement + marker.substring(payloadStart + 1);
        assertTrue(WatermarkCodec.decode(changed).isEmpty());
        assertTrue(WatermarkCodec.decode(marker.substring(0, marker.lastIndexOf('.'))).isEmpty());
        assertTrue(WatermarkCodec.decode("unrelated constant").isEmpty());
    }

    @Test
    void normalizesLineBreaksInUserText() {
        var details = new WatermarkCodec.Details("v1", "name\nforged=value", "a\rb", Instant.EPOCH);
        assertEquals("name forged=value", details.owner());
        assertEquals("a b", details.message());
    }
}
