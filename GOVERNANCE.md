# 治理

## 角色

- **上游**：拥有并维护 CLI / 插件本体、发布节奏、许可和商标。NIBI 不要求上游提交 PR 或做维护承诺。
- **NIBI**：维护目录条目、连接器、CI、版本巡检、冒烟测试和下架。
- **社区**：可以提交条目或连接器 PR；由 NIBI 审核合并。

## 信任

- 本仓库是**目录源**，不是 `nibi-official` 官方市场。来自本仓库的安装件是 `community` 信任级。
- 连接器声明 `network` / `process` 等权限时，客户端按社区件规则要求用户同意。
- 只有进入 `nibi-official` 并由 NIBI 签名的条目才是 `official` 信任。公开/社区分段是浏览属性，不是安全等级。

## 公开仓门禁

- `main` 分支要求 `public-repo-policy` 和 `validate` 两个必需检查通过，禁止 force push 和删除分支，保持线性历史。
- `public-repo-policy` 跑公开树扫描、提交历史和提交信息检查；`validate` 跑测试、条目校验、构建和 manifest 一致性检查。
- 公开 workflow 使用 GitHub-hosted runner、`pull_request`、只读权限和固定到完整 commit SHA 的 action。
- 详细规则见 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [SECURITY.md](SECURITY.md)。

## 更新与下架

- 上游发新版：由 NIBI 的定时巡检发现并更新 `entry.json` / 连接器；不依赖上游通知。
- 上游接口 breaking change：连接器由 NIBI 修；修不动就把条目标记为 `degraded` 并下架。
- 安全事件：NIBI 可直接从索引移除条目，并发布公告；已安装用户不会被远程删除，但会停止收到目录更新。

## 商标与版权

- 条目使用官方名称和 Logo 仅用于识别上游产品。
- 每个条目的 `legal` / `branding` 必须登记版权、商标所有者和条款链接。
- 详情页应说明“NIBI 与上游无隶属或背书关系”（除非另有书面合作）。
- 上游要求下架名称/Logo 时，NIBI 在一个发布周期内处理。

## 变号

- `publisherClass` 为 `nibi` / `platform` / `community`；`maintainedBy` 为 `nibi` / `upstream`。
- 分段规则：`nibi` + `platform` → 公开；`community` → 社区；用户自加源 → 个人。
- 不把 `platform` 自动升级为 `official` 信任；两者独立。
