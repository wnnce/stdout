# Design 02：studio 服务端分层与 API 契约

| 字段 | 值 |
| --- | --- |
| **Status** | `Implemented` |
| **Target Module** | `apps/studio/src/server/`, `apps/studio/src/client/api/`, `test/`, `AGENTS.md`, `docs/` |
| **Base Commit** | 无（这次重写时清空了仓库历史，见 §5） |
| **Created** | `2026-12-06` |
| **Updated** | `2026-12-06` |
| **Related ADRs** | [ADR-0001](../adrs/ADR-0001-studio-api-contracts.md) |

## 1. 背景与思路

studio 服务端原来只有两个大文件：`app.ts` 放全部路由，`studio.ts` 是一个 642 行的 `Studio` 类，管文章、关于页、随记、设置、部署状态和摘要缓存。存在这些问题：

- 业务规则混在路由里，例如主题名校验、图片大小和类型检查、预览渲染。
- 草稿的写入和乐观锁在多个方法里各写了一遍。
- 请求体的 schema 是照着 `@blog/content` 手抄的。
- 前后端共用的类型 `shared/types.ts` 是手写的，没有任何机制保证它和服务端实际返回的数据一致。

思路是照搬 `agent-orchestrator` 的后端结构和开发规范，按这个项目的规模裁剪：

- 源码分层，每层只能依赖更低的层，由测试强制。
- 路由只做"解析输入、调一个服务方法、返回结果"。
- 用 zod 写 OpenAPI 契约，由契约生成客户端类型。
- 统一的 `AppError` 错误类型。
- 规范写进 `AGENTS.md`，配上评审、测试、文档三个 skill。

## 2. 目标与非目标

- **目标**：
  - 服务端分层清楚，每个规则只写在一个地方。
  - 前后端类型从契约生成，契约变了而客户端没跟上时，检查会失败。
  - 分层、契约和代码风格的规则都尽量写成测试。
- **非目标**：
  - 不改变功能和界面行为。API 路径只有一处改名，见 §3.1。
  - 不照搬参考项目里这里用不上的部分：七层结构、`features/`、SDK、OpenTelemetry、事件总线、Memory 和 Postgres 两套存储实现、统一的出站 HTTP 客户端。

## 3. 设计方案

### 3.1 分层

```mermaid
flowchart LR
  main["main.ts<br/>组装"] --> http
  http["http/<br/>中间件、契约、路由"] --> services
  services["services/<br/>业务规则"] --> platform
  platform["platform/<br/>配置、日志、SQLite、草稿、内容存储、S3"] --> domain
  services --> domain
  http --> domain
  domain["domain/<br/>错误、草稿 schema、发布相关类型"]
```

| 层 | 目录 | 内容 |
| --- | --- | --- |
| 1 | `domain/` | `AppError` 一族和错误码、`Clock`、文章草稿的 schema、`COMMIT_PATTERN` 和部署状态 |
| 2 | `platform/` | 环境配置、`Logger`、SQLite（Drizzle）、`Drafts`（草稿表和乐观锁）、`ContentStore`（GitHub 和本地两种实现）、`ContentIndex`（按 blob sha 缓存摘要）、`S3Storage` |
| 3 | `services/` | `PostService`、`NoteService`、`AboutService`、`SettingsService`、`MediaService`、`PreviewService`、`StatusService` |
| 4 | `http/` | `studioGuard`（Host、Origin、`X-Studio`）、`contracts/`、`routes/`、错误映射、OpenAPI 文档、生产环境的静态文件服务 |
| — | `main.ts`、`testing.ts` | 组装入口；测试按同样的方式组装 |

`test/layers.ts` 检查以下规则，`test/architecture.test.ts` 里有用构造样例验证检查器本身的测试：

- 下层不能引入上层。
- `http/routes` 和 `http/contracts` 不能直接引入 `platform`。
- 模块之间不能有循环依赖。
- 只有 `platform/` 能调用 `fetch`。
- 只有 `platform/logger.ts` 能写 console。

### 3.2 API 变更

