# Design 01：静态博客（Astro + 自写编辑器）

| 字段 | 值 |
| --- | --- |
| **状态** | `Implemented`（P0–P3 已实现，待作者验收） |
| **范围** | `astro-blog/` 整个仓库 |
| **最后更新** | `2026-12-11` |

> 本文替代 `next-fiber-blog/blog/` 里的 Next.js 方案（那份设计见其 `docs/designs/01-blog-v1`）。评审通过后按 §13 的分期实现；实现中与本文不一致的地方，在文末“实现备注”里记录。

## 1. 背景

旧博客是三个项目（Go 后端、Vue 后台、Next 前台），维护成本高。第一次重写做成了单个 Next.js 应用（SQLite + 在线后台），写作闭环（M1）已经完成，但读者端仍然依赖一台一直在线的服务器。

这次改成**静态站点 + 只给自己用的编辑器**：

- 读者看到的是构建出来的静态 HTML，部署到 CDN，不需要运维服务器。
- 内容是 git 仓库里的文件，发布一次就是一次提交，由 CI 构建并部署。
- 编辑器只在 Tailscale 内网可以访问，不面向公网，不需要做登录。

M1 里最费功夫的部分，包括 Tiptap 编辑器、各种块和渲染器，几乎可以原样搬过来（见 §11）。

## 2. 目标与非目标

### 2.1 目标

| # | 需求 | 这个方案的做法 | 和 Next 方案相比 |
| --- | --- | --- | --- |
| 1 | 终端风格 UI，SEO，静态渲染 | Astro 构建出纯静态 HTML；视觉和主题系统参考 multiterm-astro（§10.3） | 更好 |
| 2 | 阅读优先布局 | 单栏正文，没有侧边栏，宽屏时目录悬浮显示 | 相同 |
| 3 | 飞书风格的在线编辑 | 继续用自己写的 Tiptap 编辑器（studio） | 相同 |
| 4 | 草稿与版本 | 草稿存在 studio 本地的 SQLite；发布后的版本就是 git 历史 | 版本历史不用自己做了 |
| 5 | 站点信息可自定义 | 存成 `content/site.json` 等文件，在 studio 里编辑 | 改完要等一次构建 |
| 6 | 文章加密 | **改为浏览器端解密**，构建时用 AES-GCM 加密（§8） | 降级：没有服务端限制尝试次数，必须用强密码 |
| 7 | 中文分词检索 | 构建时用 Pagefind 生成索引 | 相同，不需要服务端 |
| 8 | 评论 | **改为 Giscus**（GitHub Discussions） | 降级：不再支持匿名评论 |
| 9 | 友链、公告 | 都是 JSON 文件 | 相同 |
| 10 | 随记 + 热力图 / 时间线 / 日历 | 每条随记一个文件，统计数据在构建时生成 | 发出后要等 1～2 分钟才上线 |
| 11 | 界面双语 | Astro i18n，中文在 `/`，英文在 `/en/` | 相同 |

### 2.2 非目标

- 匿名评论，以及在服务端校验加密文章的密码。如果以后需要，再加一个 Worker 来做。
- studio 部署到公网，或者支持多人使用。
- 文章内容的翻译。
- 旧数据迁移。

## 3. 总体架构

```
┌──────────── Tailscale 内网 ────────────┐
│ studio（Bun 进程）                      │
│  ├─ SPA：Tiptap 编辑器、各类管理页面      │
│  ├─ API：草稿（SQLite）                 │──预签名 PUT──▶ S3 / R2（图片，content hash 命名）
│  └─ 发布：GitHub Git Data API           │                    │
└───────────────┬────────────────────────┘                    │
                │ 一次发布 = main 上的一个 commit（只改 content/）  │
                ▼                                              │
      GitHub 私有仓库 astro-blog                                 │
                │ push 触发                                     │
                ▼                                              │
      GitHub Actions：检查 → astro build → 加密 → pagefind → 部署 │
                ▼                                              ▼
      静态托管（待定，v1 先本地构建预览）   ◀──读者──   S3 公开地址
                                │
                        Giscus（公开的 blog-comments 仓库）
```

## 4. 技术选型

撰写时（2026-12-06）npm 上的最新版本写在括号里，实现时以锁定的版本为准。

| 方面 | 选择 | 理由 |
| --- | --- | --- |
| 包管理 / 运行时 | Bun workspaces | 和 `blog/` 一致；studio 直接跑在 Bun 上 |
| 阅读端 | Astro（7.4） | 默认零 JS，内容集合用 zod 校验，内置 i18n 路由，生态有 sitemap / rss |
| 阅读端交互 | `.astro` 组件 + 原生 TS 小脚本，**不用 React** | 页面几乎不带 JS |
| 编辑器 | Tiptap 3 + React 19（只在 studio 里用） | 从 M1 搬过来 |
| studio 框架 | Vite（8.x）SPA + Hono（4.x）API，同一个 Bun 进程 | 只有自己用的内部工具，不需要 SSR；比 Next 轻得多 |
| 草稿存储 | `bun:sqlite` + Drizzle | 草稿和自动保存不进 git |
| 代码高亮 | Shiki 多主题输出（每个可选主题一组 CSS 变量），和站点主题联动 | 构建时完成，不带 JS；见 §10.3 |
| 公式 | KaTeX `renderToString` | 构建时完成 |
| Mermaid | **beautiful-mermaid**（1.1，MIT，不依赖 DOM）在构建时出 SVG；它不支持的图表类型，用编辑器预先渲染好的 SVG 兜底 | 见 §7.2 |
| 搜索 | Pagefind（1.6） | 构建后生成静态索引；中文分词效果要在 P1 验证（§13） |
| 评论 | Giscus | §9 |
| OG 图 | satori + @resvg/resvg-js，构建时生成 | 参考 multiterm 的 `social-cards` |
| 图片存储 | 标准 S3 协议（endpoint、region、bucket、密钥、公开访问地址都可配置，AWS S3、MinIO、R2 等都能用），用 `aws4fetch` 生成预签名地址 | 依赖小，基于 Web Crypto，不绑定某个厂商 |
| 发布 | GitHub Git Data API + 只授权这一个仓库 contents 写权限的 fine-grained PAT | 不需要本地 git，studio 没有状态 |
| 样式 | Tailwind v4，只用 token。阅读端的 token 值由所选的终端主题生成；studio 沿用 `blog/` 的极简 token | §10.3 |
| 字体 | 阅读端：英文和代码用 JetBrains Mono（只含拉丁字符的子集），中文用系统无衬线字体；studio：沿用 Geist | §10.3 |
| 检查 | Biome（lint）+ Prettier（含 `prettier-plugin-astro`）+ `tsc` / `astro check` + `bun test` | 沿用 `blog/` 的规范 |

