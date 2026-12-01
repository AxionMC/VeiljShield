![玄枢盾 Logo](web/public/logo.png)

# VeilJ Shield Verification · 玄枢盾网络验证服务

Node.js 24 · Vue 3 · Vite · SQLite · Docker Compose

作者：砚隐（YanYin） · 许可证：**GNU AGPLv3 only**

为仓库中的 `veiljshield-verification` / `veiljshield-internals` 编写的网络验证服务，包含管理员控制台与用户中心。原有 Java 模块继续采用 JDK 17；新增服务端使用 Node.js，浏览器界面使用 Vue 3 与 Vite。

**当前交付为源码。依赖安装、构建、测试、服务启动、Docker 部署及 Java 联调均未执行。** Java 注入端仍存在原有占位参数，接入步骤见下文；接口按现有源码实现，不代表已通过端到端兼容验证。

## 功能

| 模块 | 已编写的内容 |
| --- | --- |
| 控制台 | 真实数据库指标、过去 7 天登录活动、最近操作；无演示统计 |
| 软件管理 | 软件 ID、版本、运行 / 维护 / 停止状态、最低版本、设备绑定开关 |
| 用户组 | 用户组创建、Java 字符串哈希冲突检查、有序云常量 |
| 用户与授权 | 注册、登录、账号封禁、分配 / 延期 / 禁用授权、设备换绑 |
| 卡密 | 单批最多 100 张、兑换截止日期、授权天数、一次性展示与下载、事务兑换 |
| 会话 | 客户端会话查询、撤销、滑动续期、心跳时复查授权 |
| 接入配置 | 软件元数据、Ed25519 公钥、用户组密钥、7 天构建访问令牌 |
| 审计 | 登录与管理操作记录、分页、90 天保留 |
| 用户中心 | 查看本人授权、卡密兑换、修改密码 |

界面采用深色导航、浅色内容区和紫色强调色，包含响应式布局、空状态、错误提示及加载状态。登录页、控制台与网页图标复用现有原创盾徽，资源位于 `web/public/logo.svg` 与 `logo.png`。

## Docker 部署

本节命令供部署时手动执行，本次未执行。

需要 Docker Engine / Docker Desktop 和 Docker Compose v2。Compose 使用 Linux 容器，Node.js 24 API 与 Nginx 前端分开部署；只发布前端端口，API 保留在容器网络内部。

在本目录执行：

```powershell
Copy-Item .env.example .env
notepad .env
```

至少填写：

- `ADMIN_PASSWORD`：自行设置 16–128 位初始管理员密码；不包含默认密码。
- `SOURCE_CODE_URL`：指向**当前部署版本完整对应源码**的公开仓库或源码归档，可直接访问，包含修改及构建 / 安装材料。
- `PUBLIC_ORIGIN`：浏览器实际访问的完整源，例如 `https://verify.example.com`；不带路径、查询参数或片段。
- 公网 HTTPS 部署设置 `COOKIE_SECURE=true`。本机 HTTP 使用默认 `false`。

然后执行：

```powershell
docker compose up -d --build
```

默认访问 `http://localhost:8694`，管理员名默认 `admin`。先创建软件，再创建用户和分配授权，或生成卡密由用户兑换。

默认只绑定 `127.0.0.1`。公网部署在主机或网关配置 HTTPS 反向代理至 `127.0.0.1:8694`，并使公开域名与 `PUBLIC_ORIGIN` 完全一致。需要外部反向代理访问容器主机时，按网络环境调整 `BIND_ADDRESS`；只开放所需入口。容器内 HTTP 与公开 HTTPS 可不同，安全 Cookie 由 `COOKIE_SECURE` 控制。

API 仅信任一跳容器内 Nginx。Nginx 覆盖传入的 `X-Forwarded-For`；若上游另有代理，审计与按 IP 限速将看到该代理地址，需根据受信网络拓扑单独调整，不能直接信任客户端提交的转发头。

