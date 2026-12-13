# Design 06: API Key 与 MCP

| 字段 | 值 |
| --- | --- |
| **Status** | `Implemented` |
| **Target Module** | `apps/studio/src/server`（`domain/access`、`platform/api-keys`、`services/{access,api-keys,agent}`、`http/{auth,mcp}`、各路由契约）、`apps/studio/src/client`（API Key 页）、`packages/document`（Markdown 转换） |
| **Base Commit** | `a7a386576cdfe1ba9f4b1d9a4351030c56f0dc5d` |
| **Created** | `2026-12-07` |
| **Updated** | `2026-12-07` |
| **Related ADRs** | 无 |

## 1. 背景与思路

现在能操作 studio 的只有两种身份：浏览器里登录的作者（GitHub 会话），以及 `STUDIO_AUTH=off` 时受信任网络里的任何人。脚本和 agent 没有办法调用 API；文章正文是 Tiptap JSON，agent 也很难直接写。

这份设计把"谁在调用"做成服务端的一等概念：每个请求先认出**调用者**（会话、API Key 或关闭登录时的匿名），每个接口声明它需要的**访问级别**，统一在一个地方检查。在此之上：

- **API Key**：作者在 studio 里创建，带名称、级别和有效期，用 `Authorization: Bearer` 调用 REST 和 MCP。
- **MCP**：`/api/mcp` 上的无状态 Streamable HTTP 服务。工具按 key 的级别过滤，正文用 Markdown 读写，由 `@blog/document` 负责和文档互转。

不保留旧的认证写法：`session.ts` 的 `requireSession` 和 `PUBLIC_PATHS` 被调用者识别和逐接口的访问级别取代。

## 2. 目标与非目标

- **目标**：
  - API Key：三个级别（只读、写草稿、发布），有效期默认 90 天、可选永不过期；只存哈希，创建时显示一次；可撤销；记录最后使用时间。
  - 所有接口都声明访问级别；漏写的接口过不了测试。REST 和 MCP 共用同一套检查。
  - MCP：工具列表按级别过滤；读写正文用 Markdown（CommonMark + GFM，加上提示块、Mermaid、公式）；发布是单独的工具。
  - Bun 和 Workers 上是同一套代码，不需要 Durable Objects。
- **非目标**：
  - OAuth（claude.ai 连接器那种接入方式）。
  - MCP 里的删除、撤回、站点设置、关于页、图片上传（REST 用发布级 key 仍可做）。
  - Markdown 表达不了的样式：文字颜色、高亮色、下划线、图片尺寸和裁剪、文章引用的写入。
  - key 级别的限流。key 是 256 位随机数，猜不出来；滥用靠撤销。

## 3. 设计方案

### 3.1 调用者和访问级别

```mermaid
flowchart LR
  R[请求] --> G{Authorization: Bearer?}
  G -- 是 --> K[按 key 认人<br/>无效 / 过期 → 401]
  G -- 否 --> C{会话 cookie?}
  C -- 有效 --> S[作者]
  C -- 无 --> O{STUDIO_AUTH=off?}
  O -- 是 --> A[匿名，作者权限]
  O -- 否 --> N[未登录]
  K --> L[调用者]
  S --> L
  A --> L
  N --> L
  L --> X{接口要求的级别}
```

| 访问级别 | 谁满足 | 接口 |
| --- | --- | --- |
| `public` | 任何人 | 登录流程、`/auth/session`、`/auth/logout` |
| `read` | 只读及以上的 key、作者 | 所有只读接口（含预览渲染、`openapi.json`） |
| `write` | 写草稿及以上的 key、作者 | 新建文章、保存/修改/丢弃草稿、恢复旧版本到草稿、关于页草稿、上传图片 |
| `publish` | 发布级 key、作者 | 一切直接提交到 git 的操作：发布、撤回、删除文章，随记的增删改，关于页发布，站点设置、友链、公告 |
| `owner` | 只有作者（会话或关闭登录） | API Key 的管理、退出所有设备 |

