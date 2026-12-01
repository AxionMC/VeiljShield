# Integrated source components

VeilJ Shield's Java modules target JDK 17. The ZKM and OpenJNIC source engines are compiled as part of veiljshield-obfuscator and packaged directly in VeilJShield.jar.

## ZKM source engine

Source: the user-supplied local ZelixKlassMaster-27-main project. All 1,551 Java source files and source resources are now under veiljshield-obfuscator/src/main. Bundled Ant and WTK dependencies are in veiljshield-obfuscator/lib. The vendor entry metadata is preserved at veiljshield-obfuscator/vendor/zkm-entry-times.tsv.

The com.zelix and proguard namespaces, class templates, original attribution and vendor checks remain intact. A host API invokes script execution in the current JVM and releases its parser, repository and log resources. The separate exiting CLI is not used by the pipeline.

## OpenJNIC source engine

Source: the user-supplied local OpenJNIC-main project. All 68 Java source files are now under veiljshield-obfuscator/src/main/java/dev/jnic. JNI symbol and loader namespaces remain intact. The host API provides direct method translation; Zig is still an external native compiler.

## Other components

Existing JPhantom, ASM-derived utilities, JSON/crypto code and native SDK headers keep their attribution. The product's own branding and watermark have been updated independently of these third-party notices.

## Verification status

No Gradle build, Java/native compilation, obfuscation run or protected-program execution was performed. Source/configuration/packaging checks are static only. Imported decompiled code and the unified ASM dependency still need build and runtime verification before release. Configuration flags are not treated as proof of implementation or protection effectiveness.
