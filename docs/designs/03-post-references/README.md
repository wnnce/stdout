# Design 03：文章引用

| 字段 | 值 |
| --- | --- |
| **Status** | `Implemented` |
| **Target Module** | `packages/document/`, `packages/content/`, `apps/studio/`, `apps/site/` |
| **Base Commit** | `8b939a924a46999548168279f306ee2638f9a743` |
| **Created** | `2026-12-06` |
| **Updated** | `2026-12-06` |
| **Related ADRs** | 无 |

## 1. 背景与思路

写文章时经常要提到自己以前写过的文章。现在只能手动粘贴一个链接，而链接里带着 slug：被引用的文章一改标题或 slug，引用处要么文字过时，要么链接直接失效。

思路：在文档里加一个行内节点 `postRef`，**只存被引用文章的 id**。标题和链接到渲染时才查。文章文件名本来就是 id，永远不变，所以引用也不会失效。编辑器里输入 `[[` 就能搜索并插入引用；阅读端显示被引用文章的当前标题，点击跳转；文章页底部列出"引用了本文的文章"。

已和作者确认的取舍：

| 问题 | 决定 |
| --- | --- |
| 显示形式 | 只做行内链接，不做块级卡片 |
| 链接文字 | 只显示被引用文章的当前标题，不能自定义（需要自定义文字时用普通链接） |
| 插入方式 | 输入 `[[` 触发 |
| 反向链接 | 在文章页显示"引用了本文的文章" |

## 2. 目标与非目标

- **目标**：
  - 文章、随记、关于页都能引用已发布的文章。
  - 被引用文章改标题或 slug 后，引用处自动更新。
  - 被引用文章删除或撤回后，阅读端构建不失败，引用处显示为"文章不可用"。
  - studio 里不能发布指向未发布文章的引用；撤回或删除一篇被引用的文章前，会提示有哪些文章引用了它。
  - 文章页显示反向链接。
- **非目标**：
  - 块级卡片、自定义链接文字。
  - 引用随记或关于页（它们没有独立的页面）。
  - 引用到文章里的某个标题（锚点）。
  - 在 studio 里批量改写引用。

## 3. 设计方案

### 3.1 文档模型（`packages/document`）

新增一个行内原子节点（atom，编辑器里作为一个整体选中和删除），属性里只有 id：

```json
{ "type": "postRef", "attrs": { "id": "hw2026demo1" } }
```

- `isDoc` 不需要改，它不限制节点类型。
- 新增 `postRefs(doc): string[]`，按出现顺序返回去重后的 id。studio 的校验、摘要缓存和阅读端的反向链接都用它。

### 3.2 渲染（`packages/document/render.ts`）

`RenderOptions` 增加两项：

```ts
/** 被引用文章的标题和地址；null 表示这篇文章不可用（不存在或未发布）。 */
resolvePost?: (id: string) => { title: string; href: string } | null;
labels: { ...; unavailablePost: string };
```

| 情况 | 输出 |
| --- | --- |
| 能解析 | `<a class="post-ref" href="…" data-post-ref="<id>">标题</a>` |
| 不能解析，或没有传 `resolvePost` | `<span class="post-ref post-ref-missing" data-post-ref="<id>">文章不可用</span>` |

- 标题和地址都要转义；地址照常经过 `safeHref` 检查。
- 样式写在 `packages/styles/content.css`，只用 `--tk-*` token：和普通链接一样用强调色，前面加一个小小的 `↗` 或 `[[ ]]` 记号，跟外部链接区分开。不可用的引用用灰色显示，不带链接。
- 纯文本（`plainText`）：引用能解析时输出标题，否则什么也不输出。这样摘要读起来是通顺的；字数统计里顺带也算进了标题，影响可以忽略。为此 `plainText` 增加一个可选参数，用来解析标题。

### 3.3 阅读端（`apps/site`）

- **解析**：`lib/render.ts` 根据 `getContent().posts` 构造 `resolvePost`，地址按页面语言生成（`localePath(locale, "/posts/<slug>")`）。RSS 使用绝对地址（`absolute(site, …)`）。
- **渲染缓存**：现在的缓存 key 是"文章 id、更新时间、语言"。被引用文章改了标题，引用方自己的 `updatedAt` 并没有变，所以 key 里要再加上内容版本（开发服务器的 `__blogContentVersion`）。生产构建每次都是全新进程，不受影响。
- **不可用的引用**：构建时输出一条警告，指出是哪篇文章引用了哪个 id，但构建不失败。否则在 studio 里删一篇文章就会让整个站点构建失败。
- **反向链接**：新增 `lib/refs.ts`，在构建时扫描所有文章，算出"谁引用了谁"。
  - 文章页底部、评论区之前加一个区块"引用了本文的文章"，列出标题和日期，从新到旧排列；没有反向链接时不显示这个区块。
  - **加密文章不参与反向链接**：它们的正文是保密的，"一篇加密文章引用了某篇文章"本身就会泄露内容。
  - 文章引用自己时不算。
  - 随记里的引用不计入反向链接：随记在阅读端是按月份平铺的，没有单独的页面可以链接。随记里的引用本身照常显示成链接。
