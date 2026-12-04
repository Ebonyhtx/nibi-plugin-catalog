# 贡献指南

感谢参与。这个仓库是 NIBI 的公开插件目录：上游产品由各自厂商维护，NIBI 维护目录条目和连接器。

## 开发环境

需要 Node.js `24.22.2`（见 `.nvmrc` / `mise.toml`）和 Git。仓库没有运行时 npm 依赖。

```sh
npm test                 # 单元测试 + MCP 冒烟
npm run validate         # 条目、清单、连接器、法律字段校验
npm run build            # 生成 marketplace.json 和 dist/*.zip
npm run check            # 校验 marketplace.json 与生成结果一致
node scripts/check-public-repo.mjs
```

## 加一个条目

1. 建目录：`catalog/<id>/`，`<id>` 用小写 slug。
2. 写 `entry.json`，字段见 [`schema/entry.schema.json`](schema/entry.schema.json)。
3. 如果上游没有现成的 NIBI/Agent Plugins 包，写一个薄连接器到 `catalog/<id>/adapter/`：
   - `plugin.json`：根清单，NIBI 专属字段放 `extensions["com.nibistudio.nibi"]`；
   - `mcp.json`：MCP stdio 声明；
   - `server.mjs`：零依赖 Node MCP server；
   - `skills/<id>/SKILL.md`：给 Agent 的使用说明。
4. 把官方 Logo 放 `assets/<id>/`，并在 `branding.logoSource` 记录来源。
5. 跑 `npm test`、`npm run validate`、`npm run build` 和 `npm run check`。

## 连接器要求

- **不提交上游二进制**：`.exe`、`.dll`、`.so`、`.dylib`、`.node`、`.zip`、`.tar.gz` 一律不要进仓库。
- **需要 CLI 时**：从上游官方源下载，校验官方发布的 SHA256，解压到 `NIBI_PLUGIN_DATA` 下的私有目录；不要写 PATH、不要写 `~/.agents`。
- **自动准备是默认体验**：连接器启动时检查/准备 CLI；失败时返回明确错误和官方安装链接，不弹设置向导。
- **不读 token、不打印 token、不使用 `--debug-unsafe`**。
- **写操作默认 dry-run**；只有用户明确确认后才传 `--yes`。
- **平台差异要显式处理**：不支持的平台返回清晰错误，不要假装可用。

## 条目字段约定

- `publisherClass`：
  - `nibi`：NIBI 官方维护；
  - `platform`：大平台/上游官方产品（如 Cloudflare、GitHub CLI、抖音开放 CLI）；
  - `community`：个人或社区开发者。
- `maintainedBy`：`nibi` 或 `upstream`，表示产品/连接器的主要维护方。
- `publisherType`：保留旧字段，当前统一写 `community`（官方市场之外的来源）。

## 公开仓规则

这些规则由 CI（`scripts/check-public-repo.mjs`）和评审强制执行：

1. **不提交密钥/凭据**：token、私钥、cookie、签名材料、keystore 口令、真 provider key 都不行；测试夹具必须使用明显的假值。
2. **不提交内部基础设施**：私有 IP、内部主机名、VPN/SSH 细节、服务器路径、运维手册都不行；公开产品端点可以。
3. **不提交本机绝对路径**：`D:\...`、`/Users/<name>/...`、机器专属缓存目录都不行。
4. **不提交上游二进制或归档**：连接器在运行时从上游官方源下载。
5. **公开 workflow 不使用 self-hosted runner**。
6. **使用 `pull_request`，不用 `pull_request_target`**；fork PR 不能拿到仓库 secret。
7. **最小权限**：workflow 默认 `permissions: contents: read`；确需更高权限时说明原因。
8. **固定 action**：第三方 action 固定到完整 commit SHA。
9. **文档面向公众**：不写内部业务计划、定价、事故、客户数据或私有拓扑。

## 提交信息

使用 `<type>(<scope>): <summary>`，英文祈使句，摘要不超过 72 字符：

```text
feat(catalog): add Cloudflare connector
fix(douyin): handle expired QR code
docs: explain install modes
```

允许的 `type`：`feat`、`fix`、`docs`、`chore`、`refactor`、`test`、`build`、`ci`、`perf`、`revert`。`scope` 可选，用小写 slug。

## Pull request

- 一个 PR 只做一件事，描述背景、设计意图和前后行为。
- 行为变化要补测试；连接器变化要报告真实 CLI/MCP 冒烟结果。
- 不要提交构建产物、本地数据目录、日志或带个人路径/凭据的截图。
- PR 需要公开 CI 全绿和 review；合并前保持线性历史。

## 法律

- 使用官方产品名做识别，不自行发明“XX 收录”之类名称。
- Logo 使用官方资产，并在 `branding` 里记录来源、商标所有者和品牌规范链接；如果上游明确禁止第三方目录使用 Logo，退回文字。
- `legal.copyright`、`legal.license`、`legal.termsUrl` 必须指向上游；不要声称 NIBI 拥有上游产品。
- 连接器代码使用 MIT；上游产品仍受上游条款约束。详见 [LICENSING.md](LICENSING.md)、[TRADEMARKS.md](TRADEMARKS.md)。

## 联系

非安全问题请开 GitHub issue；安全报告走 [SECURITY.md](SECURITY.md) 的私密通道。