## 5. 仓库结构

```
astro-blog/
├─ package.json                 # workspaces；scripts: dev / build / check
├─ apps/
│  ├─ site/                     # Astro 阅读端
│  │  ├─ astro.config.ts
│  │  └─ src/
│  │     ├─ content.config.ts   # 用 glob 读取 ../../content，zod schema 从 packages/content 导入
│  │     ├─ pages/              # [...locale] 路由、rss、sitemap、og、giscus 主题 CSS
│  │     ├─ layouts/  components/  scripts/   # scripts 是原生 TS 交互：搜索、解密、目录、缩放等
│  │     └─ i18n/
│  └─ studio/                   # 编辑器
│     ├─ src/client/            # Vite + React SPA
│     ├─ src/server/            # Hono：drafts / publish / media / history API
│     └─ drizzle/
├─ packages/
│  ├─ document/                 # 从 blog/src/document 搬来：类型、校验、渲染器、Tiptap 扩展、编辑器组件
│  ├─ content/                  # 内容文件的 zod schema、路径规则、统计（热力图等），site 和 studio 都用
│  ├─ crypto/                   # 加密文章：构建时加密 + 浏览器解密，同一份代码
│  └─ styles/                   # token 名称约定、content.css（正文块样式，只引用 token）；两套 token 值分别放在 site 和 studio 里
├─ content/                     # 只有 studio 会写这里（§6）
├─ docs/
└─ .github/workflows/
```

依赖方向：`styles <- document <- content <- site / studio`，`crypto` 只依赖 Web Crypto。规则由 architecture 测试检查，和 `blog/` 一样。

## 6. 内容模型

所有文件都是 JSON，用 `packages/content` 里的 zod schema 校验。构建时校验不通过，CI 就失败，坏内容不会上线。

```
content/
├─ site.json                    # 站点名、简介、作者、时区、导航、社交链接、页脚、SEO 默认值
├─ links.json                   # 友链 [{ name, url, avatar?, description? }]
├─ notices.json                 # 公告 [{ id, text, href?, startsAt?, endsAt? }]
├─ pages/about.json             # { doc }
├─ posts/<id>.json              # 一篇文章一个文件
└─ notes/<yyyy>/<mm>/<id>.json  # 一条随记一个文件
```

文章文件：

```jsonc
{
  "id": "k3x9…",              // 稳定 id，文件名也用它；改 slug 不会挪动文件
  "slug": "hello-world",
  "title": "…",
  "summary": "…",             // 可选；不填就从正文截取
  "tags": ["astro"],
  "publishedAt": "2026-12-06T10:00:00+08:00",
  "updatedAt": "…",
  "pinned": false,
  "cover": null,              // 可选，S3 上的图片地址
  "comments": true,
  "encryption": null,         // 或 { "group": "friends", "hint": "…" }，见 §8
  "doc": { "type": "doc", "content": [ … ] }   // Tiptap JSON
}
```

- **为什么用 JSON，不用 Markdown**：飞书式的块（高亮块、文字颜色、合并单元格、Mermaid 的兜底 SVG）在 Markdown 里会丢信息，而编辑器和渲染器都是自己写的，没有必要转换格式。缺点是没法手改，diff 也不好读，这个可以接受。
- 随记的结构是 `{ id, createdAt, tags, doc }`，正文用同一套块，只是编辑器里默认开放的块少一些。
- 公告的时间窗口：构建时先过滤掉已经过期的，浏览器里再按当前时间判断一次，所以不需要定时重新构建。

## 7. 渲染管线（`packages/document`）

`renderDocument(doc) → { html, toc, text, wordCount, readingMinutes }`，M1 的接口保持不变。Astro 构建时调用它，把结果用 `<Fragment set:html>` 插进页面；studio 的预览也用同一个函数，所以预览和线上效果一致。改了渲染器，下次构建所有文章都会重新渲染。

### 7.1 沿用 M1

Shiki 亮暗双主题（CSS 变量）、KaTeX、标题 id 和目录、空标题不进目录、`safeHref`、`safeImageSrc`、`sanitizeSvg`、表格外面包一层滚动容器、带说明的图片、任务列表、高亮块和文字颜色。

### 7.2 借鉴 agent-orchestrator 的 Markdown 渲染

`agent-orchestrator/web/src/ui/` 里的 `Markdown`、`CodeBlock`、`Mermaid`、`ZoomableCanvas` 有几处优化，阅读端直接采用。它们是 React 客户端组件，这里改成“构建时输出 HTML + 一个原生脚本做增强”：