- **文案**：在 `i18n` 的 `zh.ts` 和 `en.ts` 里新增"引用了本文的文章"和"文章不可用"两个键。
- **加密文章里的引用**：在加密之前就已经渲染成链接，跟着正文一起被加密，不需要特别处理。
- **被引用的是加密文章**：它的标题本来就在文章列表里公开，引用处照常显示标题，点进去是解锁页。

### 3.4 studio 编辑器

- **`PostRef` 节点**（`editor/nodes/post-ref.tsx`）：行内原子节点，用 React 节点视图显示为一个小标签，内容是被引用文章的当前标题。
  - 标题通过 `GET /api/post-refs?ids=` 获取。同一个编辑器里的所有引用合并成一次请求，按 id 缓存。
  - 被引用的文章不可用时，标签显示为"文章不可用"，并用警告色标出。
- **`[[` 触发**：用 `@tiptap/suggestion` 的 `char: "[["`（这个库支持多字符的触发符），复用斜杠菜单的弹层写法。
  - 弹层调用 `GET /api/post-refs/search?q=`，**只列出已发布的文章**（标题取已发布文件里的，不取草稿里的），显示标题、日期和链接名。
  - 回车或点击选中后插入 `postRef`。在代码块里不触发。
- 输出给服务端的文档仍然要先经过 `toPlainDoc`。

### 3.5 studio 服务端

| 层 | 改动 |
| --- | --- |
| `services/posts.ts` | 新增 `searchRefs(q)`：只在已发布文章里搜索，最多 20 条。新增 `resolveRefs(ids)`：返回每个 id 的标题、slug 和是否已发布。新增 `backlinks(id)`：哪些已发布文章和随记引用了它。`publish` 检查草稿里的引用 |
| 共用的校验 | `PostService.assertPublishedRefs(doc, selfId?)`：引用的文章都必须已发布，否则抛 `ValidationError`，code 为 `unpublished_reference`，错误信息列出这些文章的标题或 id。`NoteService`（创建和修改）和 `AboutService.publish` 通过 `Pick<PostService, "assertPublishedRefs">` 依赖它 |
| `platform/content/content-index.ts` | 不用改。文章和随记的摘要里新增 `refs: string[]`，由 `postRefs(doc)` 算出，反向链接就不用把所有文件重新读一遍 |
| 契约 `http/contracts/post-refs.ts` | `GET /post-refs/search?q=` 返回 `{ items }`；`GET /post-refs?ids=a,b` 返回 `{ items }`；`GET /posts/{id}/backlinks` 返回 `{ items }`。新增错误码 `unpublished_reference`。改完重新生成 `openapi.json` 和 `schema.gen.ts` |
| 预览 | `PreviewService` 用已发布文章构造 `resolvePost`，地址指向线上站点（`site.url` 加路径） |

撤回和删除不做拦截：界面在确认之前先调用 `backlinks`，如果有引用，就在确认框里写明"《A》《B》引用了这篇文章，撤回后那里会显示为'文章不可用'"。

```mermaid
sequenceDiagram
  participant E as 编辑器
  participant A as studio API
  participant P as PostService
  E->>A: GET /post-refs/search?q=渲染
  A->>P: searchRefs("渲染")
  P-->>E: 已发布文章的标题和日期
  E->>E: 插入 postRef(id)
  E->>A: POST /posts/{id}/publish
  A->>P: publish → assertPublishedRefs(doc)
  P-->>E: 成功，或 400 unpublished_reference
```

### 3.6 API 变更

- **新增**：
  - `GET /api/post-refs/search?q=&limit=`
  - `GET /api/post-refs?ids=`（逗号分隔，最多 100 个）
  - `GET /api/posts/{id}/backlinks`
- **变更**：
  - 发布文章、创建和修改随记、发布关于页时，可能返回 400 `unpublished_reference`。
  - 预览接口的输出里会包含引用链接。
- 不涉及兼容性问题：已有内容里没有 `postRef`，旧文档的行为不变。

### 3.7 数据库变更