Dockerfile 中声明了部署时的依赖安装和前端构建步骤。它们只是文件内容，本次没有执行 Docker，也没有运行这些步骤。当前没有生成依赖锁文件；后续正式发布应在允许安装依赖后生成并提交 lockfile，并锁定镜像摘要。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `ADMIN_USERNAME` | `admin` | 首次初始化的管理员账号，3–40 位 |
| `ADMIN_PASSWORD` | 无 | 必填，16–128 位，首次初始化使用 |
| `PUBLIC_ORIGIN` | `http://localhost:8694` | 浏览器公开源；CSRF 来源校验依据 |
| `SOURCE_CODE_URL` | 无 | 生产模式必填，当前部署版本的完整对应源码 |
| `COOKIE_SECURE` | `false` | HTTPS 环境设为 `true` |
| `ALLOW_REGISTRATION` | `true` | 是否开放网页注册；管理员创建用户不受影响 |
| `ADMIN_SESSION_HOURS` | `8` | 网页会话有效时长，1–72 小时 |
| `CLIENT_SESSION_MINUTES` | `30` | 客户端会话滑动有效期，5–1440 分钟 |
| `BIND_ADDRESS` | `127.0.0.1` | 前端宿主机绑定地址 |
| `HTTP_PORT` | `8694` | 前端宿主机端口；修改后同步 `PUBLIC_ORIGIN` |
| `TRUST_PROXY_HOPS` | Compose 固定为 `1` | 仅容器内反向代理；直接运行 API 时默认为 0 |
| `DATA_DIR` | Compose 固定为 `/app/data` | SQLite 与密钥目录 |
| `PORT` | `3000` | API 容器内部监听端口 |

更改环境变量后需重建容器配置，单纯重启不会加载新的 Compose 环境。已有管理员存在时，修改 `ADMIN_PASSWORD` **不会重设数据库内的密码**；日常修改使用界面中的“修改密码”。生产启动仍要求环境中存在有效初始密码配置。

## Java 客户端接入

### 获取参数

1. 管理员在“软件管理”创建软件，配置版本、用户组与设备绑定。
2. 在“客户端接入”选择软件，复制软件 ID、验证地址、公钥和用户组 `magic_key`。
3. 为测试用户分配该软件的用户组授权，或通过用户中心兑换卡密。
4. 验证地址指向公开服务根地址，**末尾保留 `/`**；Java 会自行拼接 `api/verify/login` 等路径。

公钥格式为 Ed25519 的 **SPKI DER，经 Base64 编码**。写入 Java `byte[]` 前需要 Base64 解码，不能直接使用 Base64 文本的 UTF-8 字节。角色密钥也是 Base64 文本，解码后为 16 字节。

### 当前 Java 代码仍需接线的位置

下面是仓库已有状态，本次没有更改 Java 引擎或生成验证二进制：

- `veiljshield-verification` 中的 `Wrapper.login()` 是开发占位逻辑，不能作为真实网络验证已成功的依据。
- `veiljshield-obfuscator/src/main/java/tech/yanyin/obfuscator/transformer/impl/NativeObfuscation.java` 的 `transform()` 仍使用 `123456789L`、`"verifyPublicKey"`、`"1.0"`、`"Rank"` 与 `"magicKey"` 等占位数据。
- 同一代码块存在旧的云常量权限门槛；仅打开验证开关或提供新服务端，并不会自动将这段逻辑接到管理 API。
- 需要将该注入流程与当前软件元数据连接，更新服务地址、公钥字节、软件 ID、版本、设备策略及用户组密钥。用户组名称与类加密注解使用的名称必须一致，云常量顺序也需匹配客户端索引。
- 此后仍需重新生成被注入的验证资源，才能影响保护后的客户端；本次按照要求未构建，未完成这一步。

已有 `tech.yanyin.obfuscator.utils.VerifyUtils.requestSoftwareInformation(...)` 的请求路径和 Header 已由本服务支持，但现有占位注入块尚未使用其结果。

客户端实际协议实现主要在：

- `veiljshield-internals/src/main/java/tech/yanyin/verification/utils/VerifyUtils.java`
- `veiljshield-internals/src/main/java/tech/yanyin/verification/utils/Internals.java`
- `veiljshield-internals/src/main/java/tech/yanyin/verification/crypto/ChaCha20.java`

