# studio 服务端

| 字段 | 值 |
| --- | --- |
| **状态** | `Stable` |
| **对应源码** | `apps/studio/src/server/`, `apps/studio/src/client/api/` |
| **最后更新** | `2026-12-13` |
| **相关文档** | [Design 02](../designs/02-studio-server-layering/README.md) · [ADR-0001](../designs/adrs/ADR-0001-studio-api-contracts.md) |

> studio 服务端是一个 Hono 应用，有两个入口：`main.ts` 跑在 Bun 上（SQLite），`worker.ts` 跑在 Cloudflare Workers 上（D1，内容固定走 GitHub），两者都通过 `compose.ts` 组装服务。放到公网时用 GitHub 登录，只允许一个账号（`STUDIO_AUTH=github`）；在受信任的网络里也可以不登录（`STUDIO_AUTH=off`）。它把编辑器里的草稿存在 SQLite，发布时把 `content/` 下的 JSON 文件作为一次 commit 写进内容仓库（GitHub API 或本地目录），图片上传到 S3。除了作者的浏览器，脚本和 agent 也能用 API Key 调用 REST API 和 `/api/mcp` 上的 MCP 服务，能做什么由 key 的访问级别决定。代码分为 domain、platform、services、http 四层。

## 1. 职责与边界

- **负责**：
  - 草稿的保存和冲突检测。
  - 把内容校验后发布成 commit。
  - 列出文章和随记，并缓存摘要。
  - 读写设置文件。
  - 渲染预览。
  - 上传图片。
  - 报告部署状态。
- **不负责**：
  - 构建阅读端：CI 在每次 commit 后构建。
  - 内容格式：由 `@blog/content` 的 schema 定义。
  - 文档渲染：由 `@blog/document` 负责。
  - 界面：由 `apps/studio/src/client` 负责，两边只通过 HTTP 交互。
- **依赖方向**：`http → services → platform → domain`，每层只能依赖更低的层（`test/layers.ts`）。路由和契约不能直接用 `platform`。

| 层 | 内容 | 规则 |
| --- | --- | --- |
| `domain/` | `AppError` 和错误码、`Clock`、`postDraftSchema`、`COMMIT_PATTERN`、部署状态、`access`（调用者和访问级别） | 不依赖服务端的其他代码 |
| `platform/` | `config`、`Logger`、`db/`、`Drafts`、`Sessions`、`ApiKeys`、`content/`（`ContentStore`、`GitHubStore`、`LocalStore`、`ContentIndex`、`readJson`、`jsonChange`）、`media/s3` | 只有这一层能调用 `fetch`；只有 `logger.ts` 能写 console |
| `services/` | 每个领域一个服务类，依赖通过一个 `deps` 对象传入。`ContentCatalog`（已发布内容的摘要）和 `ReferenceService`（文章引用）被其他服务共用；`AccessService` 认出调用者，`ApiKeyService` 管 key，`AgentService` 是 MCP 工具背后的用例（Markdown 进出） | 业务规则写在这里，不依赖 Hono 也能测试；服务之间不能循环依赖 |
| `http/` | `guard.ts`、`auth.ts`（认调用者、查访问级别、会话 cookie）、`contracts/`、`routes/`、`mcp/`（MCP 服务和工具）、`openapi.ts`、`app.ts`、`spa.ts` | 一个路由或 MCP 工具只调用一个服务方法；每个契约都声明访问级别 |

## 2. 核心概念与状态

