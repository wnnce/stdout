# astro-blog 文档

本目录是项目文档的唯一入口。新增、移动或重命名文档时，同步更新本索引和对应子目录的 `README.md`。

## 目录说明

| 目录 | 说明 | 更新方式 | 模板 |
| --- | --- | --- | --- |
| [`architecture/`](architecture/README.md) | 各子系统当前的运行逻辑、职责边界和异常处理 | 随代码实现更新 | [architecture.md](templates/architecture.md) |
| [`references/`](#参考文档) | 约定、规则和契约的速查 | 和代码保持同步 | [reference.md](templates/reference.md) |
| [`designs/`](designs/README.md) | 功能和重构的设计提案 | 落地后更新状态，不回头改历史正文 | [design-proposal.md](templates/design-proposal.md) |
| [`designs/adrs/`](designs/adrs/README.md) | 架构决策记录（ADR） | 只追加；推翻旧决策时新建一篇 | [adr.md](templates/adr.md) |

> `docs/memory/` 是本地的工作记录（项目经过、作者偏好、当前状态、待决事项），不纳入 git，也不属于正式文档。新的会话先读它，但它可能已经过时，要以代码为准。

## 写作要求

- **先结论后细节**：开头用几句话说清楚主题、作用和整体逻辑，再展开。
- **语言直白**：用清晰自然的中文；项目里的专有概念第一次出现时顺手解释。
- **多用图、表和简短示例**：流程和状态用 Mermaid，字段和行为对比用表格，复杂规则配简短示例。
- **按需裁剪章节**：模板里不适用的章节直接删掉，不留空段。
- **一个事实只写在一处**：运行机制写在 `architecture/`，约定和契约写在 `references/`，彼此用链接关联。
- **区分现状和规划**：已实现的行为、已知限制和后续计划分开写。
- **不暴露私密信息**：密码、令牌、私有仓库地址、Tailscale 地址之类的信息不写进文档。

## 入门

| 文档 | 说明 |
| --- | --- |
| [README](../README.md) | 部署一个实例（内容仓库）、本地开发、发布新版本 |
| [AGENTS.md](../AGENTS.md) | 开发规范：目录结构、分层、代码风格、测试、提交 |
| [Design 01](designs/01-astro-blog/README.md) | 整体设计：需求、架构、内容格式、加密、阅读端、studio |

## 架构（`architecture/`）

| 文档 | 对应源码 | 说明 |
| --- | --- | --- |
| [阅读端](architecture/site.md) | `apps/site/` | 构建流程、中英路由、加密和解锁、主题、构建时与浏览器之间的交接 |
| [studio 编辑器](architecture/studio-editor.md) | `apps/studio/src/client/editor/` | ProseMirror、分块渲染、原生节点视图、React 菜单、表格手柄 |
| [studio 服务端](architecture/studio-server.md) | `apps/studio/src/server/` | 四层结构、草稿和发布的流程、API 契约、冲突检测 |
| [部署 action](architecture/deploy.md) | `action.yml`, `deploy/` | 内容仓库怎样拉起整套博客：配置推导、构建、Cloudflare 资源、运行摘要、发布流程 |

## 参考文档

| 文档 | 说明 |
| --- | --- |
| [前端速查](references/frontend.md) | token、字体、组件，以及测试会检查的前端规则 |
| `apps/studio/openapi.json` | studio API 的契约（由 `bun run generate:api` 生成） |

## 设计与决策（`designs/`）

- 设计提案索引：[designs/README.md](designs/README.md)
- 架构决策记录：[designs/adrs/README.md](designs/adrs/README.md)

## 模板（`templates/`）

| 模板 | 用途 |
| --- | --- |
| [templates/architecture.md](templates/architecture.md) | 子系统的架构和运行逻辑 |
| [templates/guide.md](templates/guide.md) | 使用、开发和运维指南 |
| [templates/reference.md](templates/reference.md) | 约定、配置和接口参考 |
| [templates/design-proposal.md](templates/design-proposal.md) | 设计提案 |
| [templates/adr.md](templates/adr.md) | 架构决策记录（ADR） |

## 同步规则

- 调整子系统的职责、流程、关键约束或恢复逻辑时，更新对应的 `architecture/*.md`。
- 调整约定、配置字段或接口契约时，更新对应的 `references/*.md`；API 契约改动还要重新生成 `openapi.json`。
- 设计提案实施完成后，把状态改为 `Implemented`，补充与原方案的差异，并把稳定的行为同步到 `architecture/` 或 `references/`。
- 做出长期有效的关键架构取舍时，补一篇 `designs/adrs/ADR-NNNN-*.md`。

## 其他入口

- 文档写作 skill：[`.agents/skills/blog-docs/SKILL.md`](../.agents/skills/blog-docs/SKILL.md)
- 代码评审 skill：[`.agents/skills/blog-review/SKILL.md`](../.agents/skills/blog-review/SKILL.md)
- 测试规范 skill：[`.agents/skills/blog-testing/SKILL.md`](../.agents/skills/blog-testing/SKILL.md)