| 优化 | 在静态站里怎么做 |
| --- | --- |
| 代码块头部显示语言名和复制按钮 | 渲染器输出 `<figure class="code">` 加头部；`copy.ts` 给按钮绑定 `navigator.clipboard` |
| Mermaid 用 beautiful-mermaid 渲染，颜色由 CSS 变量决定 | 构建时调用 `renderMermaidSVG(code, { bg: "var(--color-canvas)", fg: …, transparent: true })`，**只生成一份 SVG**，亮暗切换靠 token，不用再存两份 SVG，阅读端也不加载 mermaid.js |
| 不支持的图表或者语法错误时回退 | beautiful-mermaid 只支持 flowchart、state、sequence、class、ER、xychart 六种；其他类型（gantt、pie、mindmap 等）用编辑器保存的官方 mermaid SVG（M1 现有的做法）；两者都没有时显示源码和错误提示 |
| 图表可以切换查看源码 | 渲染成 `<details>` 放源码，不需要 JS |
| 图表和图片可以全屏缩放（ZoomableCanvas：正文内原生滚动，全屏时固定几档缩放） | 正文里限制最大高度并允许滚动；`zoom.ts` 用原生 `<dialog>` 做全屏，缩放档位 50%～300%，平移交给浏览器原生滚动 |
| 外链新开标签页并加 `noopener` | 渲染器给站外链接加 `target="_blank" rel="noopener noreferrer"` |
| 表格、引用、列表的样式都只用 token | `content.css` 已经是这样，继续保持 |

agent-orchestrator 用 Streamdown 是为了处理流式输入的 Markdown，博客用不到。它的客户端高亮库 speed-highlight 也换成构建时的 Shiki。

## 8. 加密文章（`packages/crypto`）

### 8.1 格式

构建时先把文章渲染成最终 HTML，连同目录一起加密：

1. 为每篇文章随机生成一个 256 位内容密钥（CEK），用 AES-256-GCM 加密 `{ html, toc }`。
2. 用密码派生出包装密钥（KEK）：PBKDF2-SHA256，60 万次迭代，每篇文章用随机 salt。用 KEK 加密 CEK，每个能解开这篇文章的密码各占一个 slot。
3. 页面里内嵌 `{ v, kdf, iter, salt, slots: [{ iv, wrapped }], iv, ciphertext }`。

浏览器里：读者输入密码 → 派生出 KEK → 依次尝试解开 slot → 解密正文 → 插入页面，然后重新绑定复制、缩放、目录这些脚本。GCM 解密失败就说明密码错误。v1 不用 Argon2，因为它需要 wasm；PBKDF2 是 Web Crypto 原生支持的。

### 8.2 密码不进 git

- 文章里只写组名：`"encryption": { "group": "friends" }`。
- 组名和密码的对应关系放在 GitHub Actions 的 secret `ENCRYPTION_GROUPS` 里（JSON），构建时读取。所以改密码只需要更新 secret 再重新构建，git 历史里永远不会出现密码。
- 解锁后，把这个组派生出的密钥存进 `localStorage`，同组的其他文章就能自动解锁。存的不是密码本身，退出时可以清除。

### 8.3 防泄露清单

| 泄露途径 | 处理 |
| --- | --- |
| 公开仓库里的原文 | 内容仓库是私有的 |
| 摘要、`<meta description>`、OG 图 | 只用标题和组的提示语；OG 图只出标题 |
| RSS | 只写标题和链接 |
| Pagefind | 加密页面加上 `data-pagefind-ignore` |
| sitemap | 保留 URL，页面加 `noindex` |
| 字数、阅读时间、目录 | 都放进密文里 |
| 图片 | 文件本身不加密；图片地址用随机 key、存储桶关闭列表功能，地址只出现在密文里。v1 接受这种“知道地址才能访问”的程度 |
| 评论 | 加密文章默认关闭评论（Giscus 的讨论是公开的） |

安全性要明确：密文是公开的，攻击者可以离线暴力破解，所以安全性取决于密码强度。studio 设置组密码时，会检查长度至少 12 位或者至少 4 个单词。

## 9. 评论（Giscus）

- 新建一个公开仓库 `blog-comments`，开启 Discussions，安装 giscus App。
- 用 `data-mapping="specific"` 加 `data-term=<文章 id>`，所以改 slug 或标题后评论还在；开启 `data-strict`。
- 主题：构建时为每个可选主题生成 `/giscus/<theme>.css`（参考 multiterm 的 `pages/giscus/[theme].css.ts`）；切换主题时用 `postMessage` 通知 iframe。
- 页面语言是 zh 时传 `zh-CN`，是 en 时传 `en`。滚动到评论区附近才加载。
- 审核直接在 GitHub 上做：删除、隐藏、锁定、拉黑。

## 10. 阅读端（`apps/site`）

### 10.1 从 multiterm-astro 借鉴的内容

multiterm-astro（MIT，`stelcodes/multiterm-astro`）的结构和我们的需求很接近。借鉴写法，代码不整段复制：

| 借鉴 | 说明 |
| --- | --- |
| 主题系统（`site.config.ts` 的 `themes`、`utils.ts` 的 `resolveThemeColorStyles`、`SelectTheme`、`LightDarkAutoButton`） | 从 Shiki 主题里取颜色，生成整站的 token 值，见 §10.3 |
| 终端风格的排版 | 标题前加 `#` 标记、强调色的左边框、细分隔线、等宽的元信息 |
| `Layout.astro` 的 head | title、description、canonical、OG、Twitter Card、RSS alternate、sitemap；再加上 hreflang 和文章的 JSON-LD |
| `prefetch` + `@view-transition { navigation: auto }` | 站内跳转更顺滑 |
| `Search.astro` | `Ctrl/⌘+K` 打开 `<dialog>`，用 Pagefind 搜索；开发环境显示提示；样式映射到 token |
| `GiscusLoader.astro`、`giscus/[theme].css.ts` | §9 |
| `social-cards/[slug].png.ts` | satori 生成 OG 图，字体改成支持中文的字体（需要子集化，见 §13 风险） |
| `TableOfContents`、`PostInfo`、上一篇 / 下一篇、`ScrollUpButton` | 文章页的各个部件 |
| `GitHubActivityCalendar` 的网格布局 | 用来画我们自己的热力图（数据来自文章和随记，不调 GitHub API） |
| `rss.xml.ts`、`robots.txt.ts`、`@astrojs/sitemap` | 照着用 |