| 概念 | 说明 | 存储位置 | 维护方 |
| --- | --- | --- | --- |
| 草稿 | 编辑器里的副本。键为 `post:<id>` 或 `about`，带 `baseSha`（草稿开始时那个文件的 blob sha）、严格递增的 `updatedAt`，以及列表要显示的摘要 `summary`（文章的标题、slug、标签等，和草稿一起写入；关于页没有） | SQLite 表 `drafts` | `Drafts` |
| 已发布内容 | `content/` 下的 JSON 文件，每次改动是一次 commit | git（GitHub 或本地仓库） | `ContentStore` |
| 摘要缓存 | 按路径和 blob sha 缓存的文章、随记摘要，包括它们引用了哪些文章；删掉表只会让下一次列表变慢 | SQLite 表 `content_index` | `ContentIndex`，通过 `ContentCatalog` 读取 |
| 文章引用 | 正文里的 `postRef` 节点，只存 id；已发布的内容只能引用已发布的文章，公开的内容只能引用公开的文章 | 内容文件 | `ReferenceService` |
| 分类 | `categories.json` 是分类树；文章的分类不属于草稿：已发布的在文件里，只有草稿的在表 `post_categories` 里 | 内容文件、SQLite | `CategoryService`（读）、`OrganizeService`（写）、`PostCategories` |
| blob sha | git 对文件内容的哈希值，两种存储算出来的结果相同，用来检测冲突 | — | `blobSha` |

## 3. 运行流程

```mermaid
sequenceDiagram
  participant C as 界面（openapi-fetch）
  participant H as http（guard → 认调用者 → 访问级别 → 契约校验 → 路由）
  participant S as PostService
  participant D as Drafts（SQLite）
  participant G as ContentStore
  C->>H: PUT /api/posts/{id}/draft { post, expectedUpdatedAt }
  H->>S: saveDraft(id, post, expectedUpdatedAt)
  S->>D: save(key, post, { expectedUpdatedAt, baseSha })
  D-->>C: { updatedAt }，或 409 draft_conflict
  C->>H: POST /api/posts/{id}/publish
  H->>S: publish(id, message)
  S->>G: commit([posts/<id>.json], { path: baseSha })
  G-->>C: { commit }，或 409 content_conflict
```

### 3.1 主流程

1. `securityHeaders` 给所有响应加上安全头：`nosniff`、`X-Frame-Options: DENY`、`frame-ancestors 'none'`；走 HTTPS 时再加 HSTS。
2. `studioGuard` 检查 Host；不带 `Authorization: Bearer` 的请求（可能来自浏览器）再检查 Origin 和写请求的 `X-Studio: 1` 请求头。不通过返回 403 `forbidden`。
3. `identifyCaller` 认出调用者（见 3.1.2），续期或清掉会话 cookie。key 无效、已撤销或过期，直接返回 401。
4. 契约挂上的 `requireAccess` 检查调用者够不够这个接口要求的级别：没有调用者返回 401 `unauthorized`（浏览器随即跳到登录页），key 级别不够返回 403 `insufficient_access`。
5. 契约校验路径参数、查询参数和请求体，不通过返回 400 `validation_error`。
6. 路由调用一个服务方法，把结果按契约返回：创建返回 201，没有返回内容的操作返回 204，其他返回 200。
7. 服务抛出的 `AppError` 由 `handleError` 映射成 `{ error, message }`，状态码用错误自带的；其他错误记录日志后返回 500 `internal_error`。

### 3.1.1 登录（`STUDIO_AUTH=github`）

```mermaid
sequenceDiagram
  participant B as 浏览器
  participant S as studio
  participant G as GitHub
  B->>S: GET /api/auth/login?next=/notes
  S-->>B: 302 到 GitHub（随机 state，存在 Lax cookie 里）
  B->>G: 授权
  G-->>B: 302 到 /api/auth/callback?code&state
  B->>S: callback（带着 state cookie）
  S->>G: 用 code 换 token，再查 /user
  S-->>B: 302 到 /notes，同时发会话 cookie（HttpOnly、Strict）
```

