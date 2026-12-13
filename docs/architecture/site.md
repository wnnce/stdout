# 阅读端

| 字段 | 值 |
| --- | --- |
| **状态** | `Stable` |
| **对应源码** | `apps/site/`, `packages/document/`, `packages/content/`, `packages/crypto/` |
| **最后更新** | `2026-12-13` |
| **相关文档** | [Design 01](../designs/01-astro-blog/README.md) · [前端速查](../references/frontend.md) |

> 阅读端是 Astro 构建的纯静态站点。构建时从内容仓库的 `content/`（`CONTENT_ROOT`，默认是本仓库的 `examples/`）读取 JSON，渲染出中英两套页面、RSS、站点地图和 OG 分享图，再由 Pagefind 生成搜索索引。加密文章在构建时整体加密，读者在浏览器里输入密码后解密显示。页面不用 React，交互由 `src/scripts/` 里的原生 TypeScript 小脚本完成。

## 1. 职责与边界

- **负责**：页面和路由、文档渲染结果的排版、主题、搜索、评论、加密文章的加密和解锁、SEO（canonical、hreflang、JSON-LD、站点地图、RSS、OG 图）。
- **不负责**：
  - 内容格式和读取：由 `@blog/content` 负责。
  - 文档渲染：由 `@blog/document` 负责（speed-highlight、KaTeX、beautiful-mermaid）。
  - 加密算法：由 `@blog/crypto` 负责。
  - 写内容：只有 studio 会写 `content/`。
  - 部署：由部署 action 负责，见[部署 action](deploy.md)。
- **依赖方向**：
  - 页面引用组件和 `lib/`。
  - `lib/` 是构建时代码，可以用 Node。
  - `scripts/` 是浏览器代码：只能引用 `scripts/` 内部的文件和 `@blog/crypto`，不能用 Node 或 `process.env`。这条由 `test/architecture.test.ts` 检查。

| 目录 | 内容 |
| --- | --- |
| `src/pages/[...locale]/` | 读者页面：首页、文章、标签、分类、系列、随记（分页的时间线和按月日历）、友链、关于。`[...locale]` 为空是中文，为 `en` 是英文 |
| `src/pages/` 其他 | `404`、`rss.xml`、`robots.txt`、`og/*.png`（OG 图）、`giscus/[theme].css`（按主题生成的评论区样式） |
| `src/layouts/`, `src/components/` | Astro 组件；`Base.astro` 负责 `<head>`、主题和全站脚本 |
| `src/lib/` | 构建时代码：`env`（环境变量）、`content`（内容和主题缓存）、`render`（按语言渲染并缓存，解析文章引用）、`refs`（反向链接）、`redirects`（旧链接的 `_redirects`）、`encrypt`、`toc`、`seo`、`og`、`format` |
| `src/scripts/` | 浏览器脚本：`theme`、`search`、`unlock`、`copy`、`zoom`、`toc`、`menu`、`panel`（顶栏下展开的面板：手机菜单和手机目录共用）、`scroll`、`post-preview`（窄屏桌面端文章列表简介气泡）、`heatmap`、`notices`、`giscus`、`share`（分享按钮）、`stale`（过时提醒）；`contracts.ts` 放构建时和浏览器共用的类型 |
| `src/i18n/` | 文案（`zh.ts` 为准，`en.ts` 必须对齐）和路由工具 |

## 2. 核心概念与状态

| 概念 | 说明 | 位置 | 维护方 |
| --- | --- | --- | --- |
| 站点环境 | `CONTENT_ROOT`（相对路径从仓库根目录算起，默认 `examples`）、`SITE_URL`（站点地址，默认 `http://localhost:4321`）、`ENCRYPTION_GROUPS`、`BLOG_DEV_PASSWORDS`、`HOST`、`PORT`、`ALLOWED_HOSTS`、`OG_CACHE_DIR`、`SITE_ANALYTICS_TOKEN`、`CONTENT_REPOSITORY_PRIVATE`，用 zod 校验 | 进程环境变量 | `lib/env.ts` 的 `siteEnv()`；其他代码不读 `process.env` |
| 内容 | 校验过的站点设置、文章、分类、系列、随记、友链、公告，只有公开的部分（见 3.8） | 构建进程内的缓存 | `lib/content.ts` 的 `getContent()` |
| 交接数据 | 构建时生成、交给浏览器脚本的数据：加密文章解密后的内容 `LockedBody`、主题配置 `ThemeConfig` | 密文和 `window.__theme` | 类型统一定义在 `scripts/contracts.ts`，两边都从这里引用 |
| 组密钥 | 由组密码经 PBKDF2 派生。salt 由站点地址和组名算出，同一组的所有文章共用 | 浏览器 `localStorage` 的 `blog-key:<组>` | `scripts/unlock.ts` |
| 文章引用 | 正文里的 `postRef` 节点，只存被引用文章的 id（Design 03） | 内容文件 | `@blog/document` 的 `postRefs`、渲染器的 `resolvePost` |