不借鉴：全站等宽字体（只让英文和代码等宽）、59 套主题全部打包（只放精选的几套）、series、角色对话、gemoji、MDX 和 remark 插件链（正文不是 Markdown）。

### 10.2 页面

| 路由（英文加 `/en` 前缀） | 内容 |
| --- | --- |
| `/` | 置顶文章、按年份列出的文章、热力图 |
| `/posts/<slug>` | 正文、悬浮目录、标签、上一篇 / 下一篇、评论；加密文章显示解锁表单 |
| `/tags`、`/tags/<tag>` | 标签及其文章 |
| `/notes` | 随记时间线（按月分组），可以切换到日历视图 |
| `/about`、`/links` | 关于、友链 |
| `/404` | 未找到 |
| `/rss.xml`、`/sitemap-index.xml`、`/robots.txt`、`/og/<id>.png` | 机器读取 |

交互脚本（`src/scripts/`，原生 TS）：亮暗色切换（在 head 里内联，防止闪烁）、中英切换、搜索、目录跟随滚动高亮、复制、缩放、解密、公告时间窗口过滤、热力图悬浮提示。

### 10.3 视觉：终端风格

阅读端走 multiterm 那样的终端风格，studio 保持极简风格（§11.4）。

**字体**：只有英文和代码用等宽字体。

```css
--font-body: "JetBrains Mono Variable", "PingFang SC", "Hiragino Sans GB",
  "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
--font-code: "JetBrains Mono Variable", ui-monospace, monospace;
```

JetBrains Mono 本身不含中文字形，又只加载拉丁字符的子集（`unicode-range`），所以英文、数字、标点会用等宽字体，中文自动回退到系统的无衬线字体。不加载中文网络字体，以免页面变重。正文行高用 1.8，比纯英文排版更宽松。

**主题**：沿用 multiterm 的做法，颜色从 Shiki 主题里取。

- 在 `site.json` 里配置 `themes.mode`，可以是 `single`、`select` 或 `light-dark-auto`；再配置 `themes.include`（精选几套，比如 github-light / github-dark、catppuccin、gruvbox、tokyo-night、rose-pine）和 `themes.default`。
- 构建时从每套主题里取出 background、foreground、accent、ANSI 的六种颜色、注释色等，生成 `:root[data-theme="<id>"] { --tk-*: … }`，映射到我们自己的 token 名称。组件和 `content.css` 仍然只引用 token。
- 飞书的 7 种块颜色映射到主题的终端色：红、绿、黄、蓝直接对应；紫色对应 magenta；橙色由红黄混合得到；灰色用注释色。这样高亮块和文字颜色在每套主题里都协调。
- 代码高亮使用同一套主题，所以代码块和页面配色是一体的；Mermaid 的颜色也引用 token，会跟着主题走。
- 切换主题时只改 `<html data-theme>`，并记在 `localStorage` 里；head 里内联一段脚本，防止首屏闪烁。

**版式**：单栏，最大宽度 48rem 左右。标题前加 `#` 标记，元信息区有强调色的左边框，区块之间用 `DividerText` 风格的分隔。

## 11. studio（编辑器）

### 11.1 部署和访问

- 在家里的服务器上用 `bun run start` 跑，或者用 Docker；只监听 Tailscale 地址，不暴露到公网。
- 不做登录：能进 tailnet 就是你本人。如果以后改用 `tailscale serve`，可以再校验 `Tailscale-User-Login` 请求头。
- 需要的环境变量：`GITHUB_TOKEN`（只能写这一个仓库的 fine-grained PAT）、`GITHUB_REPO`、`S3_*`、`MEDIA_BASE_URL`。

### 11.2 功能

| 功能 | 做法 |
| --- | --- |
| 文章列表 | 通过 GitHub API 读取 `content/posts/` 的目录树，和本地草稿合并显示：已发布 / 有未发布修改 / 只有草稿 |
| 编辑 | M1 的 `DocEditor` 原样使用；停止输入 800ms 后自动保存到 SQLite，同时只发一个请求，离开页面前提醒 |
| 发布 | 渲染校验 → 生成 JSON → Git Data API 提交（blob → tree → commit → 更新 ref），提交信息是 `content: publish <slug>` |
| 冲突检测 | 打开文章时记下文件的 blob sha，发布前比对；如果文件被别处改过，就提示冲突，不直接覆盖 |
| 版本历史 | 用 GitHub 的 commits API 按文件路径列出历史，可以把任一版本恢复成草稿 |
| 部署状态 | 读取 GitHub Actions 最近一次运行的状态，在页面上显示“构建中 / 已上线 / 失败” |
| 图片 | 浏览器压缩成 WebP（M1 现有代码）→ studio 生成预签名 PUT 地址 → 浏览器直接上传；key 用 `media/<yyyy>/<mm>/<sha256>.webp`，以便长期缓存；加密文章的图片用随机 key |
| 随记 | 一个输入框加发布按钮，为手机优化 |
| 设置 | 站点信息、友链、公告、关于页、加密组（只管组名和提示语，密码在 GitHub secret 里，studio 只给出一条设置提示） |

### 11.3 从 M1 搬过来的代码