- 契约放在 `http/contracts/<领域>.ts`，用 `@hono/zod-openapi` 的 `createRoute` 加 zod schema 声明。处理函数只通过 `c.req.valid(...)` 读取输入。
- 设置文件（site、links、notices）和笔记的 schema 直接复用 `@blog/content`。文档用递归的 `DocNode` 描述结构，再用 `isDoc` 做深度和大小的限制。
- schema 的名字统一用 zod 自带的 `.meta({ id })` 声明，不用 `.openapi()`。原因见 §5。
- `bun run generate:api` 会生成 `apps/studio/openapi.json` 和 `src/client/api/schema.gen.ts`。客户端通过 `openapi-fetch` 调用，`src/client/api/types.ts` 给生成的类型起名字。原来的 `src/shared/` 删掉了。
- 错误响应统一为 `{ error: <错误码>, message }`：
  - 错误码见 `domain/errors.ts`，例如 `draft_conflict`、`content_conflict`、`post_not_found`、`media_disabled`。
  - 客户端靠状态码和错误码区分失败原因，不靠消息文字。
- 创建资源返回 201，没有返回内容的操作返回 204。
- 唯一的路径变化：`GET /api/posts/{id}/history` 改名为 `GET /api/posts/{id}/revisions`，返回 `{ revisions }`；`GET /api/themes` 改为返回 `{ themes }`。按约定，响应都是对象，不直接返回数组。
- 运行中的 studio 在 `/api/openapi.json` 提供同一份文档。

### 3.3 数据库变更

没有变更。迁移目录 `drizzle/` 保持不变，这样已有的本地数据库可以直接使用。

## 4. 测试覆盖点

| 层 | 测试 | 覆盖内容 |
| --- | --- | --- |
| 服务 | `services/*.test.ts`，使用 `testing.ts` 的 `createStudio` 和一个临时 git 仓库 | 草稿和发布的完整流程；过期的保存返回 `draft_conflict`；文件在别处被改返回 `content_conflict`；发布前的标题、链接名和加密分组校验；撤回发布和删除；文章列表的筛选、分页和摘要缓存；随记按月归档和游标分页；设置文件的 sha 保护和主题校验；关于页；图片上传的各种拒绝情况 |
| platform | `drafts.test.ts`、`logger.test.ts`、`content/github.test.ts`、`media/s3.test.ts` | 时间戳严格递增；`put` 保留 `baseSha`；GitHub 存储的冲突和重试；S3 签名 |
| HTTP | `http/app.test.ts` | Host、Origin、`X-Studio` 三道检查；各种状态码和错误码；`AppError` 按自身状态返回，未知错误返回 500；上传 |
| 契约 | `apps/studio/scripts/generate-api.test.ts` | 服务实际提供的文档等于从契约构建的文档；`openapi.json` 和 `schema.gen.ts` 是最新的 |
| 架构 | `test/architecture.test.ts` | 包之间的边界和 studio 服务端的分层 |

## 5. 实现说明

- **与原提案的差异**：
  - **schema 名字用 `.meta({ id })` 而不是 `.openapi()`。** zod 4 在创建 schema 时就把方法挂到实例上，只有在 `@hono/zod-openapi` 被引入之后创建的 schema 才有 `.openapi()`。`@blog/content` 的 schema 和 domain 里的 schema 是否可用，取决于模块的加载顺序；`.meta()` 是 zod 自带的方法，不受加载顺序影响。
  - **生成的文件不交给 Prettier 和 Biome 处理**（见 `.prettierignore` 和 `biome.json`），否则会和生成器的输出不一致。
  - **整个仓库开启了 `exactOptionalPropertyTypes`**，包括阅读端。为此新增了 `client/lib/patch.ts`：表单里把可选字段设成 `undefined`，表示删除这个字段。S3 的配置也改成了独立的 `S3Config` 接口，不再借用环境变量的类型。
  - **加密分组密码的强度检查改到构建时。** 原来的 `isStrongPassword` 没有任何调用方，其中"4 个单词"那一条也从来不起作用。现在 `ENCRYPTION_GROUPS` 里少于 12 个字符的密码会让构建失败，并报出所在的组。
  - **仓库历史在这次重写时重置**，按新的提交规范重新提交，所以 Base Commit 为空。
- **同步更新的文档**：[`architecture/studio-server.md`](../../architecture/studio-server.md)、[ADR-0001](../adrs/ADR-0001-studio-api-contracts.md)、`AGENTS.md`、[Design 01 §15.8](../01-astro-blog/README.md#158-studio-服务端重写2026-12-06)。