- 级别是包含关系：`publish` ⊃ `write` ⊃ `read`。key 最高只能是 `publish`，永远到不了 `owner`：一个 key 不能创建或撤销 key。
- 每个路由契约用 `"x-access"` 声明级别（会出现在 OpenAPI 文档里，脚本和 agent 读文档就知道要什么级别），注册时据此挂上检查。一个测试保证每个契约都声明了。
- 不够级别：401（没有调用者，或 key 无效、过期）或 403（`insufficient_access`，消息说明需要的级别）。
- **CSRF 防护只对浏览器请求**：`X-Studio` 和 `Origin` 检查只在请求不带 `Authorization: Bearer` 时进行。浏览器不会自动带这个头，跨站页面也加不上（需要预检，studio 不应答），所以带 Bearer 的请求不可能是跨站伪造。`Host` 检查对所有请求都做。
- `STUDIO_AUTH=off` 时：不带 key 是匿名作者，带了 key 就按 key 认人、按 key 的级别检查，方便本地测试权限。

### 3.2 API Key

- **格式**：`sk_stdout_` + 32 字节随机数（base64url）。固定前缀让泄露的 key 在日志和仓库里容易认出来。
- **存储**：只存 SHA-256；列表显示前缀（如 `sk_stdout_Ab3d…`）、名称、级别、创建时间、过期时间、最后使用时间。
- **有效期**：创建时选 7 / 30 / 90 / 365 天、自定义日期或永不过期，默认 90 天。过期的 key 仍在列表里（标为已过期），用它请求返回 401 `api_key_expired`，作者可以删掉。
- **最后使用时间**：一小时最多写一次，避免每个请求都写数据库。
- **管理界面**：侧边栏新增"API Key"页：列表、创建（显示一次 key 和复制按钮）、撤销；页面上给出 MCP 地址和客户端配置示例。

### 3.3 MCP

- **传输**：官方 SDK（`@modelcontextprotocol/sdk`）的 `WebStandardStreamableHTTPServerTransport`，无状态模式（不发会话 id），直接返回 JSON。每个请求新建一个 `McpServer`，只注册调用者够级别的工具。SDK 默认的 ajv 校验器在 Workers 上不能用（运行时生成代码），换成 SDK 自带的 `CfWorkerJsonSchemaValidator`。
- **路径**：`/api/mcp`，和 REST 共用 Host 检查、调用者识别；要求至少 `read`。
- **工具**：

  | 工具 | 级别 | 做什么 |
  | --- | --- | --- |
  | `get_site` | read | 站点名称、简介、作者、时区、加密分组，给 agent 当上下文 |
  | `list_posts` | read | 按关键词和状态筛选、分页 |
  | `get_post` | read | 元数据 + Markdown 正文 + `updatedAt`；用了 Markdown 表达不了的样式时附上提示 |
  | `list_notes` / `get_note` | read | 随记列表（摘要）和单条随记（Markdown） |
  | `create_post` | write | 标题、Markdown、标签、链接名、摘要 → 新草稿 |
  | `update_post` | write | 改这些字段中的任意几个，必须带 `get_post` 给的 `updatedAt`（乐观锁：编辑器里同时在改时不会互相覆盖） |
  | `publish_post` | publish | 发布草稿，可带发布说明 |
  | `create_note` | publish | 发一条随记（随记没有草稿，创建即发布） |

  每个工具标注 `readOnlyHint` / `destructiveHint` / `idempotentHint`，客户端据此决定是否先问人。
- **分层**：工具只调 `AgentService` 的一个方法。`AgentService`（`services/agent.ts`）是面向 agent 的用例层：组合文章、随记、设置服务和 Markdown 转换，可以脱离 MCP 单独测试。`create_post` / `update_post` 背后是 `PostService` 新增的"带初始字段新建"和"按字段修改草稿"，REST 也同样提供（`POST /posts` 可带字段，新增 `PATCH /posts/{id}`），REST 和 MCP 能力一致。

### 3.4 Markdown ↔ 文档

`packages/document/src/markdown.ts`，纯函数，不依赖 DOM：解析用 `mdast-util-from-markdown`（加 GFM 和 math 扩展），输出用 `mdast-util-to-markdown`。

