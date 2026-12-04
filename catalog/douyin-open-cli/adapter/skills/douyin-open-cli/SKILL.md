---
name: douyin-open-cli
description: 通过 NIBI 的 douyin-open-cli 工具调用抖音开放平台官方 CLI；首次使用会自动从抖音官方源安装 CLI，登录用抖音扫码，发布视频前必须让用户确认。
---

# 抖音开放 CLI

用 NIBI 提供的 MCP 工具操作抖音开放平台。工具会自动准备官方 CLI，不需要用户手动安装、配置 PATH 或选择版本。

## 什么时候用

- 用户要查看自己已发布的抖音作品、作品详情；
- 用户要搜索抖音的视频、图文或用户；
- 用户要查看自己的抖音资料、粉丝数、关注/收藏/喜欢；
- 用户要发布视频（必须先 dry-run，再让用户明确确认）。

## 首次使用

1. 先调用 `status`。
2. 如果 `install.status` 是 `installing`，告诉用户“正在准备官方 CLI，请稍等”，过几秒再调用一次；不要自己下载二进制。
3. 如果 `install.status` 是 `failed`，把 `install.error` 和 `install.guide_url` 告诉用户，并提供 `install` 工具让用户重试。
4. 如果 `auth.logged_in` 为 false，进入登录流程。

## 登录

1. 调用 `auth_begin`。
2. 把返回的二维码图片直接展示给用户（MCP image content 会由宿主渲染）；同时给出 `verification_url` 作为兜底。
3. 请用户用抖音「扫一扫」扫码并在手机上确认。
4. 用户回复已确认后，调用 `auth_complete`；如果 `status` 仍是 `pending`，按 `retry_after_seconds` 等待后再调用一次，不要并发轮询，也不要重新 `auth_begin`，除非二维码已过期。
5. 只有 `logged_in` 为 true 才能说登录成功；pending 不算成功。

## 常用工具

- `status`：CLI 是否就绪、版本、登录态。
- `video_list`：列出已发布作品，参数 `count`（1–30）、`max_time`、`min_time`、`type`。
- `video_get`：按 `video_id` 获取作品详情。
- `search`：`keyword` 必填；`kind` 可选 `all` / `video` / `users` / `image_text`；可选 `count`、`cursor`、`sort_type`、`publish_time`、`duration`。
- `user_profile`：当前授权用户的资料。
- `user_follower_count`：当前授权用户的公开粉丝数。
- `video_publish`：发布视频。先传 `dry_run: true` 让用户看参数；用户明确说“确认发布”后，再传 `confirm: true`，不要自动加确认。
- `auth_logout`：仅在用户明确要求退出登录时使用。

## 平台注意

- Windows 官方 CLI 不支持自升级；需要更新时调用 `install` 并传 `force: true`。
- Linux arm64 的扫码登录在官方 auth 参考里标注为不支持（PC 设备 SDK 限制）；不要反复重试，按官方说明处理。

## 安全与错误

- 不要读取、打印或传播 token、私钥、二维码内容；不要使用 CLI 的 `--debug-unsafe`。
- `AUTH_REQUIRED`：按上面的登录流程处理。
- `AUTH_REFRESH_FAILED`：本次续期失败，让用户稍后重试；不要立刻 logout 或清空凭据。
- 其它错误：把错误码、用户可读消息和下一步告诉用户；不要伪造成功。
- 发布、评论等写操作必须让用户明确确认；默认 dry-run。

## 官方资料

- 安装指南：https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md
- 开放平台：https://open.douyin.com/
- CLI 使用说明：https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html