## 3. 运行流程

```mermaid
flowchart LR
  env["siteEnv()"] --> content["getContent()<br/>读取并校验 content/"]
  content --> pages["页面<br/>中英各一套"]
  pages --> render["render()<br/>@blog/document"]
  render --> plain["普通文章：HTML 和目录"]
  render --> lock["加密文章：lock()<br/>正文、目录、字数 → AES-GCM 密文"]
  pages --> dist["dist/"]
  dist --> pagefind["pagefind --site dist<br/>按 html lang 建索引"]
```

### 3.1 主流程

1. `astro build` 读取 `siteEnv()`：`astro.config.ts` 从这里拿内容目录和站点地址（`SITE_URL`）。canonical、hreflang、站点地图、RSS、robots.txt 和加密组的盐都用这个地址；它是部署信息，不在 `site.json` 里。内容的每个文件都可以不存在，缺了就取默认值，所以空的内容仓库也能构建；`content/format.json` 记录的格式比代码新时，构建直接失败（Design 05 §3.5）。
2. 每个页面的 `getStaticPaths` 对 `LOCALES` 的每种语言各生成一份。文案由 `translator(locale)` 提供。
3. 文章正文由 `render()` 渲染，按"版本、语言、代码主题"缓存。代码块上的复制按钮、图表的查看源码等文案按语言填入。
4. 目录由 `lib/toc.ts` 的 `tocHtml()` 生成。普通文章通过 `Toc.astro` 输出这段 HTML；加密文章把它放进密文。文章页的侧栏在 HTML 里排在正文之前，用 grid 摆到右侧，这样长文也不用等正文解析完才显示目录；页面开头的“跳到正文”链接（`.skip-link`）让键盘用户直接越过顶栏和目录进入 `#article`。
5. 构建完成后 `pagefind --site dist` 建立搜索索引。加密文章不进索引：它没有 `data-pagefind-body`。

### 3.1.1 构建时的缓存

| 缓存 | 位置 | key | 作用 |
| --- | --- | --- | --- |
| 渲染结果 | `lib/render.ts`，进程内存 | 文章 id、更新时间、语言、链接形式、内容版本、代码主题 | 同一篇文章、同一个语言版本只渲染一次 |
| 代码高亮、公式、Mermaid | `@blog/document` 的渲染器，进程内存，最多各 2000 条，超出时淘汰最久没用的 | 语法和代码；公式源码；图表源码 | 一篇文章的中文、英文、RSS 三次渲染共用这些结果，后两次几乎不花时间 |
| OG 分享图 | `OG_CACHE_DIR`（默认 `apps/site/node_modules/.cache/og`；CI 里是 `.cache/og`，用 actions/cache 恢复） | SVG 的 SHA-256 | 生成 SVG 不到 1 ms，转成 PNG 约 50 ms。标题、主题、字体、卡片设计都没变的分享图，跨构建也不会再画一次 |

OG 分享图的缓存只增不减：标题改一次，就多一个旧文件。要清理的话，直接删掉这个目录。

### 3.1.2 随记分页

随记时间线每页 30 条（`lib/paging.ts` 的 `NOTES_PER_PAGE`）：

- `/notes` 是第一页，带热力图；更早的随记在 `/notes/page/2`、`/notes/page/3`……，页面底部有"上一页 / 下一页"的翻页链接。
- 一个月的随记被分页切开时，下一页会重复显示这个月的标题。
- 按月的日历页 `/notes/<yyyy-mm>` 不分页，每页本来就只有一个月的随记。
- 构建产物检查会确认：没有哪一页超过 30 条，所有分页合起来正好是全部随记，每条只出现一次。

### 3.1.3 活动热力图

中英文首页展示文章活动，随记首页展示全部随记的活动。两张图按站点时区归日，从周一开始显示最近 53 个自然周，最后一周显示到构建当天。颜色按每天的创建数和修改数之和分档，提示和图下合计分别列出两项数量。

文章按发布时间计创建，随记按首次创建时间计创建。`editHistory` 中的每个时间戳计一次修改，同一天多次修改逐次累计。旧文章缺少这个字段时，晚于发布时间的最后更新时间计一次修改，回填发布日期的旧文章也可能因此记入首次发布。旧随记缺少这个字段时只计创建。

构建以当前已发布的文件为准，撤回或删除文件会移除它在图中的活动。随记时间线和按月日历仍按创建时间组织。

### 3.2 加密文章

1. 构建时，`lock()` 把 `LockedBody`（正文 HTML、目录 HTML、字数、阅读时间）序列化后加密：
   - 每篇文章有一个随机的内容密钥。
   - 组里的每个密码各派生一个组密钥，各自包装一份内容密钥。