| Markdown | 文档 |
| --- | --- |
| CommonMark：标题、段落、强调、行内代码、链接、图片、引用、列表、分隔线、换行 | 对应节点和标记；图片的 title 当作图注 |
| GFM：表格、任务列表、删除线、自动链接 | `table`（首行是表头）、`taskList`、`strike`、`link` |
| ` ```lang ` | `codeBlock`；语言不认识就是纯文本；`mermaid` 变成图表节点 |
| `$…$`、`$$…$$` | `inlineMath`、`blockMath` |
| `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]` | 提示块：蓝 ℹ️ / 绿 💡 / 紫 ❗ / 黄 ⚠️ / 红 🚫 |
| 原始 HTML、脚注 | 当普通文本，不执行 |

- **读出时**同样的语法；提示块按颜色还原成类型（灰归 NOTE，橙归 WARNING）；文章引用写成指向文章的普通链接。
- **会丢的东西**列在 `losses` 里（文字颜色、高亮、下划线、图片尺寸、提示块的非默认样式、表格单元格里的多段内容），`get_post` 把它告诉 agent：整篇改写正文会丢掉这些。
- 写入的文档照常经过 `isDoc` 的大小和深度限制，发布时照常经过发布 schema 和文章引用检查。

### 3.5 API 变更

- 新增：`GET /keys`、`POST /keys`、`DELETE /keys/{id}`（`owner`）；`PATCH /posts/{id}`（`write`）；`/api/mcp`。
- 修改：`POST /posts` 可带初始字段；所有接口在 OpenAPI 里带 `x-access` 和 Bearer 认证方案。
- 错误码：`invalid_api_key`、`api_key_expired`（401），`insufficient_access`（403）。
- 浏览器端行为不变：studio 自己的页面照旧用会话和 `X-Studio`。

### 3.6 数据库变更

- 新表 `api_keys`：`id`、`name`、`access`、`prefix`、`token_hash`（唯一）、`created_at`、`expires_at`（可空）、`last_used_at`（可空）。只是新增，没有旧数据要迁；部署 action 会自动应用迁移。内容格式不变。

## 4. 测试覆盖点

- 访问级别的包含关系；key 到不了 `owner`。
- key：创建只返回一次明文、库里只有哈希；认人、过期、撤销；最后使用时间的节流。
- 调用者识别：Bearer 有效 / 无效 / 过期；会话；关闭登录时不带 key 和带 key。
- HTTP：带 Bearer 的写请求不需要 `X-Studio`；不带 Bearer 的照旧需要；只读 key 写草稿得 403；key 管理接口拒绝任何 key；每个契约都声明了 `x-access`。
- Markdown：每种语法的解析；提示块五种类型；Mermaid、公式、表格、任务列表、图片图注；HTML 当文本；读出的语法再解析回来一致；`losses` 的统计。
- `AgentService`：新建带字段、按字段修改、乐观锁冲突、发布。
- MCP（进程内客户端）：三个级别看到的工具列表；越级调用失败；`get_post` 返回 Markdown；`create_post` → `publish_post` 走通。

## 5. 实现说明

- **与原提案的差异**：
  - key 管理接口的路径是 `/api-keys`（不是 `/keys`），名字更明确。
  - 不带 key 的请求按浏览器请求处理：写请求先被 `studioGuard` 以缺少 `X-Studio` 拒绝（403），到不了访问级别检查（401）。提示信息里写明了脚本和 agent 要带 `Authorization: Bearer`。关闭登录时匿名就是作者，这道 CSRF 检查必须留着。
  - 行内公式：micromark 把任意两个 `$` 之间都当公式，"costs $5 and $6" 会被误认。解析后按 pandoc 的规则复核：`$` 内侧不能是空白，结尾的 `$` 后面不能紧跟数字，不满足的还原成原文。
  - 粗体里的斜体输出成 `**a _b_**`（输出库为避免 `***` 的歧义这样写），读回来结果一样。
  - `POST /posts` 返回 `{ id, updatedAt }`；`get_site` 额外返回站点地址和最常用的标签，方便 agent 沿用。
  - 2026-12-13 起，文章引用在 Markdown 里写成 `[[id]]`，读出和写回都是同一个引用（原来读出成指向 `/posts/<slug>` 的普通链接，写回时变成普通链接、丢掉 id）。`get_post` 在头部列出被引用文章的标题；`get_site` 还返回系列，`create_post` / `update_post` 接受 `series`。
  - 顺带修了 `Sessions.delete` 没有 await 的写库操作；`safeHref` / `safeImageSrc` 从 `render.ts` 挪到 `@blog/document/urls`，Markdown 转换和渲染器共用，转换器不用为此引入 KaTeX 和 beautiful-mermaid。
- **同步更新的文档**：[`architecture/studio-server.md`](../../architecture/studio-server.md)（调用者、访问级别、API Key、MCP）、`AGENTS.md`（分层、路由声明级别、MCP 工具）、`README.md` 和 `README.zh-CN.md`（API Key 与 MCP 一节）。
