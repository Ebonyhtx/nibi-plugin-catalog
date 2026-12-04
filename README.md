# NIBI 插件目录

> NIBI Plugin Catalog

把各平台的官方 CLI 和工具接进 NIBI。装一次，就能在 NIBI 里完成登录、查询和操作。

## 为什么有这个目录

官方 CLI 通常要自己下载、配置 PATH、记命令、处理登录。这个目录把它们变成 NIBI 插件：

- 在 NIBI 插件市场点安装；
- 首次使用时自动从上游官方源准备 CLI，并校验官方 SHA256；
- 不把二进制放进插件包，不修改系统 PATH，不写全局 Skill；
- 卸载插件即删除插件目录内的 CLI。

产品本身由上游维护；NIBI 维护目录条目和连接器。

## 目录里有什么

| 产品 | 上游 | 能做什么 | 状态 |
| --- | --- | --- | --- |
| [抖音开放 CLI](catalog/douyin-open-cli/) | 抖音开放平台 | 扫码登录、查看作品、搜索内容、查看用户资料、确认后发布视频 | 可用 |

后续会按同一格式加入更多平台，例如 Cloudflare、GitHub CLI、腾讯云。

## 安装

1. 打开 NIBI：**设置 → 插件 → 商店**。
2. 搜索产品名，例如「抖音开放 CLI」，点安装。
3. 首次使用会准备官方 CLI；需要登录时按提示扫码。

如果商店里没有这个目录源，可以在 **设置 → 插件 → 添加市场源** 里添加：

```text
GitHub: Ebonyhtx/nibi-plugin-catalog
```

## 安全与信任

- **只从上游官方源下载**：每个连接器使用上游公布的版本地址和 `SHA256SUMS`，校验通过才安装。
- **不碰系统环境**：CLI 默认装在插件自己的数据目录，不修改 PATH，不写 `~/.agents/skills`。
- **权限可见**：连接器声明的网络、进程等权限会在安装或启用时展示；写操作默认预览，需用户确认。
- **不是 NIBI 官方市场**：本目录是上游官方产品的入口，条目由上游维护；NIBI 官方签名的插件在 `nibi-official` 市场。
- **版权与商标**：每个条目在详情页登记上游、版权、商标和条款；名称与 Logo 仅用于识别上游产品。

## 参与

- 想把自己的官方 CLI 加进来：先读 [CONTRIBUTING.md](CONTRIBUTING.md)，再开 issue 或 PR。
- 不要求上游维护 NIBI 连接器；连接器由 NIBI 维护，欢迎上游接管。
- 安全问题请通过 GitHub 私密漏洞报告，不要在公开 issue 里贴 token 或账号信息。

## 开发

```sh
npm test          # 单元测试 + MCP 冒烟
npm run validate  # 条目、清单、连接器、法律字段校验
npm run build     # 生成 marketplace.json 和 dist/*.zip
npm run check     # 校验 marketplace.json 是否与生成结果一致
```

需要 Node.js 22+，无第三方依赖。

## 许可

本仓库的目录与连接器代码使用 MIT。各上游产品、名称、Logo 的版权与商标归各自所有者；本目录不表示 NIBI 与上游存在隶属或背书关系。
