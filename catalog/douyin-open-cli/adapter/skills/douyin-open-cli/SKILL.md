---
name: douyin-open-cli
description: 通过 NIBI 的 douyin-open-cli 工具调用抖音开放平台官方 CLI（1.0.12）；支持自动安装、扫码登录、查询已发布作品列表、作品文本解析与个人收藏作品查询。
---

# 抖音开放 CLI

用 NIBI 提供的 MCP 工具操作抖音开放平台。适配器会自动准备官方 `1.0.12` CLI，如果本地已安装旧版（如 `1.0.1`）也会自动升级到插件声明版本，不需要用户手动配置 PATH。

## 什么时候用

- 用户需要扫码登录或检查抖音授权状态；
- 用户要查看自己已发布的抖音作品列表（`video_list`）；
- 用户要获取指定作品的文本内容（`video_text`，对应官方 CLI `video text` / `video parse`）；
- 用户要查看自己收藏的作品列表（`user_favorites`）。

> 说明：抖音开放平台已下线并从官方 CLI `1.0.12` 中移除了全站 `search`、个人资料/粉丝数（`user profile` / `follower-count`）、`video get` 与 `video publish` 等能力。若用户请求这些能力，应明确告知上游已下线，不要编造或重试已失效接口。

## 首次使用

1. 先调用 `status`。
2. 如果 `install.status` 是 `installing`，告诉用户“正在准备官方 CLI，请稍等”，过几秒再调用一次；不要自己手动下载二进制。
3. 如果 `install.status` 是 `failed`，把 `install.error` 和 `install.guide_url` 告诉用户，可调用 `install({ force: true })` 重试。
4. 如果 `auth.logged_in` 为 `false`，进入扫码登录流程。

## 登录与二维码展示（关键）

1. 调用 `auth_begin`。
2. 当返回 `status === "pending"` 时：**NIBI 的工具卡片不会直接把 MCP `image` 渲染给用户**。必须在发给用户的同一条回复正文中直接嵌入返回的 `qr_image_path` PNG（使用正斜杠路径，**不要放进代码块或加反引号**）：
   `![抖音登录二维码](C:/path/from/qr_image_path.png)`
3. 同时附带 `verification_url` 作为兜底，并用普通 Markdown 超链接格式展示：
   `[点击在浏览器打开抖音授权页](实际 verification_url)`
   不要把超长链接写进行内反引号代码块中，避免移动端或窄窗横向溢出无法查看。
4. 明确标注过期时间（依据 `expires_at`），请用户用抖音「扫一扫」扫码确认后回复。
5. 用户回复已确认后，调用 `auth_complete`；仍为 `pending` 时按 `retry_after_seconds` 等待后再重试，不要并发轮询；二维码过期才重新 `auth_begin`。
6. 只有 `logged_in` 为 `true` 才算登录成功。

## 常用工具

- `status`：检查 CLI 是否就绪、版本（应为 `1.0.12+`）与本地登录态。
- `install`：重试或 `force: true` 覆盖重装当前版本的官方 CLI（已内置 Windows `EPERM` 锁定重试）。
- `video_list`：列出已发布作品，参数 `count`（1–30）、`max_time`/`min_time`（**Unix 毫秒**）、`type`、`extra`。
- `video_text`：按 `video_id` 获取作品文本（`high_quality_text`）；**务必传入字符串形式的 19 位数字 ID**（如 `"7612345678901234567"`），避免 JSON 数字丢失 64 位精度。
- `user_favorites`：查询用户收藏作品，参数 `count`（1–30）、`max_time`/`min_time`（**注意：本接口时间单位是 Unix 微秒**）、`extra`。
- `auth_logout`：仅在用户明确要求退出登录时调用。

## 平台注意

- Windows 官方 CLI 暂不支持原位 `self update`；如需强制重装，直接调用 `install({ force: true })`。
- Linux arm64 的扫码登录在官方 auth 参考中标注为不支持（PC 设备 SDK 限制）；不要反复重试，按官方限制说明即可。

## 安全与错误

- 不要读取、打印或传播 token、私钥与完整认证凭证；不要使用 `--debug-unsafe`。
- `AUTH_REQUIRED`：按上面的扫码流程重新授权。
- `AUTH_REFRESH_FAILED`：本次续期失败，让用户稍后重试，不要擅自 `auth_logout`。
- 返回服务端错误（含 `LogID`）或 `item_id not available` 时，如实告知原因与可用范围，不伪造结果。

## 官方资料

- 安装指南：https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md
- 开放平台：https://open.douyin.com/
- CLI 使用说明：https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html