2. 页面只包含密文、组的提示语和解锁表单。描述用组的提示语，不用摘要；不显示评论；标记为 `noindex`。`test/build/site.check.ts` 检查加密文章的页面带有 `data-locked` 和 `noindex`、不进搜索索引，也不出现在反向链接里；e2e 检查正确的密码能解锁、错误的不能。
3. 在浏览器里，`unlock.ts` 先尝试已经记住的组密钥，失败再等读者输入密码。解开后插入正文和目录，再对正文执行代码块和缩放的增强，并启用目录跟随滚动。
4. 密码只来自 `ENCRYPTION_GROUPS`，每个至少 12 个字符，否则构建失败。只有 `dev` 脚本会设置 `BLOG_DEV_PASSWORDS=1`，这时没有配置密码的组会退回到 `dev-password-only`。

### 3.3 文章引用和反向链接

- **引用的解析**：`lib/render.ts` 用 `getContent().posts` 解析 `postRef`，输出被引用文章的当前标题和链接。
  - 链接按页面语言加前缀；RSS 用绝对地址。
  - 找不到的引用显示为"文章不可用"，构建时打印 `[refs]` 警告，但构建不失败。
  - 渲染缓存的 key 里带着 `contentVersion()`，所以开发时改了被引用文章的标题，引用处会跟着更新。
- **反向链接**：`lib/refs.ts` 的 `backlinks(posts)` 算出"谁引用了谁"，同一份文章列表只算一次。文章页在评论区之前列出"引用了本文的文章"（`Backlinks.astro`）。
  - 加密文章不作为反向链接的来源：它引用了谁，属于它保密的正文。
  - 文章引用自己不算。
  - 随记没有自己的页面，所以不计入反向链接。
- **构建产物检查**：每个 `a.post-ref` 都必须指向一个存在的页面，任何反向链接区块里都不能出现加密文章。

### 3.4 主题

站点只有两套主题：亮色 GitHub Light、暗色 One Dark Pro。它们的 token 取值固定写在 `@blog/document/themes`，不能在 `site.json` 里配置。

`Base.astro` 把两套主题的 id（`ThemeConfig`）和 token CSS 内联进 `<head>`，在页面首次绘制之前就套用保存的选择，没有保存过就跟随系统。`scripts/theme.ts` 负责切换：按钮按 auto → light → dark 循环（`nextChoice`），选择存在 `localStorage` 里。

切换时会发出 `themechange` 事件，Giscus 评论区据此跟着换主题。

### 3.5 开发服务器

`content/` 不在 Vite 的模块图里。`astro.config.ts` 里的插件 `blog-content-watch` 监听这个目录，有改动时：

1. 递增 `globalThis.__blogContentVersion`，让 `getContent()` 丢掉缓存。
2. 发送 `astro:content-changed` 事件，清掉路由缓存。
3. 刷新已经打开的页面。

### 3.6 部署

- 阅读端部署为 Cloudflare 上一个只托管静态文件的 Worker，配置由部署 action 在部署时生成（`deploy/src/wrangler.ts`）：
  - 找不到的路径返回站点自己的 `404.html`，状态码 404。
  - `html_handling` 设为 `drop-trailing-slash`：`/posts/x` 直接返回 `posts/x/index.html`，`/posts/x/` 重定向到 `/posts/x`，跟 canonical 地址保持一致。
  - `public/_headers` 让带内容哈希的 `/_astro/*` 文件长期缓存。
  - 构建结束时 `astro.config.ts` 的 `blog-redirects` 写出 `dist/_redirects`（Astro 不会为 `_` 开头的文件生成路由），见 3.7。
  - 设置了 `SITE_ANALYTICS_TOKEN` 时，`Base.astro` 在每页加载 Cloudflare Web Analytics 的脚本；没设就不加载。
- 部署在内容仓库的 Actions 里运行，先用同一份内容跑 `test:dist`，通过后才部署，见[部署 action](deploy.md)。本仓库的 CI 只做检查。

### 3.7 文章地址、系列和阅读辅助

只有文章有这些，随记没有。

- **改名后的旧链接**：文章的 `aliases` 记着它以前用过的 slug，由 studio 发布时维护，作者不直接编辑。
  - 构建时 `lib/redirects.ts` 为每个旧 slug 生成两条 301（`/posts/旧` 和 `/en/posts/旧`），都指向当前地址。改过几次名，每个旧名都直接指向最新的地址，没有跳转链。
  - 加载内容时检查：所有文章的 slug 和旧 slug 合在一起不能重复，所以重定向不会盖住一个真实存在的页面。
  - 删除或撤回的文章连同它的旧链接一起消失，访问它们得到 404。
  - RSS 条目的 guid 用文章 id，改名后阅读器不会把它当成新文章。
