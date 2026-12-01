package tech.yanyin.obfuscator.transformer.addon;

import tech.yanyin.obfuscator.annotations.NativeObfuscation;
import tech.yanyin.obfuscator.branding.WatermarkCodec;
import tech.yanyin.obfuscator.watermark.WatermarkSettings;

import java.nio.charset.StandardCharsets;

@NativeObfuscation
public class Watermarking extends Addon {
    @Override
    public void transform() {
        WatermarkSettings settings = WatermarkSettings.read(obfuscator.getConfig());
        if (settings.enabled()) {
            obfuscator.resources.put(WatermarkCodec.RESOURCE, settings.marker().getBytes(StandardCharsets.UTF_8));
        }
    }
}