| `blog/` 里的代码 | 去向 |
| --- | --- |
| `src/document/**`（类型、校验、渲染、编辑器、所有块、斜杠菜单、块手柄、工具栏） | `packages/document`，基本不改 |
| `src/styles/*`、`src/lib/cn.ts` 和 `id.ts`、`components/ui/*` | `packages/styles`、studio |
| `features/media/model.ts` 和 `upload.ts`（魔数检测、WebP 压缩） | studio |
| `features/posts/admin/*`（编辑页、设置面板、自动保存逻辑） | studio，Server Actions 改成调用 Hono API |
| 规范测试（conventions、architecture、i18n、cn）、Biome / Prettier 配置、CI | 根目录和各个包 |
| 阅读端页面、GitHub OAuth、proxy、Drizzle 里阅读端的表、Dockerfile | 不搬 |

`blog/` 本身怎么处理（删除，或者作为归档留在旧仓库）等这个仓库能用了再决定。

### 11.4 studio 的视觉

保持 `blog/` 后台的极简风格：Geist 字体、Radix 配色、亮暗两套。编辑区的正文样式和阅读端不一样，所以编辑器提供一个“预览”标签页：用 `renderDocument` 生成 HTML，再套上阅读端的主题 CSS（构建 site 时产出一份给 studio 用），可以看到真实的线上效果。

## 12. 工程规范

沿用 `blog/` 那一套（它本身来自 `agent-orchestrator/web`）：TypeScript 严格模式、Biome 负责 lint、Prettier 负责格式化、只用 token 的 Tailwind、规范测试、`check` 脚本，并且 CI 和本地跑的是同一条命令。原则不变：**规则尽量写成测试，不靠记忆**。

### 12.1 照搬的规则

| 规则 | 做法 |
| --- | --- |
| TypeScript | `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`；根目录放 `tsconfig.base.json`，各个包继承它。版本先锁在 6.x，P0 时验证 Astro 7 和 `astro check` 能不能用 TS 7 |
| lint | Biome，开启 `recommended` 预设和 react 领域规则（只对 studio 和 `packages/document` 生效） |
| 格式化 | Prettier：双引号、分号、尾逗号、100 列；插件用 `prettier-plugin-tailwindcss`，再加 `prettier-plugin-astro` |
| 样式 | Tailwind v4 的默认值全部清空（`--color-*: initial`、`--text-*: initial`），只能用 token；`cva` 和 `cn`（自定义的 token 类名要注册到 tailwind-merge） |
| React | 只用在 studio 和编辑器里；开启 React Compiler（Vite 里通过 babel 插件），不手写 `useMemo` 和 `useCallback` |
| 校验 | 外部输入在边界处用 zod 校验：内容文件、`site.json`、studio API 的请求、环境变量 |
| 单测 | `bun test`，测试文件和源码放在一起（`*.test.ts`）；studio 用内存 SQLite 跑测试 |
| 语言 | 代码、注释、提交信息用英文；文档用中文 |
| 指南 | 根目录放 `AGENTS.md`；`docs/references/frontend.md` 写 token、组件和受测试约束的规则 |

### 12.2 为这个仓库扩展的规则

| 测试 | 检查什么 |
| --- | --- |
| `conventions.test.ts` | 原有规则（不能用任意颜色值和字号、不能用 Tailwind 默认色板名、浮层组件只能在 `ui/` 里）**扩展到 `.astro` 文件**；另外，阅读端的 `src/scripts/` 不能引入 React |
| `architecture.test.ts` | 包之间的依赖方向（§5）；`apps/site` 不能依赖 `react` 或 `@tiptap/react`；studio 的 `client/` 不能引入 `server/`；`packages/crypto` 和 `site/src/scripts` 只能用 Web API，不能引入 `node:*`；只有 studio 的 `server/` 能读环境变量 |
| `i18n.test.ts` | zh 和 en 的 key 一致、占位符一致、没有未使用的 key；硬编码文案的扫描**扩展到 `.astro` 模板**（用 `@astrojs/compiler` 解析出文本节点）；studio 只用中文，不在扫描范围内 |
| `content.test.ts` | 用 zod schema 校验 `content/` 里的每个文件，并检查 slug 不重复、标签引用有效、加密组名在配置里存在。本地就能发现问题，不用等 CI |
| `dist.test.ts`（构建之后跑） | 检查构建产物：每个页面都有 title、description、canonical、hreflang；加密文章的 HTML、RSS 和 Pagefind 索引里不出现正文；每个页面的 JS 不超过预算（暂定 30 KB gzip，不算 Pagefind） |

### 12.3 命令

```bash
bun run format       # prettier --write
bun run formatCheck  # prettier --check
bun run lint         # biome lint
bun run typecheck    # tsc -b（各个包）+ astro check（site）
bun test             # 单测和规范测试
bun run build        # 构建 site 和 studio
bun run check        # 以上全部，再加构建产物检查；CI 跑的就是这一条
```

### 12.4 端到端测试

上一个项目的端到端脚本只放在临时目录里，没有进仓库。这次放进仓库的 `e2e/`：

- **阅读端**：大部分断言用 `dist.test.ts` 直接检查 HTML，不需要浏览器。
- **studio 和阅读端的交互**（发布、解锁加密文章、搜索、切换主题）：用 Bun 脚本通过 CDP 驱动机器上已有的 obscura（`/usr/bin/obscura`），和上一个项目的做法一样。这类测试不进 `check`。
- **不安装浏览器**：开发机是无头服务器，不下载 Chromium 之类的浏览器。obscura 不支持可编辑区域，也不做真实排版，所以编辑器通过 Tiptap 的 API 驱动；真实的视觉效果、拖拽和键盘输入，由作者在自己的浏览器里检查。

