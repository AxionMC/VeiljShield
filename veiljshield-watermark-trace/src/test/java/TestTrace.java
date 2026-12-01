import tech.yanyin.obfuscator.trace.Tracer;

import java.io.File;

public class TestTrace {
    public static void main(String[] args) {
        new Tracer(new File("veiljshield-obfuscator/build/libs/VeilJShield.jar")).trace().forEach(System.out::println);
    }
}