- **允许谁登录**：只认 `STUDIO_GITHUB_USER_ID` 这个数字 ID（用户名可以改）。别的账号返回 `login_not_allowed`；`state` 对不上或者 GitHub 不认 code，返回 `login_failed`。两种情况都跳回 `/login?error=…`。
- **会话**：
  - 令牌是 32 字节的随机数，数据库里只存它的 SHA-256。
  - 30 天不用就过期；使用时最多每天续期一次（避免每个请求都写库），但从登录算起最长 90 天。
  - 可以退出当前会话，也可以让所有会话都失效。GitHub 的 token 用完就丢，不申请任何权限。
- **cookie**：
  - 存 `state` 的 cookie 必须用 `SameSite=Lax`：从 GitHub 跳回来是一次跨站导航，用 Strict 的话 cookie 带不过来。
  - 会话 cookie 用 `Strict`：所有 API 都只由 studio 自己的页面调用，不需要跨站。
  - `STUDIO_PUBLIC_URL` 是 https 时，两个 cookie 都加上 `Secure`。
- **限速**：登录和回调两个接口合计每分钟最多 30 次，超出返回 429。
- **`STUDIO_AUTH=off`**：不登录，启动日志打一条警告，界面顶部一直显示提示。生产模式必须显式写明这一项，否则拒绝启动；`dev` 脚本里默认是 off。Workers 入口只接受 `github`：Worker 总在公网上。

### 3.1.2 调用者、访问级别和 API Key（Design 06）

- **调用者**：带了 Bearer key 就是这个 key（关闭登录时也按 key 认，便于测试权限）；否则是会话里的作者；关闭登录时是匿名的作者；都不是就没有调用者。
- **访问级别**：`read` ⊂ `write` ⊂ `publish`，另有 `owner`（只有作者，key 永远到不了）和 `public`（登录流程）。

  | 级别 | 接口 |
  | --- | --- |
  | `read` | 所有读取，加上预览渲染和 `openapi.json` |
  | `write` | 新建文章、保存 / 修改 / 丢弃草稿、恢复旧版本到草稿、关于页草稿、上传图片 |
  | `publish` | 一切直接提交到 git 的：发布、撤回、删除文章，随记，关于页发布，站点设置、友链、公告、系列、分类和移动文章 |
  | `owner` | API Key 的管理，退出所有设备 |

- **声明在契约里**：每个契约用 `defineRoute(access, …)` 定义，级别以 `x-access` 写进 OpenAPI 文档，同时挂上检查；非公开的接口自动带上 401 和 403 响应。测试保证没有漏声明的契约。
- **API Key**：`sk_stdout_` 加 32 字节随机数。表 `api_keys` 只存 SHA-256 和用于区分的前缀；有效期默认 90 天，可以永不过期；最后使用时间最多一小时写一次，在这期间每个请求只有一次按哈希的查询。管理界面在 studio 的"API Key"页。

### 3.1.3 MCP（Design 06）

- `POST /api/mcp`，至少要 `read`。官方 SDK 的 Web 标准 Streamable HTTP 传输，无状态、直接返回 JSON：每个请求新建一个 `McpServer`，只注册调用者够级别的工具，所以 Bun 和 Workers 上一样跑，不需要 Durable Objects。`GET`、`DELETE` 返回 405。SDK 默认的 ajv 校验器在 Workers 上不能用，换成了 `CfWorkerJsonSchemaValidator`。
- 工具定义在 `http/mcp/tools.ts`，每个调用 `AgentService` 的一个方法。正文用 Markdown 读写，由 `@blog/document/markdown` 和文档互转：读出时列出 Markdown 表达不了的样式，改写正文会丢掉它们。
- 文章引用在 Markdown 里写成 `[[id]]`，读出和写回都是同一个引用；`get_post` 在头部列出被引用文章的标题。引用只认 id，不会变成指向 `/posts/<slug>` 的普通链接。
- `export_post` 和编辑器的"导出"（`GET /api/posts/{id}/markdown`）用的是同一个 `ExportService.post`，导出文章的最新版本（有草稿就是草稿）。导出的文件不再读回，所以和上面的规则不同：开头加 YAML frontmatter；引用写成指向站点的链接（私密分类的文章和只有草稿的文章只写标题）；Markdown 表达不了的样式按开关处理，`html` 为真时写成内联 HTML（`<u>`、`<mark>`、`<img width>`，合并单元格或单元格里有多个块的表格写成 `<table>`），为假时只保留内容；文字颜色和图片裁剪两种模式都丢弃。
- 工具的失败（`AppError`）以 `code: message` 返回给 agent；其他异常记日志，只告诉 agent"服务器出错了"。

