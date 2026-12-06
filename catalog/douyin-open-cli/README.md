# 抖音开放 CLI

抖音开放平台官方命令行工具（`1.0.12`）的 NIBI 连接器。安装后可以在 NIBI 里扫码登录、查看已发布作品、提取作品文本，以及查询个人收藏作品。

## 安装

1. 在 NIBI 插件商店搜索「抖音开放 CLI」，点安装。
2. 首次使用会自动从抖音官方源准备 CLI（`1.0.12`），并校验官方 `SHA256SUMS`。
3. 需要登录时，在对话正文显示二维码与授权链接，用抖音「扫一扫」扫码确认。

不需要单独安装 CLI、配置 PATH 或选择版本；若插件目录内已存在旧版（如 `1.0.1`），首次唤醒会自动升级到 `1.0.12` 并保留现有登录态。

## 能做什么

- 扫码登录 / 退出登录；
- 查看当前授权用户已发布的作品列表（`video_list`）；
- 按作品 ID 提取作品文本（`video_text`）；
- 查看当前授权用户的收藏作品列表（`user_favorites`）。

> 说明：抖音开放平台已下线并从新版官方 CLI 中移除了内容/用户搜索、资料/粉丝数、单作品详情与视频发布命令，本连接器已同步更新为官方 `1.0.12` 实际支持的能力。

## 安全与隐私

- 不把 CLI 二进制放进插件包；CLI 默认装在插件自己的数据目录，卸载即删除。
- 不修改系统 PATH，不写 `~/.agents/skills`。
- 登录凭据由官方 CLI 自己管理；NIBI 不读取、不回显 token。
- 写操作默认预览，确认后执行。

## 平台

| 平台 | 支持情况 |
| --- | --- |
| Windows x64 / arm64 | 可用；官方 CLI 暂不支持自升级，更新时在插件里重装 |
| macOS x64 / arm64 | 可用；CLI 会自行检查更新 |
| Linux x64 | 可用；CLI 会自行检查更新 |
| Linux arm64 | 二进制可用；官方 auth 参考标注 PC 设备 SDK 不支持该架构扫码登录 |

## 上游

- 官网：https://open.douyin.com/
- 安装指南：https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md
- 使用说明：https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html

## 版权与商标

抖音开放 CLI 的版权归抖音 / 字节跳动所有，使用受抖音开放平台条款约束。本目录中的连接器由 NIBI 维护，与抖音无隶属或背书关系；「抖音」「Douyin」及抖音开放平台 Logo 是其各自所有者的商标，仅用于识别上游产品。