表结构不变。`content_index` 里缓存的摘要多了 `refs` 字段，但旧缓存是按 blob sha 存的，文件没变就不会重建，会一直缺这个字段。所以加一个只做 `DELETE FROM content_index` 的迁移（`drizzle-kit generate --custom`）。这张表本来就只是缓存，清空只会让下一次列表慢一点。

## 4. 测试覆盖点

- **渲染器**：能解析的引用输出链接（标题和地址都被转义）；不能解析的、没有传 `resolvePost` 的输出"文章不可用"；`postRefs` 去重并保持顺序；`plainText` 能带出标题。
- **阅读端**：
  - 中文页和英文页的引用链接带上正确的语言前缀。
  - 反向链接：排除加密文章、排除自引用、不统计随记、按时间排序。
  - 开发时改了被引用文章的标题，引用处会更新（缓存 key 带上了内容版本）。
  - 构建产物检查：每个 `a.post-ref` 都指向一个存在的页面，加密文章的页面里没有任何反向链接区块泄露内容。
- **studio 服务**：
  - 发布时引用未发布的文章、草稿或不存在的 id，会被拒绝（`unpublished_reference`）。
  - 随记、关于页同样会被拒绝。
  - `searchRefs` 只返回已发布的文章，标题取已发布版本。
  - `resolveRefs` 能区分已发布和不可用。
  - `backlinks` 包括文章和随记。
  - 摘要缓存里带有 `refs`。
- **HTTP 和契约**：三个新接口的状态码和返回结构；`openapi.json` 和 `schema.gen.ts` 是最新的。
- **e2e**（obscura）：
  - 在编辑器里通过 Tiptap API 插入 `[[`，在弹层里选一篇文章，发布。
  - 构建后的页面里出现指向那篇文章的链接，被引用的文章页里出现反向链接。
  - 撤回被引用的文章时，确认框里列出引用方。

## 5. 实现说明

- **与原提案的差异**：
  - **服务端多拆出两层，没有把方法都放进 `PostService`。** 文章、随记、关于页的服务都要做引用校验，反向链接又要同时读文章和随记的摘要。全放进 `PostService` 的话，文章服务和随记服务会互相依赖，形成循环。所以拆成两层：
    - `services/catalog.ts`：`ContentCatalog`，提供已发布的文章和随记的摘要，摘要里带 `refs`。原来各服务里的摘要代码都搬到了这里。
    - `services/references.ts`：`ReferenceService`，负责搜索、解析、反向链接和 `assertPublished`，建立在 `ContentCatalog` 之上。

    `PostService`、`NoteService`、`AboutService` 通过 `Pick<ReferenceService, "assertPublished">` 依赖它；`PreviewService` 直接用 `ContentCatalog` 来解析引用。
  - **`ResolvedReference` 不返回 `published` 字段**：`title` 和 `slug` 为 null 就表示这篇文章不可用。
  - **`unpublished_reference` 的错误信息只列出 id，不列标题**：未发布的文章只存在于草稿表，引用校验那一层读不到它的标题。
  - **地址不安全的引用一律按不可用处理**：`resolvePost` 返回的地址如果过不了 `safeHref`，HTML 和纯文本都按"不可用"处理，两边保持一致。
  - **编辑器的建议弹层抽成了公共代码**（`editor/suggestion/`）：`SuggestionList` 负责列表和键盘操作，`renderPopup` 负责挂载流程。斜杠菜单和 `[[` 菜单共用这两部分，没有复制一份。
  - **编辑器里的标题缓存**（`lib/references.ts`）：同一时刻发出的查询合并成一次请求；从搜索结果里选中的文章直接写进缓存；发布之后清空缓存，因为标题可能已经变了。
  - **粘贴阅读端的 HTML 会保留引用**：`parseHTML` 会识别 `[data-post-ref]`。
  - **示例内容加了引用**：hello-world 引用 why-static；加密的 private-notes 引用 hello-world。这样就能用构建产物检查确认：引用链接都能打开，加密文章不会出现在任何反向链接里。
  - **后来删掉了 `toPlainDoc`**（3.4 的最后一条已不再成立）：它是给 React Server Action 准备的，用 JSON 往返一遍把 ProseMirror 的无原型 `attrs` 换成普通对象。studio 改成 SPA 加 Hono 之后已经没有 Server Action，请求体本来就会被序列化。它每次按键都要把整篇文档转一遍，所以编辑器现在直接输出 `getJSON()`。
- **同步更新的文档**：[architecture/site.md](../../architecture/site.md)、[architecture/studio-server.md](../../architecture/studio-server.md)、`AGENTS.md`。