### 3.2 关键分支

- **保存草稿**：编辑器带着上次的 `updatedAt` 保存时，草稿一定已经存在，保存就是一条带条件的 `UPDATE`，事先不读任何东西。不带 `updatedAt` 的只有第一次编辑已发布的文章：这时读取当前文件，把它的 sha 记为草稿的 `baseSha`，发布时用这个 sha 检查文件是否在别处被改过。
- **撤回发布**：删除文件后把草稿的 `baseSha` 设为 null，下次发布会重新创建文件。
- **恢复旧版本**：把旧版本放进草稿。已有草稿的保留原来的 `baseSha`，没有草稿的用当前文件的 sha。
- **随记**：没有草稿，每次修改直接是一次 commit。编辑沿用首次创建的时间和文件路径。列表按月份从新到旧读取，读满一页就停下；翻页时，游标所在月份之前（更新）的月份直接跳过，不再读取。
- **修改历史**：文章首发和随记新建时写入空的 `editHistory`。再次发布同一篇文章或编辑随记时，在写入正文的提交中追加一个时间戳，提交仍按原文件的 sha 检查冲突。恢复旧稿再发布时，修改历史从当前已发布文件读取。格式 1 引入了这个字段。草稿、REST 和 MCP 继续使用已有的字段。
- **标签**：`GET /api/tags` 统计已发布文章和草稿上的标签（有草稿的文章按草稿算，不重复计数），slug 相同的算同一个，拼写取最近编辑的那篇，用得多的排前面。编辑器的标签输入框用它提示已有标签，MCP 的 `get_site` 也用它。随记的标签不计入。
- **改名**：发布时如果线上版本的 slug 和这次不同，旧 slug 进入文件的 `aliases`（改回某个旧名时把它从里面去掉），阅读端为它们生成 301。`aliases` 不在草稿里，由发布维护：`GET /api/posts/{id}` 单独返回它，编辑器只读显示。新 slug 不能是别的文章的 slug 或旧 slug。撤回发布会删掉文件，旧链接随之失效。
- **分类**（Design 07）：
  - 所有分类管理和文章移动都走 `POST /api/categories/operations`：一批操作（新建、修改、移动、删除分类，移动文章），在服务器上按最新的分类文件和文章文件逐条执行，整批原子，最后用 `commitMany` 一次提交（只有草稿的文章只改 `post_categories`，在提交成功后写入）。分类操作本身是 `@blog/content` 的 `applyCategoryOperation`，studio 前端用同一个函数先在界面上显示结果。
  - 删除分类时，它自己还有文章（包括草稿）就拒绝；它的子分类挪到它的位置、它的上级下面。
  - 一批操作会让已发布文章公开或下线时，没带 `confirmVisibility: true` 就不执行，返回 `{ status: "confirm", impact }`：会下线的、会公开的，以及引用了会下线文章的公开文章和随记。
  - 分类不属于草稿：保存草稿不带分类，发布时用文章当前的分类，恢复旧版本保留当前分类，撤回发布把文件里的分类写进 `post_categories`。所以移动文章不碰草稿，打开着的编辑器不会冲突。
  - 列表只在有文章属于某个分类、或者按分类筛选时才读 `categories.json`，没用分类的实例不多一次请求。
  - 前端：文章列表左边是分类树，文章（可多选）和分类可以拖动（`@atlaskit/pragmatic-drag-and-drop`，`list-item` 落点），也可以用"移动到"菜单。改动先在界面上生效，再交给 `lib/organize.ts` 的队列：同一时间只有一个请求，其间的新操作合成下一次；需要确认时弹窗，取消或失败就丢掉还没发出的操作并重新读取。队列空了以后刷新分类和文章列表（不刷新正在编辑的文章）。