协议字段、字节序、流计数器与错误码见 [协议说明](docs/PROTOCOL.md)，管理接口见 [管理 API](docs/API.md)。

## 数据与运行边界

- 持久卷 `verification-data` 保存 `verification.sqlite`、WAL / SHM、`master.key` 与 `ed25519-private.pem`。不把这些文件放进源码仓库或公开源码归档。
- 签名私钥决定客户端公钥。丢失或替换私钥后，原客户端公钥不再匹配；丢失主密钥后，已保存的客户端会话不能解封。
- 备份应覆盖整个数据目录：先停止 API 再备份完整卷，或采用能保证 SQLite 与密钥一致的备份流程，不能只在线复制一个 SQLite 主文件。
- 当前存储适用于**单 API 实例**。协议具有有序流状态，未实现跨实例协调和分布式限速。
- 网页会话和卡密在数据库中仅存摘要；客户端流状态用持久化主密钥加密保存。用户密码为兼容旧 Java 的 MD5 输入，随后用独立盐 scrypt 存储；不会保存明文密码，但此设计仍继承旧协议的密码等价值问题。
- 登录和 API 有按 IP 限速、管理权限校验、CSRF 令牌、同源检查与请求大小限制。它们不替代 TLS。
- 旧客户端采用自选模数密钥交换和无消息认证的 ChaCha20 请求。**生产接入须使用 HTTPS**；此兼容层不是新的标准认证协议。
- Java 首次请求中的 `q` 列表被忽略，不收集、不存储。审计保留操作、账号、时间、IP 与有限说明，不记录密码或完整请求体。
- 撤销会话和封禁将在后续请求时生效；不会收回已经发放、已在客户端内存解密的数据。多用户组授权的移除也受现有 Java 缓存逻辑影响。
- 用户、卡密与会话每页 200 条，审计每页 100 条；授权当前最多返回 500 条。界面授权选择框显示最近 200 个用户，更多用户可通过管理 API 指定 ID。
- 页面不包含编造的登录数、在线数或可用率。首次部署没有客户端活动时，指标为 0。

## 目录

```text
api/src/       Node.js API、SQLite、鉴权和 Java 协议兼容层
web/src/       Vue 3 控制台和用户中心
web/public/    现有盾徽 SVG / PNG
deploy/        Nginx 反向代理配置
docs/          协议及管理 API 文档
compose.yaml   Docker Compose 部署入口
.env.example   环境变量模板
LICENSE        GNU AGPLv3 正文
NOTICE         作者及许可范围说明
```

## 许可：商用必须履行开源义务

本服务原创代码选择 **GNU Affero General Public License v3.0 only，`AGPL-3.0-only`**，见 [LICENSE](LICENSE) 和 [NOTICE](NOTICE)。不采用 MIT，也不另加“禁止商用”条款。

AGPLv3 **允许商业使用与收费**。分发受本协议覆盖的软件及其修改版本时，须依协议向接收者提供完整对应源码；对修改后通过网络交互的版本，应按第 13 条向远程用户显著提供免费获取该版本完整对应源码的机会。应包括受协议覆盖的修改、相关构建脚本和安装材料，并保留版权及许可声明。

这里的“商用必须开源”指上述 AGPL 覆盖范围内的义务，不表示任何独立服务、调用方或无关业务代码都会自动受 AGPL 约束。若要求“一切商业用途均禁止”，或“不论是否分发或提供网络服务，一律公开所有业务源码”，那不属于 AGPL 或 MIT 的条款，不能用这些协议名称作出那样的承诺。

登录页、侧栏和设置页展示“获取对应源码”入口，链接读取 `SOURCE_CODE_URL`；生产模式为空时拒绝启动。管理员需确保该地址实际可用并对应部署版本；仅配置一个链接不能代替完整的许可义务。

依赖、运行时镜像和原有第三方代码保留各自版权与许可证。本项目的 AGPL 声明不覆盖贡献者无权重新许可的第三方内容。
