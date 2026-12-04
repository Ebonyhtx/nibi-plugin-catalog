# 贡献指南

## 加一个条目

1. 建目录：`catalog/<id>/`，`<id>` 用小写 slug。
2. 写 `entry.json`，字段见 [`schema/entry.schema.json`](../schema/entry.schema.json)。
3. 如果上游没有现成的 NIBI/Agent Plugins 包，写一个薄适配器到 `catalog/<id>/adapter/`：
   - `plugin.json`：根清单，NIBI 专属字段放 `extensions["com.nibistudio.nibi"]`；
   - `mcp.json`：MCP stdio 声明；
   - `server.mjs`：零依赖 Node MCP server；
   - `skills/<id>/SKILL.md`：给 Agent 的使用说明。
4. 把官方 Logo 放 `assets/<id>/`，并在 `branding.logoSource` 记录来源。
5. 跑 `npm test` 和 `npm run validate`，再跑 `npm run build`。

## 适配器要求

- **不提交上游二进制**：`.exe`、`.dll`、`.so`、`.dylib`、`.node`、`.zip`、`.tar.gz` 一律不要进适配器目录。
- **需要 CLI 时**：从上游官方源下载，校验官方发布的 SHA256，解压到 `NIBI_PLUGIN_DATA` 下的私有目录；不要写 PATH、不要写 `~/.agents`。
- **自动装是默认体验**：适配器启动时检查/准备 CLI；失败时返回明确错误和官方安装链接，不弹设置向导。
- **不读 token、不打印 token、不使用 `--debug-unsafe`**。
- **写操作默认 dry-run**；只有用户明确确认后才传 `--yes`。
- **平台差异要显式处理**：不支持的平台返回清晰错误，不要假装可用。

## 条目字段约定

- `publisherClass`：
  - `nibi`：NIBI 官方维护；
  - `platform`：大平台/上游官方产品（如 Cloudflare、GitHub CLI、抖音开放 CLI）；
  - `community`：个人或社区开发者。
- `maintainedBy`：`nibi` 或 `upstream`，表示产品/适配器的主要维护方。
- `publisherType`：保留旧字段，当前统一写 `community`（官方市场之外的来源）。

## 法律

- 使用官方产品名做识别，不自行发明“XX 收录”之类名称。
- Logo 使用官方资产，并在 `branding` 里记录来源、商标所有者和品牌规范链接；如果上游明确禁止第三方目录使用 Logo，退回文字。
- `legal.copyright`、`legal.license`、`legal.termsUrl` 必须指向上游；不要声称 NIBI 拥有上游产品。
- 适配器代码使用 MIT；上游产品仍受上游条款约束。