## 13. 分期

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| **P0 骨架** | 建 workspaces；搬过来 `packages/document` 和 `packages/styles` 及其测试；§12 的全部配置和规范测试（扩展到 `.astro` 的部分在 P1 第一个页面时补上）；`AGENTS.md`、`frontend.md`；CI | `bun run check` 通过，M1 原有的渲染测试全部通过 |
| **P1 阅读端** | 用手写的示例内容做出所有页面；终端主题系统和字体；SEO、i18n；渲染器的升级（beautiful-mermaid、代码块头部、缩放）；Pagefind；Giscus；OG 图 | 浏览器检查各页面和每套主题；Lighthouse SEO 和性能；**验证 Pagefind 的中文分词**；`astro build` 后能在本地或 Tailscale 上预览 |
| **P2 studio** | 编辑、草稿、发布到 GitHub、图片上传到 S3、历史和恢复、部署状态、设置、友链、公告、关于页 | 从 studio 发一篇文章，CI 构建后能在线上看到 |
| **P3 随记和加密** | 随记的录入、时间线、日历、热力图；加密的构建和解锁 | 端到端：发一篇加密文章，用错误密码和正确密码分别解锁；热力图同时统计文章和随记 |

风险和需要验证的点：

- **Pagefind 的中文分词**：如果对中文分词的效果不满意，就改成构建时自己生成 bigram 倒排索引（JSON 文件按需加载），搜索界面不变。
- **OG 图的中文字体**：完整的中文字体有十几 MB。用标题里实际出现的字符做子集化，或者 OG 图只用一款体积小的字体。
- **beautiful-mermaid 的效果**：先拿常用的几类图表对比官方 mermaid 的效果，如果差别明显，就全部改用编辑器渲染的 SVG。
- **Biome 对 `.astro` 文件的支持**：Biome 只检查 frontmatter 和 script 部分，模板部分交给 `astro check` 和 Prettier。

## 14. 已定和待定

已定（2026-12-06）：

1. **视觉**：阅读端走终端风格，但只有英文和代码等宽，中文用系统无衬线字体（§10.3）；studio 保持极简风格（§11.4）。
2. **图片**：使用标准 S3 协议，不绑定厂商。

暂缓：

3. **静态托管**：先做到本地构建、能预览；部署方式和 CI 里的部署步骤以后再定。CI 先只跑检查和构建。
4. **域名**：`site.json` 里的 `url` 先用占位值。
5. **`blog/` 的去留**：等这个仓库能用了再决定。

## 15. 实现备注

记录实现与上文不一致的地方，以及实现中做出的决定（2026-12-06）。

### 15.1 结构

- **编辑器放在 studio 里，没有放进 `packages/document`。** 编辑器依赖 studio 的 UI 组件（Popover、Menu）。`packages/document` 现在只包含文档模型、校验、渲染器和终端主题，阅读端和 studio 都用它。
- **主题解析放在 `@blog/document/themes`。** 原计划放在阅读端的 `lib/` 里，挪出来是为了让 studio 的预览也能套用阅读端的主题。
- **token 约定：`packages/styles/theme.css` 只定义名字，取值由各应用提供（`--tk-*`）。** `content.css`、`terminal.css` 和 Mermaid 的颜色都直接引用 `var(--tk-*)`。原因是 Tailwind 的 `--color-*` 变量在 `:root` 上一次就解析完了，主题如果只作用在某个元素上（比如 studio 的预览区）就不会生效。
- **终端风格的排版单独放在 `terminal.css`，作用范围是 `.terminal`。** 阅读端把这个类加在 `<body>` 上，studio 只在预览区用，编辑区保持极简。
- **内容不走 Astro 的内容集合。** 用 `@blog/content/load` 读取并校验 `content/`，构建和单测共用同一套逻辑。开发服务器每次请求都重新读取，生产构建只读一次。
- **双语路由不走 Astro 的 i18n 中间件。** 用 `[...locale]` 路由参数实现：中文没有前缀，英文是 `/en/...`，全部静态生成。

### 15.2 渲染

- **Mermaid 用 beautiful-mermaid 在构建时渲染，颜色引用 token。** 它不支持的图表（gantt、pie 等）用编辑器保存的官方 SVG；两者都没有时显示源码。
- **代码块头部（语言名和复制按钮）、图片和图表的全屏缩放：** 由渲染器输出标记，再由阅读端的 `copy.ts` 和 `zoom.ts` 增强。没有脚本时内容照样可读。
- **图片地址只接受 http(s)。** 不再有 `/media/` 这样的本地路径。

### 15.3 加密

- **密钥是"组密钥"。** salt 由站点地址和组名推导，同一个组的所有文章共用同一个派生密钥。浏览器记住的是这个密钥，所以解锁一篇后，同组的文章都能直接打开。每篇文章仍然有自己随机的内容密钥。
- **密码只来自环境变量 `ENCRYPTION_GROUPS`。** 只有 `dev` 脚本会设置 `BLOG_DEV_PASSWORDS=1`，此时才会退回到开发密码。这个开关不跟 `NODE_ENV` 绑定：测试时发现 `bun test` 会把 `NODE_ENV=test` 传给子进程里的构建，如果跟 `NODE_ENV` 绑定，构建就可能悄悄用已知的开发密码去加密。
- **加密文章的图片不加密。** 上传时用随机文件名，地址只出现在密文里（第 8.3 节已接受这种程度）。

### 15.4 studio

- **技术栈：Vite + React（开启 React Compiler，用 Babel 预设）+ Hono，跑在同一个 Bun 进程里。** 生产环境由这个进程同时提供构建好的界面。
- **内容存储有两种实现，接口相同：** `GitHubStore`（Git Data API）和 `LocalStore`（写入本地目录，可选同时提交 git）。后者用于开发、测试和不经过 GitHub 的自部署。两边都按 git blob sha 检测冲突。分支在发布过程中被推送移动时，GitHub 实现会在新的 head 上重建提交，最多重试三次。
- **图片由 studio 服务端上传到 S3，没有用预签名地址。** 服务端可以检查文件内容的真实类型，存储桶也不需要配置 CORS。对象名取内容的 SHA-256，方便长期缓存。
- **随记不经过草稿，直接发布**（一次 commit）。关于页和文章一样有草稿。
- **没有登录，靠三道检查防护：**
  - `Host` 必须在白名单里，防 DNS rebinding。
  - 写请求必须带 `X-Studio: 1` 请求头。
  - `Origin` 必须是白名单里的地址。

  后两条用来防止浏览器里打开的其他网站向 studio 发起写请求。