- **多文件提交**：`ContentStore.commitMany` 把几个文件的改动合成一次提交，每个改动带它的 `expectedSha`，任何一个不对就整批拒绝（`ContentConflictError` 列出这些文件）。`GitHubStore` 走 Git Data API：读分支引用、读该提交的树并核对、建树、建提交、移动分支（不强推），共 5 次请求；分支在这期间被推进就从头重试，最多 2 次。`LocalStore` 核对、写入后一次 `git commit`。
- **系列**：`content/series.json` 和友链一样整个编辑、一次提交（`SeriesService`，`GET`/`PUT /api/series`）。删掉一个系列时，如果还有已发布的文章属于它，就拒绝并列出这些文章。发布文章时检查它的系列存在。
- **站点设置不存在**（新的空实例）：`GET /api/site` 返回默认值和 `sha: null`，第一次保存时创建 `site.json`。
- **内容格式**（Design 05 §3.5）：`compose.ts` 把内容存储包在 `FormatGuardedStore` 里，每次写入前先读 `content/format.json`（不存在算 0）。比代码的 `CONTENT_FORMAT` 新：拒绝写入，返回 409 `content_format_too_new`，因为旧代码保存时会丢掉它不认识的字段；比代码旧：先单独提交一次，把格式记成当前值。读取不受影响。
- **预览里的文章链接**指向线上站点，地址来自 `SITE_URL`（部署 action 设置）。
- **文章引用**（Design 03）：
  - 编辑器输入 `[[` 时调用 `GET /api/post-refs/search`，只能搜到已发布的文章；节点视图通过 `GET /api/post-refs?ids=` 批量取得标题。
  - 发布文章、发布关于页、创建或修改随记之前，都要经过 `ReferenceService.assertPublished`：引用未发布的文章会返回 400 `unpublished_reference`（文章引用自己是允许的）。
  - 撤回或删除文章时不拦着，界面会先调用 `GET /api/posts/{id}/backlinks`，在确认框里列出是哪些文章和随记引用了它。

## 4. 关键约束

1. **一个规则只写在一个地方。** 校验和冲突检测写在服务或 `Drafts` 里，路由和 MCP 工具里不放业务规则；访问级别只写在契约（和工具定义）里。
2. **契约是前后端唯一的类型来源。** 改了契约要运行 `bun run generate:api`，`openapi.json` 和 `schema.gen.ts` 要一起提交。
3. **schema 的名字用 `.meta({ id })` 声明**，不用 `.openapi()`，原因见 Design 02 §5。
   - 文档（`Doc`）在运行时只用 `isDoc` 校验：它检查节点结构、深度和大小，比逐个节点走一遍 zod 快得多（2000 块的文章约 2ms 对 9ms）。`Doc` 的结构写在 `.meta()` 里，`DocNode` 在生成文档时单独注册，生成的 OpenAPI 和前端类型不变。
4. **依赖通过构造函数注入。** 时钟（`Clock`）、`fetch`、`Logger` 都可以替换，测试不依赖真实的时间和网络。
5. **发布前用 `@blog/content` 的 schema 校验。** 草稿可以不完整，发布出去的文件必须能通过阅读端构建时的校验。
6. **数据层同时兼容 SQLite 和 D1。** `Db` 是 drizzle 的异步 SQLite 类型：现在在 Bun 上，是用 `sqlite-proxy` 把 `bun:sqlite` 包成异步；以后上 Workers 就换成 D1，服务层不用改。为此有三条写法约束：
   - 每条语句最多绑定 100 个参数（`MAX_BOUND_PARAMS`），Bun 这一侧的驱动也会拒绝超出的语句，所以长的 `IN (…)` 要分批。
   - 不用交互式事务。
   - 写入时在同一条语句里检查前提条件（`UPDATE … WHERE … RETURNING`、`INSERT … ON CONFLICT DO NOTHING RETURNING`），不用"先读再写"。
