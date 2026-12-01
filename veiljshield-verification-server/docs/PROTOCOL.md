# Java 验证协议兼容说明

本文按当前 Java 源码和本服务源码编写，**联调未执行**。日期与时间戳采用 UTC；登录响应的 `expired_date` 为不含时区后缀的 ISO 日期时间，以兼容 `LocalDateTime.parse`。

## 传输与约束

- 公开地址使用 HTTPS，接口路径以 `/api/` 开始。
- Java 请求使用 `application/x-www-form-urlencoded`，Base64 中的 `+`、`/`、`=` 必须正确 URL 编码。
- 兼容接口业务失败通常返回 HTTP 200 与非零 `code`；限速或反向代理拦截仍可返回 HTTP 429 / 413 等。
- 签名为 Ed25519，签名输入为 `data` 对象的紧凑 UTF-8 JSON；必须保留属性插入顺序，不能重排或美化。公钥为 SPKI DER Base64。
- `jwt` 是兼容字段名，内容为随机不透明令牌，不是 JWT。

## 1. 登录

`POST /api/verify/login`

| 表单字段 | 内容 |
| --- | --- |
| `username` | 用户名 |
| `password` | `e=true` 时为 32 位十六进制 MD5；否则为原始密码 |
| `software_id` | 管理端创建的软件 ID |
| `p` | Base64 编码的非负大整数 `q^private mod m` |
| `q` | Base64 编码的基数 |
| `m` | Base64 编码的模数 |
| `e` | 字符串 `true` 或 `false` |

Java 采用 `BigInteger.toByteArray()`，可能带前导零。服务端按无符号大整数读取，限制长度及范围；为兼容客户端，不假设 `m` 为质数或奇数。这不是标准安全组参数，不能脱离 TLS 使用。

成功响应的结构如下，尖括号为文档占位值：

```json
{
  "code": 0,
  "entity": {
    "data": {
      "uid": 1,
      "jwt": "<会话令牌>",
      "n": "<12字节nonce的Base64>",
      "p": "<服务端公值Base64>",
      "roles": [{"rank_name": "基础用户组", "expired_date": "2027-01-01T00:00:00.000"}]
    },
    "signature": "<对data紧凑JSON的Ed25519签名>"
  }
}
```

服务端生成秘密指数，返回 `q^secret mod m`；双方以共享值大端编码的最后 32 字节作为 ChaCha20 密钥。共享值不足 32 字节时拒绝并要求重新登录。Nonce 12 字节，初始流计数器为 0。

| code | 含义 |
| --- | --- |
| 4 | 凭据错误 |
| 5 | 用户禁用 |
| 6 | 软件不存在或停止 |
| 7 | 无有效授权，且存在禁用的授权 |
| 8 | 没有未过期且启用的授权 |
| 9 | 软件维护中 |
| 99 | 参数或密钥交换失败 / 登录限速 |

## 2. 首次验证与心跳

`POST /api/verify/heartbeat`，Header 为 `verify-token: <jwt>`。

表单仅需 `data`：请求明文 UTF-8 JSON 经 ChaCha20 加密后的 Base64。

**两方向共用同一个有序 ChaCha20 流计数器**。Java 每次调用 encrypt / decrypt 都丢弃该次末尾不足 64 字节块的剩余字节，因此每条消息后推进 `ceil(字节数/64)` 个块。服务端先消耗请求块，再以推进后的计数器加密响应，最后保存流状态。不能分开维护收发计数器，不能并行发送同一会话的请求；网络响应丢失或乱序后重新登录。

初次请求：

```json
{"t":1796083200000,"+":null,"q":[],"v":"1.0.0","h":"<设备机器码>"}
```

`t` 为客户端毫秒时间戳，允许与服务端相差不超过 60 秒。`q` 字段在兼容层直接忽略，不存储；`v` 用于最低版本检查，`h` 用于授权设备绑定。

首次响应明文 `data` 包含：

| 字段 | 内容 |
| --- | --- |
| `t` | 服务端当前毫秒时间戳 |
| `h` | 校验后的设备机器码 |
| `m` | 新随机 16 字节 magic，Base64 |
| `c` | 云常量项数组，每项为 `{h,e}` |
| `k` | 用户组类解密密钥项数组，每项为 `{h,e}` |

`h` 在 `c/k` 项中为 `String(JavaStringHashCode(rank_name))`，与设备字段不是同一含义；管理端拒绝同一软件内的名称哈希冲突。

`c.e` / `k.e` 分别独立初始化 ChaCha20：沿用会话 key / nonce，初始 counter 为 `m` 中四个大端 int32 的 XOR。每项重置该 counter，不推进请求 / 响应主流。`c` 明文按常量顺序连接：每项先写 2 字节小端 UTF-8 长度，再写内容，单项最多 32767 字节；`k` 明文为该用户组 16 字节 class key。

普通心跳请求明文为 `{"t":<当前毫秒>,"_":null}`，响应明文为 `{"t":<当前毫秒>}`。现有 Java 每 4 分钟发送一次，服务端在成功处理后续期。

风险上报请求为 `{"t":<当前毫秒>,"-":null,"r":"<原因>"}`；成功响应额外包含 `b:true` 并撤销当前会话，仅记录有限长度的原因。

上述响应均包装为：

```json
{"code":0,"entity":{"data":"<加密后的Base64>","signature":"<响应明文紧凑JSON签名>"}}
```

初次校验、普通心跳都会复查账号、软件状态、授权、最低版本与设备绑定。由于协议为有序流，解密、消息或业务校验失败后撤销该会话，客户端需重新登录。

| code | 心跳错误 |
| --- | --- |
| 1 | 用户 / 软件不可用 |
| 2 | 会话无效、过期或已撤销 |
| 3 | 机器码不匹配 |
| 4 | 客户端版本低于软件最低版本 |
| 8 | 授权失效 |
| 9 | 软件维护中 |
| 99 | 其他协议校验失败 |

Java 将首次信息请求返回的非零 code 加 100 后交给 UI；普通心跳对非零 code 执行自身退出逻辑。本服务没有修改 Java 的退出策略。

## 3. 构建软件元数据

`POST /api/admin/software-information`，表单 `software_id`。

Header：`veiljshield-uid` 为管理员 ID；`veiljshield-api-token` 为管理端签发的构建令牌。令牌 7 天有效，仅能查询构建元数据，不可作为网页登录 Cookie；仍应视为可读取所有软件用户组密钥的敏感凭据。

成功为 `{code:0,entity:{software_id,name,version,check_hwid,public_key,signature_algorithm,roles,verification_server}}`；`roles` 包含 `rank_name`、`hash`、`magic_key`。此管理接口失败使用 HTTP 状态与 `error`，不使用客户端登录的错误码集合。

现有 Java 请求辅助方法支持此路径，但 NativeObfuscation 的旧注入占位块仍需实际读取返回数据。详见 [README](../README.md#java-客户端接入)。
