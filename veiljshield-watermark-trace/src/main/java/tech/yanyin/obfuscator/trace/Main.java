package tech.yanyin.obfuscator.trace;

import java.io.File;

public class Main {
    public static void main(String[] args) {
        if (args.length == 1) {
            new Tracer(new File(args[0])).trace().forEach(System.out::println);
        } else {
            System.out.println("VeilJ Shield Watermark Trace\nUsage: java -jar VeilJShield-WatermarkTrace.jar <input jar path>\n\nAuthor: YanYin\nCopyright 2024 YanYin\nAll rights reserved");
        }
    }

}
