# 架构与模块逻辑（`architecture/`）

本目录按子系统说明 astro-blog 当前的运行逻辑和模块边界，随代码实现同步更新。

- **范围**：职责边界、核心概念、状态归属、主流程、关键约束、失败与恢复、已知限制。
- **不在这里重复的内容**：字段和契约见 [`references/`](../README.md#参考文档)，历史提案见 [`designs/`](../designs/README.md)。
- **模板**：[`templates/architecture.md`](../templates/architecture.md)。

| 文档 | 对应源码 | 说明 |
| --- | --- | --- |
| [阅读端](site.md) | `apps/site/` | 构建流程、中英路由、加密和解锁、主题、构建时与浏览器之间的交接、开发服务器 |
| [studio 编辑器](studio-editor.md) | `apps/studio/src/client/editor/` | ProseMirror、分块渲染、原生节点视图、React 菜单、表格手柄 |
| [studio 服务端](studio-server.md) | `apps/studio/src/server/`, `apps/studio/src/client/api/` | 四层结构、草稿和发布的流程、API 契约、冲突检测 |
| [部署 action](deploy.md) | `action.yml`, `deploy/`, `.github/workflows/` | 内容仓库怎样拉起整套博客：配置推导、构建、Cloudflare 资源、运行摘要、发布流程 |

`packages/` 和内容格式目前仍以 [Design 01](../designs/01-astro-blog/README.md) 及其 §15 实现备注为准。改动到这些部分时，按模板补写对应的架构文档。