7. **只读需要的东西。**
   - 判断草稿是否存在用 `Drafts.exists`，只要键用 `Drafts.keys`，都不读草稿内容。
   - 列表、标签、分类计数只读草稿的摘要（`Drafts.summaries`）。摘要在每次写入草稿时一起存下，所以列表完全不读文档，草稿再多再长也一样快。
   - 按前缀查键用范围条件（`db.ts` 的 `startsWith`），能用上主键索引；SQLite 的 `LIKE` 不区分大小写，会扫全表。
   - 互相独立的读取用 `Promise.all` 并行；多个文件要读时用 `mapLimited` 限制并发（GitHub 允许一定的并行）。
   - `categories.json` 只在确实需要时读：有文章在分类里、按分类筛选、判断私密，或者要检查引用。每少读一次，就少一个 GitHub 请求。

## 5. 并发、失败与恢复

- **并发控制**：
  - 草稿用 `updatedAt` 做乐观锁：编辑器保存时带上它最后看到的值，不一致返回 `draft_conflict`。比对和写入在同一条语句里完成（`WHERE updated_at = ?`），所以两个同时到达的保存请求，只会有一个成功。
  - 文件用 blob sha 做乐观锁，不一致返回 `content_conflict`，并且什么都不写。每次提交只改一个文件。
  - `GitHubStore` 通过 Contents API 写入，由 GitHub 检查 sha：冲突直接报错，不重试。分支因为别的提交（比如推送代码）往前走了，不算冲突。
- **失败处理**：
  - 内容文件不符合 schema 时返回 400 `invalid_content`，并指出是哪个文件。
  - 列表里解析失败的文件会被跳过并记录 warn 日志，留给阅读端构建去报错。
  - 读取部署状态失败只记录日志，徽标不显示。
- **重启恢复**：服务本身没有需要恢复的状态。草稿在 SQLite 里，已发布的内容在 git 里，摘要缓存可以随时重建。

## 6. 已知限制与历史资料

- **GitHub 的请求量**（Design 04）：
  - 每次读取只发 1 次请求，并且都带上 ETag 做条件请求。内容没变时 GitHub 返回 304（不计入速率限制），直接用缓存的结果；缓存最多保留 500 条，超出时淘汰最久没用的。
  - 同一个 URL 正在请求时，后来的读取共用这次请求（比如一次 API 调用里，列文章和检查引用都要读文件树），仍然是在它们发起之后才去问 GitHub，所以读到的不会过期。
  - 摘要缓存列整个目录时，一次范围查询同时拿到缓存的摘要和要清理的过期行；缓存里没有的文件批量写入。
  - 一次预览 1 次请求（列文章），首次发布文章最多 4 次（其中 1 次是检查 `content/format.json`），再次发布会读取当前文件的修改历史。冷启动时，还没进入摘要缓存的文件，每个要多读 1 次。
  - 这些数字由 `github-requests.test.ts` 用假的 GitHub 守着，请求变多测试就会失败。
- **已知限制**：列目录用的是整个仓库的递归文件树，树过大（GitHub 会截断）时会直接报错。
- **相关设计**：[Design 01 §11 和 §15.4](../designs/01-astro-blog/README.md)、[Design 02](../designs/02-studio-server-layering/README.md)、[Design 04](../designs/04-lighter-github-store/README.md)、[Design 06](../designs/06-api-keys-and-mcp/README.md)
- **相关决策**：[ADR-0001](../designs/adrs/ADR-0001-studio-api-contracts.md)
