# NIBI Plugin Catalog

NIBI 的**公开插件目录**：把各平台的官方 CLI / 工具以 NIBI 插件的形式收进来，让用户在 NIBI 插件市场里点一次安装就能用。

这个仓库不是上游的提交仓，也不镜像上游二进制。产品本身由上游维护；NIBI 只维护：

- 目录条目（官方名称、Logo、版权/商标、安装方式、版本）；
- 薄适配器（`plugin.json` + `mcp.json` + `server.mjs` + 技能）；
- 校验、冒烟测试和下架规则。

## 当前条目

| 条目 | 类型 | 上游 | 说明 |
| --- | --- | --- | --- |
| [`douyin-open-cli`](catalog/douyin-open-cli/) | platform | 抖音开放平台 | 首次使用自动从抖音官方源安装 CLI；扫码登录后可发布视频、搜索内容、查询用户资料 |

## 在 NIBI 里添加

1. 打开 **设置 → 插件 → 添加市场源**。
2. 选择 GitHub，填入 `Ebonyhtx/nibi-plugin-catalog`。
3. 刷新后进入「社区」或「公开」分段（取决于客户端的 `publisherClass` 支持情况），找到条目并安装。

适配器首次启动时会自动准备官方 CLI；用户不需要单独安装、配置 PATH 或选择版本。

## 目录规则

- **不打包上游二进制**。需要二进制时，由适配器在用户确认后从上游官方源下载，校验 SHA256，装进插件自己的数据目录。
- **不改上游名字**。`displayName` 使用官方产品名；内部 `name` 只是小写 slug。
- **登记版权与商标**。每个条目必须在 `entry.json` 的 `legal` / `branding` 中写清上游、商标所有者、许可/条款链接。
- **上游维护上游，NIBI 维护目录和适配器**。不要求上游提交 PR、加 CODEOWNERS 或做承诺。
- **公开可见不等于官方安全背书**。来自本目录的条目是 community 信任级；只有进入 `nibi-official` 并由 NIBI 签名的条目才是 official 信任。

## 开发

```sh
npm test          # 单元测试 + MCP 冒烟
npm run validate  # 条目、清单、适配器、法律字段校验
npm run build     # 生成 marketplace.json 和 dist/*.zip
npm run check     # 校验 marketplace.json 是否与生成结果一致
```

需要 Node.js 22+，无第三方依赖。

## 许可

本仓库的目录与适配器代码使用 MIT；各上游产品、Logo、名称的版权与商标归各自所有者，详见每个条目的 `legal` 与 `branding` 字段。
