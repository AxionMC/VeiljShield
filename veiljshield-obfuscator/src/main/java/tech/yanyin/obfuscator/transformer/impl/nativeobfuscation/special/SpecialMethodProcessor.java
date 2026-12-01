package tech.yanyin.obfuscator.transformer.impl.nativeobfuscation.special;

import tech.yanyin.obfuscator.transformer.impl.nativeobfuscation.MethodContext;

public interface SpecialMethodProcessor {
    String preProcess(MethodContext context);
    void postProcess(MethodContext context);
}
