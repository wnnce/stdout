# 设计与决策（`designs/`）

本目录包含两类文档：

| 类型 | 路径 | 用途 | 模板 |
| --- | --- | --- | --- |
| **设计提案** | `docs/designs/<NN>-<kebab-title>/README.md` | 功能演进或大重构的方案、边界和测试覆盖点 | [design-proposal.md](../templates/design-proposal.md) |
| **架构决策记录（ADR）** | [`docs/designs/adrs/ADR-<NNNN>-<kebab-title>.md`](adrs/README.md) | 单个重要的架构或技术选择：背景、结论、备选方案和长期约束 | [adr.md](../templates/adr.md) |

## 约定

- **编号**：新文档按当前最大编号顺延。并行分支产生了相同的编号时，各自保留，不重排旧编号。
- **附件**：某篇设计专用的图、示例配置或 schema，放在这篇设计的目录里，用相对链接引用。
- **落地后更新**：实现完成后把状态改为 `Implemented`，在文末补充与原方案的差异，并把稳定的系统行为同步到 [`architecture/`](../architecture/README.md) 或 [`references/`](../README.md#参考文档)。不回头改历史正文。
- **评审**：新建或大幅重写的设计提案，等作者确认后再提交。

## 设计提案索引

| 编号 | 主题 | 状态 | 日期 |
| --- | --- | --- | --- |
| 01 | [静态博客（Astro + 自写编辑器）](01-astro-blog/README.md) | Implemented | 2026-12-06 |
| 02 | [studio 服务端分层与 API 契约](02-studio-server-layering/README.md) | Implemented | 2026-12-06 |
| 03 | [文章引用](03-post-references/README.md) | Implemented | 2026-12-06 |
| 04 | [更轻的 GitHub 内容存储](04-lighter-github-store/README.md) | Implemented | 2026-12-06 |
| 05 | [代码公开、内容私有，一个 workflow 文件拉起整套博客](05-public-code-private-content/README.md) | Implemented | 2026-12-07 |
| 06 | [API Key 与 MCP](06-api-keys-and-mcp/README.md) | Implemented | 2026-12-07 |

## 架构决策记录（ADR）

索引见 [adrs/README.md](adrs/README.md)。
