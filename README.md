![VeilJ Shield 玄枢盾盾徽](assets/veiljshield-logo.png)

# VeilJ Shield · 玄枢盾

JDK 17 · 字节码混淆 · JNI 原生化 · 多引擎流水线

作者：砚隐（YanYin） · 自有包前缀：`tech.yanyin`

VeilJ Shield 是面向**企业与个人开发者**的 Java 混淆与代码保护项目，旨在提高未经许可的逆向分析、篡改和破解成本，保护开发者投入心血的代码。项目将自有字节码变换器、ZKM 脚本引擎和 OpenJNIC 转换器集成到同一个 obfuscator 本体中，支持按顺序组合混淆、原生化和水印处理。

**关于 AI 破解：** 本项目尚无经过验证的 AI 破解防御能力，也不承诺软件经过混淆后就无法破解。如今 AI 辅助分析的能力越来越强，混淆的目标是增加分析成本，不能替代其他安全设计与服务端校验。请结合实际威胁评估保护效果。

如果你喜欢本项目，或者它对你有帮助，可以到 [GitHub 仓库点一个 Star ⭐](https://github.com/AxionMC/VeiljShield) 吗？你的支持是持续维护的动力，**球球了～**

所有 Java 模块统一使用 **JDK 17** 工具链与 `--release 17` 编译目标。项目目前处于源码集成阶段，编译、端到端兼容性及保护效果仍待实际验证。

## 目录

- [功能与架构](#功能与架构)
- [环境要求](#环境要求)
- [依赖与 bin.zip 必看](#依赖与-binzip-必看)
- [构建与产物](#构建与产物)
- [快速开始](#快速开始)
- [流水线配置](#流水线配置)
- [水印与追踪](#水印与追踪)
- [模块与扩展](#模块与扩展)
- [网络验证服务端](#网络验证服务端)
- [验证状态与已知边界](#验证状态与已知边界)
- [Logo 与第三方组件](#logo-与第三方组件)
- [开源协议与商业使用](#开源协议与商业使用)

## 功能与架构

| 引擎 | 源码位置 | 已接入的处理能力 |
| --- | --- | --- |
| VeilJ | `veiljshield-obfuscator/src/main/java/tech/yanyin/obfuscator` | 重命名、字符串加密、控制流变换、调用包装、成员重排和调试信息清理；保留原有原生处理后端 |
| ZKM | `veiljshield-obfuscator/src/main/java/com/zelix` 等 | 脚本驱动的重命名、控制流与字符串变换、反射适配、异常处理和 change log |
| OpenJNIC | `veiljshield-obfuscator/src/main/java/dev/jnic` | 支持方法的 JNI 转换、原生字符串与控制流处理、方法筛选、目标平台选择及载荷压缩 |

默认流水线由 [config/pipeline.yaml](config/pipeline.yaml) 定义：

```text
输入 JAR → VeilJ 字节码处理 → ZKM 脚本处理 → JNIC 原生化 → 最终水印 → 输出 JAR
```

三个 Java 引擎在同一个 JVM 内串行调用。ZKM、OpenJNIC 的源码和资源已合入 `veiljshield-obfuscator`，主 JAR 的打包配置包含其 Java 运行依赖，不需要单独准备引擎 JAR 或启动引擎 Java 子进程。JNIC 编译原生代码时仍会启动外部 Zig 编译器。

可按需要调整 `stages`，移除不使用的阶段。**JNIC 必须位于最后一个引擎阶段**，避免后续改名破坏 JNI 注册；最终水印由宿主在所有引擎结束后写入。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| Java | 完整 JDK 17；源码模块、测试、loader 和 verification 的构建基线均为 17 |
| 构建工具 | 仓库提供 Gradle Wrapper，配置版本为 8.7 |
| Zig | 使用 JNIC 阶段时需要，支持通过 `JNIC_ZIG` 或阶段配置中的 `zig` 指定可执行文件 |
| JNI 头文件 | JNIC 从 `JAVA_HOME` 或当前 JDK 的 `java.home` 查找 `include`；仅有 JRE 不足以完成原生编译 |
| 应用依赖 | 根据输入应用填写 VeilJ 和 ZKM 的依赖路径，避免类与方法解析缺失 |

若启用原 VeilJ 的 `native_obfuscation`，还需准备该后端使用的原生工具链与运行时。它与 JNIC 是两种原生后端，**同一流水线选择其一**。

## 依赖与 bin.zip 必看

**项目根目录的 [bin.zip](bin.zip) 是原生工具与运行依赖包。解压后必须存在 `bin/` 文件夹；缺少它，自己构建的混淆器本体在调用原生编译或保护后端时将无法正常使用。** Java 构建产物不会把这些外部程序自动打包进 JAR，Gradle 的分发目录也不会自动复制该依赖包。

### 下载与解压

`bin.zip` 体积约 207 MiB，通过 **Git LFS** 管理。建议使用 Git 和 Git LFS 获取源码及完整依赖：

```powershell
git lfs install
git clone https://github.com/AxionMC/VeiljShield.git VeilJShield
Set-Location .\VeilJShield
git lfs pull --include="bin.zip"
Expand-Archive -LiteralPath .\bin.zip -DestinationPath .
```

压缩包本身已经包含顶层 `bin/`，因此解压目标应为项目根目录 `.`，**不要再把解压目标设置为 `.\bin`**，以免生成错误的 `bin/bin/` 层级。通过网页下载源码 ZIP 时可能只拿到 LFS 指针；若 `bin.zip` 只有几百字节或无法解压，使用 `git lfs pull --include="bin.zip"` 获取实际文件。

运行时应保留以下目录关系，并从该目录启动 Java：

```text
VeilJShield/
├── bin.zip
├── bin/
│   ├── compiler/
│   │   └── zig.exe
│   ├── llvm-strip.exe
│   ├── config.tmd
│   ├── config.cv
│   └── 其他工具、SDK 与运行库
├── config/
└── ...
```

构建分发目录后，还要将同一依赖包解压到分发目录，使其包含 `VeilJShield.jar`、`config/` 和 `bin/`：

```powershell
# 在项目根目录执行；以下是使用说明，本次没有执行构建或启动程序。
Expand-Archive -LiteralPath .\bin.zip -DestinationPath .\build\distribution\VeilJShield
```

原生后端按**当前工作目录**查找 `bin/compiler/zig.exe`、`bin/llvm-strip.exe` 及保护配置；只把 JAR 复制到别处、遗漏 `bin/`，或从其他工作目录启动，都可能造成依赖找不到。包内原生程序为 Windows 版本；Linux / macOS 需要自行准备对应平台工具链。

### 构建与运行依赖

| 依赖 | 当前配置 / 用途 | 获取方式 |
| --- | --- | --- |
| JDK 17 | 所有 Java 模块、loader 与 verification | 单独安装完整 JDK，设置 `JAVA_HOME` |
| Gradle 8.7 | Java 构建和分发 | 仓库内 Gradle Wrapper；首次运行联网下载 |
| Git LFS | 获取完整 `bin.zip` | 单独安装，克隆后执行 `git lfs pull` |
| Zig | JNI / 原生编译 | `bin/compiler/zig.exe`；包内版本见 `bin/compiler_version` |
| LLVM strip、Windows 运行库、原生保护工具与配置 | 原有 native 后端按启用功能调用 | 根目录 `bin.zip`，解压保留 `bin/` |
| picocli 4.6.3 | 命令行参数 | Gradle / Maven Central 自动解析 |
| ASM 9.11.1 | 字节码读写、分析和变换；含 tree / commons / analysis / util | Gradle 自动解析 |
| SLF4J 1.7.36、Log4j 2.22.1 | 日志 | Gradle 自动解析 |
| Gson 2.10.1、SnakeYAML 2.2、Simple XML 2.7.1 | JSON / YAML / XML 配置 | Gradle 自动解析 |
| Guava 33.1.0-jre、XZ 1.9 | 集合工具与压缩 | Gradle 自动解析 |
| reflectasm 1.11.9、JGraphT 1.0.1 | JPhantom 模块 | Gradle 自动解析 |
| Ant 1.10.11、WTK stubs | 内置 ZKM 相关依赖 | `veiljshield-obfuscator/lib/` 中已有 JAR |
| JUnit Jupiter 5.9.1 / 5.10.0 | 各模块测试依赖，仅用于自行执行测试 | Gradle 自动解析；本次未执行测试 |
| Node.js 24、Express 5、SQLite | 可选网络验证服务；SQLite 使用 Node 内置模块 | 见服务端依赖清单及 Dockerfile |
| Vue 3、Vite 8 | 可选验证服务前端 | 见 `veiljshield-verification-server/web/package.json` |
| Docker Engine / Desktop、Compose v2 | 可选验证服务容器部署 | 单独安装；[服务端部署说明](veiljshield-verification-server/README.md#docker-部署) |

`bin.zip` 不是全部 Java / Node.js 依赖的离线缓存，也不包含 JDK；Java 库由 Gradle 配置解析，验证服务由自身 package.json 和 Dockerfile 管理依赖。第三方工具、SDK 和运行库保留各自许可，不因放入依赖包而改为 AGPL。

## 构建与产物

需要自行构建时，在项目根目录执行：

```powershell
.\gradlew.bat distribution
```

Linux / macOS 对应命令为 `./gradlew distribution`。首次构建需要获取 Gradle 及 Maven 依赖。

| 路径 | 按当前打包配置生成的内容 |
| --- | --- |
| `veiljshield-obfuscator/build/libs/VeilJShield.jar` | 包含内置 Java 引擎与运行依赖的主程序 |
| `build/distribution/VeilJShield/` | 主 JAR、`config/`、`assets/`、README 和第三方说明组成的分发目录 |

资源任务会先生成 JDK 17 的 loader、verification 载荷，再将其嵌入主 JAR。水印追踪器是可选独立产物，构建方式见[水印与追踪](#水印与追踪)。

**当前尚未执行上述构建命令，仓库状态不代表已有可运行发行包。**

## 快速开始

以下步骤以已经构建完成的分发目录为准。先按上文将 `bin.zip` 解压到分发目录，确保 `VeilJShield.jar` 同级存在 `bin/`，再从项目根目录进入：

```powershell
Set-Location .\build\distribution\VeilJShield
java -jar .\VeilJShield.jar --help
java -jar .\VeilJShield.jar --list-engines
```

运行前，编辑分发目录中的配置：

1. 在 `config/pipeline.yaml` 中设置输入 JAR、输出 JAR、水印和处理阶段。
2. 在 `config/veilj-bytecode.yaml` 的 `libraries` 与 ZKM 阶段的 `libraries` 中补充应用依赖。
3. 在 `config/jnic.xml` 中确认目标平台与需要原生化的方法范围。
4. 使用 JNIC 时，按本机安装位置设置 Zig，例如：

```powershell
$env:JNIC_ZIG = (Resolve-Path '.\bin\compiler\zig.exe').Path
java -jar .\VeilJShield.jar --config .\config\pipeline.yaml
```

输入与输出必须是不同文件。默认 `overwrite: false`，已有输出文件会导致流水线报错；输入示例路径需要替换为实际应用路径。

主要命令行参数：

| 参数 | 用途 |
| --- | --- |
| `-h` / `--help` | 查看帮助 |
| `-v` / `--version` | 查看版本信息 |
| `--list-engines` | 查看内置引擎说明 |
| `-c` / `--config <文件>` | 加载 YAML 配置并开始处理 |

## 流水线配置

### 配置文件

| 文件 | 用途 |
| --- | --- |
| [config/pipeline.yaml](config/pipeline.yaml) | 输入、输出、水印和引擎顺序 |
| [config/veilj-bytecode.yaml](config/veilj-bytecode.yaml) | VeilJ 字节码变换器配置 |
| [config/zkm.zkm](config/zkm.zkm) | ZKM 脚本模板 |
| [config/jnic.xml](config/jnic.xml) | JNIC 选项、目标平台和方法筛选 |
| [config.yaml](config.yaml) | 原有 VeilJ 单引擎配置；不含 `pipeline` 时沿用原处理流程 |

### 示例

下面的示例与仓库默认三引擎配置一致：

```yaml
input: ../test/input/application.jar
output: ../test/output/application-protected.jar
watermark:
  enabled: true
  owner: YanYin
  text: Protected by VeilJ Shield
  copies: 3
pipeline:
  reports_directory: ../test/output/reports
  overwrite: false
  keep_intermediates: false
  stages:
    - engine: veilj
      config: veilj-bytecode.yaml
    - engine: zkm
      script: zkm.zkm
      verbose: false
      libraries: []
    - engine: jnic
      config: jnic.xml
      debug: false
      native_compile_timeout_seconds: 1800
      # zig: C:/tools/zig/zig.exe
```

路径按以下规则解析：

- 流水线的输入、输出、报告目录、阶段配置文件、ZKM 阶段 `libraries` 和 `zig` 均相对 `pipeline.yaml` 所在目录。
- VeilJ 阶段配置中的 `libraries` 和 `input_mappings_file` 相对该阶段配置文件所在目录。
- 上述规则属于流水线模式；原有非流水线配置继续使用其原路径规则。

### 各阶段说明

**VeilJ：** 默认示例开启成员重排、调试信息清理、字符串加密和控制流变换。其他变换器按需求配置；与 JNIC 组合时，VeilJ 配置中应移除 `native_obfuscation` 配置块。

**ZKM：** 脚本支持以下占位符，由宿主在运行阶段替换：

| 占位符 | 替换内容 |
| --- | --- |
| `@INPUT@` | 当前阶段的输入 JAR |
| `@OUTPUT_DIR@` | 当前阶段的保存目录 |
| `@OUTPUT@` | 保存目录中的预期 JAR 路径 |
| `@MAPPINGS@` | 当前阶段的 change log 路径 |
| `@CLASSPATH@` | 根据 ZKM 阶段 `libraries` 生成的 classpath 语句 |

**JNIC：** `include` / `exclude` 中的类名、方法名和方法描述符使用正则表达式。类名采用 JVM 内部名称，例如 `com/example/Main`，并且匹配的是**前一阶段处理后的名称**。默认 XML 排除了名称含 `$` 的类，按需调整。

当前源码提供以下目标枚举，默认配置为 `WINDOWS_X86_64`：

| 系统 | x86-64 | AArch64 |
| --- | --- | --- |
| Windows | `WINDOWS_X86_64` | `WINDOWS_AARCH64` |
| Linux | `LINUX_X86_64` | `LINUX_AARCH64` |
| macOS | `MACOS_X86_64` | `MACOS_AARCH64` |

枚举表示源码中的目标配置，具体交叉编译条件与输出运行情况仍需验证。`native_compile_timeout_seconds` 限制每个原生目标的 Zig 编译时间，不是整个 Java 流水线的总超时。

### 输出与排错

- ZKM 日志和 change log 写入 `reports_directory`，重命名后的排错需要保留这些记录。
- 流水线失败时保留中间目录并打印路径；JNIC 编译日志位于该阶段的原生源码目录中。
- 成功后默认清理中间目录；设置 `keep_intermediates: true` 可保留。
- 输入、输出、阶段配置与原生编译器路径均需要指向实际可用的文件。
- `engines_directory`、`java_executable`、流水线 `timeout_seconds` 及阶段 `jar`、`jvm_arguments`、`arguments` 属于旧的外部引擎配置，当前进程内接口会明确拒绝。

## 水印与追踪

水印在根配置的 `watermark` 配置块中设置。默认开启，`owner` 和 `text` 可自定义，`copies` 取值为 1–32，表示最多向多少个类的常量池写入标识。关闭时设置 `enabled: false`。

水印使用 `VEILJSHIELD:WATERMARK:1:` 格式，记录产品、版本、作者、所有者、创建时间及自定义文字，并写入：

- `META-INF/veiljshield/watermark.txt`；
- 按 `copies` 选取的类常量池；
- 同步更新品牌信息的 JAR 注释和 Manifest 标签。

常量池写入不改变方法体。水印内容采用 UTF-8、Base64URL 和 SHA-256 校验；该校验用于发现数据损坏，不构成所有权签名或防篡改保证。JAR 经过代码变换或最终水印写入后，旧签名不再适用，失效的签名条目会被移除；需要签名的发行包应在保护完成后重新签名。

可选水印追踪器直接读取资源与类常量池，不加载被分析 JAR 中的类。它不包含在默认分发目录中，需要单独构建。在项目根目录执行：

```powershell
.\gradlew.bat :veiljshield-watermark-trace:jar
java -jar .\veiljshield-watermark-trace\build\libs\VeilJShield-WatermarkTrace.jar .\test\output\application-protected.jar
```

输入路径按实际输出位置修改；上面的追踪器构建与运行命令尚未执行。

## 模块与扩展

| 目录 | 职责 |
| --- | --- |
| `veiljshield-obfuscator` | 命令行入口、流水线、自有变换器、内置 ZKM / OpenJNIC 和最终水印 |
| `veiljshield-annotations` | 供代码标注使用的注解 |
| `veiljshield-inline` | 共享内联代码与水印编解码 |
| `veiljshield-loader` | 原生载荷加载组件 |
| `veiljshield-verification` | 验证组件及其界面资源 |
| `veiljshield-verification-server` | Node.js + Vue 3 网络验证服务、管理端和 Docker 部署 |
| `veiljshield-watermark-trace` | 新版水印追踪器 |
| `veiljshield-jphantom` | JPhantom 相关代码 |
| `veiljshield-internals` | 内部共享类型 |
| `veiljshield-bench` | 基准与实验代码 |
| `veiljshield-cpputils` | C++ 辅助代码，未作为 Java 子项目纳入 Gradle |

自有 Java 入口为 `tech.yanyin.obfuscator.cli.Main`，核心类为 `tech.yanyin.obfuscator.VeilJShield`。

扩展自有变换器时，继承 `Transformer`，在 `TransformerRegister` 中注册并声明参数，再通过对应 YAML 配置块启用。过滤规则使用 `filters` 字段；若需要配置生成器同步输出，再更新 `ConfigBuilder`。第三方引擎保留其原有命名空间，以兼容资源模板、反射引用和 JNI 符号。

## 网络验证服务端

新增 [veiljshield-verification-server](veiljshield-verification-server/README.md)，采用 **Node.js 24 + Vue 3 + Vite + SQLite**，提供软件与用户组管理、用户授权、卡密兑换、设备绑定、会话撤销和审计，并复用现有原创盾徽。

[Docker Compose](veiljshield-verification-server/compose.yaml) 为部署入口，包含独立 API、Nginx 前端和持久数据卷。部署前从 `.env.example` 复制 `.env`，填写 16–128 位管理员密码、公开访问源和当前部署版本的完整源码链接。详细步骤见 [服务端 README](veiljshield-verification-server/README.md#docker-部署)。

服务端已按现有 Java 登录 / 心跳源码编写协议兼容层，但 Java 的 `Wrapper.login()` 与 `NativeObfuscation.transform()` 仍有旧占位逻辑及固定软件 ID / 公钥 / 用户组密钥，需要接入当前软件元数据。**新增服务端不代表这段 Java 注入链路已经自动打通。** 具体位置见 [Java 接入说明](veiljshield-verification-server/README.md#java-客户端接入)。

按要求，本次仅写入源码及部署文件，**未安装依赖、构建、测试、启动服务或执行 Docker / Java 联调**。

## 验证状态与已知边界

当前已有的验证为 Java 静态语法、配置格式、包路径、资源引用和打包配置检查。**Gradle 构建、Java / 原生编译、JUnit、完整混淆流程及保护后程序运行均未执行。**

- 导入的反编译源码、合并后的依赖与 ASM 兼容性仍需编译和运行验证。
- JNIC 只转换受支持且被规则选中的方法；不支持的方法保留为 Java 字节码，无可转换方法时输出告警。
- `nativeIntegrity`、`jarIntegrity`、`useIntrinsics` 尚无经过验证的实现，不作为已交付保护能力。
- JVM 内串行调用的 Java 引擎阶段没有强制终止超时。
- 工具与生成的 loader、verification 使用 JDK 17；输入应用、目标平台和注入组件的组合需要分别测试。
- 对 AI 反混淆、反编译和虚拟化分析的实际抵抗能力尚未做效果评测。
- 旧的映射格式标识、系统属性前缀与自定义 HTTP Header 已调整，旧映射文件和依赖旧协议的服务端需要同步迁移。

## Logo 与第三方组件

原创盾徽资源：

- [SVG 母版](assets/veiljshield-logo.svg)
- [透明 PNG](assets/veiljshield-logo.png)
- [验证窗口图标](veiljshield-verification/src/main/resources/tech/yanyin/verification/veiljshield.png)

ZKM、OpenJNIC、JPhantom 及其他引入组件的来源与声明见 [THIRD_PARTY.md](THIRD_PARTY.md)。第三方代码中的原有声明独立于项目品牌保留。

## 开源协议与商业使用

砚隐（YanYin）的原创贡献和新增验证服务端选用 **GNU Affero General Public License v3.0 only（AGPL-3.0-only）**，见 [LICENSE](LICENSE)、[NOTICE](NOTICE) 与 [服务端许可说明](veiljshield-verification-server/README.md#许可商用必须履行开源义务)。

**允许商业使用，商用须履行 AGPL 对受覆盖软件的源码义务。** 分发受覆盖的软件及修改版本须按协议提供完整对应源码；修改版本用于网络交互时，须向远程用户显著提供免费获取该版本对应源码的机会，包括相关构建和安装材料。独立程序或无关业务源码不因使用本服务自动受本协议约束。

本项目不将 MIT 与“禁止商用”或强制开源限制混用。导入的 ZKM、OpenJNIC、JPhantom、库及 SDK 等第三方内容保留各自许可；项目许可声明不能重新授予这些内容的权利，分发时应分别遵守原有条款。