- **发布弹窗用 Popover 实现**，替代了 M1 里的 `window.prompt`。删除、撤回这类危险操作仍然用 `window.confirm`。

### 15.5 工程

- **TypeScript 锁在 6.x。** Astro 7 自己依赖 `typescript@^6.0.3`。
- **检查 `.astro` 文件里写死的文案：** 用 `@astrojs/compiler-rs` 的 AST，Astro 7 自带这个编译器。
- **构建产物检查放在 `test/build/site.check.ts`**，用 `bun run test:dist` 单独运行，不被普通的 `bun test` 扫到。
- **端到端测试用 obscura，不安装浏览器。** `e2e/site.e2e.ts` 和 `e2e/studio.e2e.ts` 共 18 项，见 §15.7。
- **部署步骤还没实现。** 托管方式未定，CI 目前只跑检查，并把构建好的站点上传为 artifact。

### 15.6 首次提交之后的调整（2026-12-06）

- **主题**：只保留 GitHub Light 和 One Dark Pro，模式为 `light-dark-auto`（覆盖了 §14 里"读者可选、精选几套"的设想）。
- **字体**：关闭编程连字（`liga` 和 `calt`），Tailwind 基础样式里的默认值也一并关闭。
- **移动端**：小屏顶栏只留站点名、搜索和菜单按钮，菜单从右侧滑出抽屉（原生 `<dialog>`）；热力图在小屏上默认滚到最近几周。
- **开发服务器**：监听 `content/`，有改动时清掉 Astro 的路由缓存，并让内容缓存失效。
- **studio 分页**：文章用 offset 分页，支持搜索和状态筛选；随记用游标分页，只读需要的月份。新增 SQLite 表 `content_index`，按 blob sha 缓存摘要。

### 15.7 验证情况（2026-12-06，studio 服务端重写之前）

已验证：

- `bun run check` 全部通过：格式、lint、`tsc` 与 `astro check`、86 个单测和规范测试、两个应用的构建、4 项构建产物检查。
- `bun run e2e` 18/18 通过（含首次提交后新增的抽屉、分页和筛选测试）：
  - 主题切换和记忆。
  - 搜索：中文句子中间的词也能搜到，并且搜不到加密文章。
  - 加密文章：密码错误会提示；密码正确能解锁，并且会记住。
  - 英文页面、随记的时间线和日历、404。
  - studio：写文章、自动保存、发布成 commit；发随记；保存设置；带 AWS 签名把图片上传到 S3。
  - 最后用发布后的仓库构建阅读端，新文章、新随记和新标题都出现在页面上。
- OG 分享图（含中文）用肉眼检查过。

没有验证：

- 真实浏览器里的视觉效果和交互：排版、各个主题的配色、编辑器的拖拽和菜单位置、键盘输入、粘贴上传。
- 真实的 GitHub API（只用模拟的 API 测过）和真实的 S3 服务（只用假服务测过）。
- Giscus 评论（需要先配置评论仓库）。

### 15.8 studio 服务端重写（2026-12-06）

- **studio 服务端按 [Design 02](../02-studio-server-layering/README.md) 重写**：分为 domain、platform、services、http 四层，前后端以 OpenAPI 契约连接（[ADR-0001](../adrs/ADR-0001-studio-api-contracts.md)）。§11 和 §15.4 描述的功能没有变化；现在的结构见 [architecture/studio-server.md](../../architecture/studio-server.md)。
- **组密码强度改为在构建时检查**（覆盖 §8 里"studio 设置组密码时检查"的说法）：密码只存在于 `ENCRYPTION_GROUPS` 里，studio 根本接触不到。少于 12 个字符的密码会让构建失败；原来"4 个单词"那一条从来没有生效过，已经去掉。
- **仓库历史在这次重写时重置**，按 `AGENTS.md` 里的提交规范重新提交。

### 15.9 studio 登录（2026-12-06）

- **覆盖了 §11.1"只在 Tailscale 上、不做登录"的决定**：studio 以后要放到公网，所以加了 GitHub 登录（`STUDIO_AUTH=github`），只允许一个数字 ID 的账号。会话 30 天滑动过期，最长 90 天。在受信任的网络里可以显式关掉登录（`STUDIO_AUTH=off`）。作者要求不写单独的设计文档，规则记录在 [architecture/studio-server.md §3.1.1](../../architecture/studio-server.md)。

### 15.10 阅读端部署（2026-12-06）

- **定下了 §14 里"托管和域名暂不决定"那一项**：阅读端部署到 Cloudflare，形式是一个只托管静态文件的 Worker（Workers Static Assets）。CI 在 `main` 上、阅读端会受影响的文件有改动时才部署。studio 暂时不由 CI 部署。

### 15.11 代码高亮换成 speed-highlight（2026-12-06）

- **覆盖了 §3"代码高亮用 Shiki 多主题输出"**：改用 speed-highlight，在构建时输出 `shj-syn-*` 标记。代码块不再跟着站点主题变化，固定使用一套暗色配色（speed-highlight 的 atom-dark，写在 `@blog/styles/code.css`）。这样做是为了让渲染器足够轻，studio 以后搬到 Cloudflare Workers 时，预览也能在服务端渲染。
- **代价**：高亮的精确度不如 Shiki；speed-highlight 不支持的语言中，cpp 用 c 的规则，jsx、tsx 用 js、ts 的规则，vue 用 html 的规则，kotlin、swift 显示为纯文本。
- **页面整体的配色不变**，仍然从 Shiki 主题里提取，`shiki` 包只作为主题配色数据保留。

