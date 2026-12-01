package tech.yanyin.obfuscator.transformer.impl.nativeobfuscation.instructions.inline.std;

import org.objectweb.asm.tree.MethodInsnNode;
import tech.yanyin.obfuscator.transformer.impl.nativeobfuscation.MethodContext;

public abstract class AbstractStandardMethodInline {
    public abstract void process(String desc, MethodContext context, MethodInsnNode node);

    public abstract String[] methods();
}
