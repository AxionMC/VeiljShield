package interfaces;

import tech.yanyin.obfuscator.annotations.NativeObfuscation;

public class Main {
    @NativeObfuscation
    public static void main(String[] args) {
        new ClassA().shout();
    }
}