### 15.12 去掉 Shiki，主题固定为两套（2026-12-06）

- **覆盖了 §10.3 的主题配置**：`site.json` 不再有 `themes`，"单一主题"和"读者可选"两种模式都去掉了，只保留亮暗自动（GitHub Light / One Dark Pro，读者可以手动切换）。studio 设置页的主题部分和 `GET /api/themes` 一起删除。
- 两套主题的 token 取值从当时的 Shiki 主题里提取一次，固定写在 `@blog/document/themes`，颜色和之前完全一致。我们的代码不再依赖 `shiki`（Astro 自己处理 Markdown 时仍会用到它）。
- 这样做是为了让 studio 能放进 Cloudflare Workers：从 `shiki` 根入口导入会带上全部语法和主题文件。

### 15.13 代码和内容分仓（2026-12-07）

- **覆盖了 §4"代码和内容放在同一个私有仓库"、§15.10 的阅读端部署方式，以及 `site.json` 里的 `url`**：本仓库只放代码，示例内容在 `examples/content/`；每个博客的内容放在自己的内容仓库里，由本仓库的部署 action 构建和部署两端；站点地址改由部署推导出的 `SITE_URL` 提供。见 [Design 05](../05-public-code-private-content/README.md) 和 [ADR-0002](../adrs/ADR-0002-public-code-private-content.md)。

### 15.14 图片上传链路（2026-12-07）

- **浏览器端分两段排队**：图片在 Web Worker 里解码、缩放、转 WebP、算 ThumbHash（`client/lib/image-prepare.ts`、`image-worker.ts`），一次只处理一张，内存峰值是一张图的解码量；之后上传到 studio，同时最多 3 个。两个队列都先到先得，整个页面共用（`client/lib/upload.ts`、`limit.ts`）。
- **顺序和选择的顺序一致**：一次放入多张图时，先按顺序放好占位，再按同样的顺序把结果写进文档，哪张先传完都一样。上传失败的那张只移除自己的占位并报错，不重试。
- **上传中的图片会挡住发布**：占位不在文档里，所以编辑器把"还有图在上传"告诉页面；这时文章、关于页的发布按钮，随记的提交按钮和版本恢复都不可用，离开页面也会先确认。
- **`POST /api/media` 只收图片和 `private` 标记，只返回 `{ url }`**：宽高和 ThumbHash 是浏览器量出来的，由浏览器自己写进图片节点，不再经过服务端。

### 15.15 编辑器按阅读端的规则画 Mermaid（2026-12-07）

- **覆盖了 §7.2 里"编辑器总是保存官方 mermaid 的 SVG"**：beautiful-mermaid 能画的图（流程图、状态图、时序图、类图、ER 图、XY 图表），编辑器也用它画，在 Web Worker 里运行（`client/lib/mermaid-worker.ts`），文档里不存 SVG；只有它画不了的类型，才用官方 mermaid 生成亮、暗两份 SVG 存进文档，作为读者看到的兜底。规则在 `client/lib/diagram.ts`，画图的函数和阅读端共用 `@blog/document/mermaid`，所以编辑器里看到的就是读者看到的。
- **只在改代码时写文档**：图怎么显示由代码现场算出，打开文档不再写回 SVG，也就不会因为打开而产生草稿。以前存下、现在用不上的 SVG 不做迁移，下次编辑这张图时清掉；阅读端本来就不读它们。
- **Worker 的收发**（请求编号、崩溃后重建）由 `client/lib/worker-rpc.ts` 提供，图片压缩和画图共用。elkjs 在 Worker 里加载时会接管 `self.onmessage`，所以 `answerRequests` 要在 import 之后调用。

### 15.16 文章编辑页的标题大纲（2026-12-07）

- 编辑页左侧列出文章的标题，规则和阅读端的目录一样：所有非空的 h1–h3，包括提示块、引用里的。宽屏（≥1280px）是贴在编辑器左边的一栏，收起和展开都有宽度动画，是否收起记在浏览器里；窄屏是从左侧滑出的抽屉，选了标题就关上。
- 开关只有一个图标按钮：展开时在面板头部右侧（"大纲"的对面），收起时在页面左上角，动画过程中跟着面板的右边缘移动。
- 点标题平滑滚动到它，落在顶栏下面；这段滚动期间列表停在原处，不跟着页面经过的标题来回跳。滚动正文时，当前标题加粗，旁边的竖条按阅读位置在两个标题之间连续移动，直接写 DOM，不触发重新渲染。
- 只在文档变化时重新收集标题，标题没变就不重新渲染列表。代码在 `pages/post/Outline.tsx` 和 `editor/outline.ts`。

### 15.17 代码高亮跟随亮暗主题（2026-12-08）

- **调整了 §15.11 的"代码块固定暗色配色"**：保留 `speed-highlight` 引擎，在 `@blog/styles/code.css` 中为 `--code-*` 拆分亮暗两套色板——亮色使用 GitHub Light，暗色沿用原有的 `atom-dark`，并将 `.shj-syn-func` 独立为 `--code-func`。通过 `:root` / `.dark` 与 `[data-theme="github-light"]` / `[data-theme="one-dark-pro"]` 同时覆盖阅读端、studio 编辑器与 studio 预览框。

### 15.18 活动热力图（2026-12-11）

§13 的 P3 把两类活动合在一张图。现在首页和随记首页各有一张图，分别展示创建和修改次数。统计口径见[阅读端架构](../../architecture/site.md#313-活动热力图)。