- **系列**：`content/series.json` 定义系列（id、slug、标题、简介），文章用 `series` 存系列的 id。系列里的文章按发布时间排序，要调整顺序就改文章的发布时间。
  - `lib/content.ts` 的 `seriesIndex` 按 `series.json` 的顺序列出有文章的系列，没有文章的系列不生成页面。
  - 文章页标题下方是系列框（`SeriesBox.astro`）：系列名、第几篇、共几篇，展开后是全部篇目。
  - `/series` 列出全部系列，`/series/<slug>` 按顺序列出一个系列的文章。
- **过时提醒**：文章的 `staleNotice` 默认开启。页面只在发布时构建，所以提示在构建时生成、默认隐藏，由 `scripts/stale.ts` 在读者的浏览器里比较 `updatedAt` 和当前时间，超过 `STALE_AFTER_DAYS`（365 天）才显示。
- **分享**：文末的分享按钮（`SharePanel.astro`、`scripts/share.ts`）。触屏设备上支持系统分享就直接调起；其他情况展开面板：复制链接、X、微博（都只是分享链接，不加载第三方脚本），以及微信二维码。二维码在构建时用 `uqr` 生成 SVG，不管什么主题都是白底黑块，否则手机扫不出来。

### 3.8 分类和私密分类（Design 07）

- `content/categories.json` 是一棵分类树（`parent` 指向上级，同级按文件里的顺序），文章用 `category` 存分类 id。自己或任何一层上级是私密的，分类就是私密的（父分类优先）。
- **唯一的过滤点**：`getContent()` 返回 `@blog/content/load` 的 `publicContent(...)`，去掉私密分类和其中的文章。站点的其他代码，包括 `astro.config.ts` 生成重定向，都只拿到公开的部分，所以私密文章不会出现在列表、标签、系列、搜索、RSS、sitemap、OG 图、热力图和反向链接里；引用了私密文章的地方显示"文章不可用"。构建产物检查确认私密文章的 id、地址、标题和私密分类的地址不出现在任何产物里。
- **公开仓库**：部署 action 把事件里的 `github.event.repository.private` 作为 `CONTENT_REPOSITORY_PRIVATE` 交给构建；为 `false` 而内容里有私密文章时，`getContent()` 直接失败，构建不会继续。本地构建不设这个变量，不检查。
- **页面**：`/categories` 按树的顺序列出有文章的分类和篇数（含子分类）；`/categories/<slug>` 列出这个分类和所有子分类下的文章（按发布时间），顶部是上级分类的面包屑，下面是子分类。文章元信息里显示 `~/上级/分类` 形式的路径。导航栏有"分类"。

## 4. 关键约束

1. **加密文章的任何内容都不能以明文进入构建产物**：正文、标题之外的文字、目录、摘要（文章页和文章列表都不显示作者写的 `summary`）、搜索索引都不行。目录也必须放进密文；它引用了哪些文章同样属于正文，所以加密文章不能出现在别人的反向链接里。
2. **私密分类里的文章不能进入构建产物的任何地方**：只能从 `getContent()` 拿内容，不能绕过它直接调用 `loadContent`。
3. **构建时和浏览器之间交接的数据，类型只写在 `scripts/contracts.ts` 一处。**
4. **环境变量只在 `lib/env.ts` 里读取和校验。**
5. **读者能看到的文案都走 `i18n`**，`zh.ts` 和 `en.ts` 的键必须一致（`test/i18n.test.ts`）；`.astro` 里不能写死文案（`test/conventions.test.ts`）。
6. **样式只用 token 工具类。** 共享样式里引用 `--tk-*`，见[前端速查](../references/frontend.md)。
7. **插入页面的 HTML 只能来自我们自己的渲染器**（加密文章的正文还经过 AES-GCM 认证）。搜索摘要只保留 `<mark>`，其余内容全部转义（`safeExcerpt`）。

## 5. 失败与恢复

- **内容不合法**：`getContent()` 会失败，构建随之失败。开发服务器不会缓存这次失败，下一次请求会重新读取。
- **缺少密码或密码太短**：构建失败，并报出是哪个组。
- **浏览器端的失败**：`localStorage` 不可用（隐私模式）时，主题和组密钥只在当前页面有效；解锁失败会提示密码错误；Pagefind 只在构建之后才存在，开发服务器上搜索会显示提示。

## 6. 已知限制与历史资料

- **已知限制**：
  - obscura 不计算排版，也不支持 `IntersectionObserver`，所以视觉效果和滚动相关的行为只能在真实浏览器里看。
  - 加密文章的图片不加密，只是用随机文件名（Design 01 §8.3）。
- **相关设计**：[Design 01](../designs/01-astro-blog/README.md)（§10 阅读端、§8 加密、§15 实现备注）、[Design 03](../designs/03-post-references/README.md)（文章引用）
