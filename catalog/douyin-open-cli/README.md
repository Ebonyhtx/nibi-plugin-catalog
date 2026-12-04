# 抖音开放 CLI

抖音开放平台官方命令行工具的 NIBI 连接器。NIBI 不分发 CLI 二进制；首次使用时，适配器从抖音官方发行地址下载对应平台的 CLI，校验官方 `SHA256SUMS` 后装进插件自己的数据目录。

## 在 NIBI 里使用

1. 在插件市场找到「抖音开放 CLI」，点安装。
2. 安装完成后直接使用；首次需要登录时，工具会返回二维码，用抖音「扫一扫」扫码确认。
3. 卸载插件会一并删除适配器和插件目录内的 CLI；不会修改系统 PATH，也不会写 `~/.agents/skills`。

## 工具

- `status`：CLI 是否就绪、版本、登录状态
- `auth_begin` / `auth_complete`：扫码登录
- `video_list` / `video_get`：查看作品（只读）
- `search`：搜索视频、图文、用户（只读）
- `user_profile` / `user_follower_count`：查看授权用户资料（只读）
- `video_publish`：发布视频；默认 dry-run，用户明确确认后才真正发布
- `auth_logout`：退出登录

## 上游

- 官网：https://open.douyin.com/
- 安装指南：https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md
- 使用说明：https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html

## 平台注意

- Windows：官方 CLI 暂不支持 `self update`；需要升级时用 `install` 工具强制重装，或按官方安装指南重跑安装器。
- macOS / Linux：CLI 会自行检查更新；插件只负责首次安装。
- Linux arm64：官方 auth 参考标注 PC 设备 SDK 不支持该架构的扫码登录；已有有效 token 时业务接口仍可能可用。遇到登录失败时按官方说明处理，不要反复重试。

## 版权与商标

抖音开放 CLI 的版权归抖音 / 字节跳动所有，使用受抖音开放平台条款约束。本目录中的适配器是 NIBI 维护的薄连接器，与抖音无隶属或背书关系；「抖音」「Douyin」及抖音开放平台 Logo 是其各自所有者的商标，仅用于识别上游产品。
