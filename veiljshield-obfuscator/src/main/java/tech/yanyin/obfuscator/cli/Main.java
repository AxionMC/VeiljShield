package tech.yanyin.obfuscator.cli;

import picocli.CommandLine;
import tech.yanyin.obfuscator.VeilJShield;
import tech.yanyin.obfuscator.annotations.NativeObfuscation;
import tech.yanyin.obfuscator.config.Config;
import tech.yanyin.obfuscator.pipeline.PipelineRunner;
import tech.yanyin.obfuscator.cpp.CompilerUpdater;
import tech.yanyin.obfuscator.inline.Wrapper;
import tech.yanyin.obfuscator.utils.commons.UTF8Control;

import javax.swing.*;
import java.io.File;
import java.io.IOException;
import java.util.ResourceBundle;
import java.util.concurrent.Callable;

import static tech.yanyin.obfuscator.VeilJShield.*;
@NativeObfuscation
public class Main {
    @CommandLine.Command(name = VeilJShield.NAME, mixinStandardHelpOptions = true, version = VeilJShield.VERSION, description = VeilJShield.DESCRIPTION)
    public static class CommandParser implements Callable<Integer> {
        @CommandLine.Option(names = {"-h", "--help"}, usageHelp = true, description = "show this help message and exit")
        private boolean showHelp = false;
        @CommandLine.Option(names = {"-v", "--version"}, description = "print version information and exit")
        boolean showVersion = false;
        @CommandLine.Option(names = {"-u", "--update-compiler"}, description = "update jni library compiler")
        boolean update = false;
        @CommandLine.Option(paramLabel = "<config file>", names = {"-c", "--config"}, description = "input config file")
        File config;

        @CommandLine.Option(names = "--list-engines", description = "list integrated processing engines")
        boolean listEngines;

        @Override
        public Integer call() throws Exception {
            if (listEngines) {
                PipelineRunner.printEngines();
                return 0;
            } else if (update) {
                CompilerUpdater.updateCompiler();
                return 0;
            } else if (showVersion) {
                INFO("{} {}\nAuthor: {}\n{}\n{}", VeilJShield.NAME, VeilJShield.VERSION, VeilJShield.AUTHOR, "Copyright 2019-2024 YanYin", "All rights reserved");
                return 0;
            } else if (config != null) {
                PipelineRunner.run(config, Config.readConfig(config));
                return 0;
            }
            ERROR(TRANSLATION("veiljshield.main.invalid"));
            ERROR(TRANSLATION("veiljshield.main.try"));
            return -1;
        }
    }

    public static void main(String[] args) throws IOException {
        if (BUNDLE == null) {
            BUNDLE = ResourceBundle.getBundle("i18n.lang", new UTF8Control());
        }
        System.out.println("[VeilJ Shield] loading native library...");
        Wrapper._debug_addDefaultCloudConstant("授权验证用户组", "1984756007");
        Wrapper._debug_addDefaultCloudConstant("基础用户组", "108325887");
        System.exit(new CommandLine(new CommandParser()).setCaseInsensitiveEnumValuesAllowed(true).execute(args));
    }
}
