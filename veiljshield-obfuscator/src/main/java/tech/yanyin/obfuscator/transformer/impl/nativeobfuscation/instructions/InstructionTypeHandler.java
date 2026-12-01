package tech.yanyin.obfuscator.transformer.impl.nativeobfuscation.instructions;

import org.objectweb.asm.tree.AbstractInsnNode;
import tech.yanyin.obfuscator.transformer.impl.nativeobfuscation.MethodContext;

public interface InstructionTypeHandler<T extends AbstractInsnNode> {
    void accept(MethodContext context, T node);

    String insnToString(MethodContext context, T node);

    int getNewStackPointer(T node, int currentStackPointer);
}
