# 控制台管理 API

基路径 `/api`。除 Java 兼容接口外，请求 / 响应使用 JSON。本文是源码接口说明，未执行 HTTP 测试。

## 身份与请求保护

网页登录后获得 HttpOnly / SameSite=Lax 会话 Cookie，响应含 `csrf`；所有已登录的写操作提交 `X-CSRF-Token: <csrf>`。设置 `Origin` 时必须与 `PUBLIC_ORIGIN` 完全一致。浏览器前端和 API 经 Nginx 同源访问，无跨域通配配置。

`POST /auth/login` 和 `POST /auth/register` 请求体：`{"username":"<用户名>","password":"<密码>"}`。用户名 3–40 位，普通密码 10–128 位；初始管理员密码 16–128 位。登录 / 注册返回 `{user,csrf}`。

失败使用相应 HTTP 状态与 `{error,code?}`。网页会话默认 8 小时，修改密码会撤销该账号的全部网页、构建和客户端会话。

## 公共与本人接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/auth/settings` | 是否开放注册、对应源码链接、协议名 |
| GET | `/auth/me` | 当前用户与 CSRF；未登录时 user 为 null |
| POST | `/auth/login` | 登录 |
| POST | `/auth/register` | 注册；受 ALLOW_REGISTRATION 控制 |
| POST | `/auth/logout` | 注销本人网页会话 |
| POST | `/auth/password` | `{currentPassword,newPassword}` |
| GET | `/me/grants` | 只返回本人的授权，不返回密钥 |
| POST | `/me/redeem` | `{code}`，一次性兑换并延长对应授权 |

卡密在数据库中仅存 SHA-256 摘要。新授权从当前时间起算，已有未过期授权在原到期时间上续期；兑换将启用对应授权，不清空已绑定设备。已使用或超出兑换截止日期的卡密被拒绝。

## 管理员接口

以下接口均需管理员网页会话，写操作另需 CSRF。普通用户不可访问。列表响应通常为 `{items:[...]}`。

| 方法 | 路径 | 请求体 / 说明 |
| --- | --- | --- |
| GET | `/overview` | 软件、用户、有效授权、活跃会话、7 日趋势及动态 |
| GET | `/apps` | 软件和用户组；不含用户组 class key |
| POST | `/apps` | `{name,version?}`；自动创建“基础用户组” |
| PATCH | `/apps/:id` | `{name?,version?,status?,min_version?,check_hwid?}` |
| GET | `/apps/:id/integration` | 软件 ID、公钥、用户组密钥等敏感接入信息 |
| POST | `/apps/:id/roles` | `{name}` |
| PUT | `/roles/:id/constants` | `{constants:["按索引排列的字符串"]}` |
| GET | `/users?offset=0&search=` | 每页 200，另返回 total |
| POST | `/users` | `{username,password}`，创建普通用户 |
| PATCH | `/users/:id` | `{disabled:boolean}`；管理员账号受保护 |
| GET | `/grants` | 最近 500 条授权 |
| POST | `/grants` | `{user_id,role_id,expires_at}`；新增或更新到期时间并启用 |
| PATCH | `/grants/:id` | `{disabled:boolean}` |
| POST | `/grants/:id/reset-hwid` | 清空该授权绑定并撤销该用户在该软件的会话 |
| GET | `/cards?offset=0` | 每页 200，仅显示前缀和兑换状态 |
| POST | `/cards` | `{role_id,count,days,expires_at}`；原始 codes 仅该次响应返回 |
| GET | `/sessions?offset=0` | 每页 200，未过期客户端会话，含撤销状态 |
| DELETE | `/sessions/:id` | 撤销会话；id 为列表提供的摘要标识 |
| GET | `/audit?offset=0` | 每页 100，最近 90 天审计 |
| POST | `/access-tokens` | 创建 7 天构建令牌，仅返回一次明文 |
| DELETE | `/access-tokens` | 撤销本人签发的全部构建令牌 |
| GET | `/settings` | 公钥、公开源、源码链接、会话策略与许可信息 |

`status` 为 `active` / `maintenance` / `stopped`。`check_hwid` 必须为 JSON 布尔值。`min_version` 为空不限制，否则采用 1–4 段数字点分格式，按数值逐段比较，不是完整 SemVer。

`expires_at` 为未来 ISO 日期时间字符串，包含明确时区，例如 `2027-01-31T23:59:59Z`。管理端日期选择器使用所选日期 UTC 23:59:59。

同一 `user_id + role_id` 仅有一项授权。管理员 POST 分配会**设定**到期时间，可能缩短原授权；兑换卡密才会按天数**追加**。重置一个用户组的机器码不自动重置其他用户组绑定，若同软件有多个绑定，换设备前应统一处理。

卡密每批最多 100 张，单卡最多 36500 天。常量最多 200 项，每项最多 32767 UTF-8 字节，JSON 总长度受 150000 字节限制；全部请求仍受 192 KB body 限制。

## 构建访问接口

`POST /admin/software-information` 独立采用构建令牌鉴权，路径、Header、响应字段见 [协议说明](PROTOCOL.md#3-构建软件元数据)。构建令牌不能调用其他管理员控制台接口，也不要写入客户端、日志或公开源码。

## 健康状态

`GET /healthz` 不在 `/api` 基路径下，用于容器健康检查，仅返回服务存储连接是否可查询，不代表 Java 协议或客户端联调已通过。
