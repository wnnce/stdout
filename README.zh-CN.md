# stdout

[English](./README.md) | 简体中文

一个终端风格的静态博客与私有在线写作台（Studio）。

代码开源，内容存放在你自己的（可私有）GitHub 仓库里。只需要一个十几行的 GitHub Actions workflow 和几个 Secrets，就能自动把阅读端与 Studio 部署到 Cloudflare Workers。

[特性](#特性) · [快速开始](#快速开始) · [配置参考](#配置参考) · [自定义与本地开发](#自定义与本地开发) · [自托管 Studio](#自托管-studio)

---

## 特性

**阅读端（Astro）**

- 终端极简风格，内置 GitHub Light 与 One Dark Pro 两套主题，自动跟随系统明暗
- 中英双语界面（`/` 与 `/en/`）
- 基于 Pagefind 的客户端全文搜索（支持中文分词）
- 丰富的排版能力：代码高亮与一键复制、KaTeX 公式、Mermaid 图表、Callout 高亮块、表格、图片与图表全屏缩放
- 文章双向引用与 Backlinks
- 分类：最多五层的分类树；分类可以设为私密，私密分类（以及它下面的所有分类）里的文章照样存进内容仓库，但不会出现在网站上
- 系列：相关文章按发布时间串起来，每篇文章顶部显示所在系列，每个系列有自己的页面
- 文章改名不断链：旧链接 301 跳转到新地址
- 超过一年没更新的文章提醒读者内容可能过时（每篇可关，默认开启）
- 随记时间线、月历视图与年度写作热力图
- 加密文章：构建时用 AES-GCM + PBKDF2 加密，密码只留在 Secrets 中不进 git，读者在浏览器端解密
- 构建时自动生成 OG image、RSS 与 Sitemap
- 可选 Giscus 评论、友链页、定时公告、自定义图标的社交链接、页脚超链接与 ICP 备案

**Studio（在线编辑器）**

- 基于 ProseMirror 的块级富文本编辑器（长文也流畅）：`/` 块菜单、`[[` 引用文章、选中浮动工具栏、拖拽排序、粘贴上传图片
- 草稿自动保存（Cloudflare D1 / 本地 SQLite），发布即向内容仓库提交一次 git commit
- 基于 git 历史的版本回溯与一键恢复
- 单账号 GitHub OAuth 登录
- 文章列表旁边是分类树：文章（可以多选）和分类都能拖动整理，立即生效；会让文章公开或下线时先确认
- API Key（只读 / 写草稿 / 发布三级，可设过期时间）供脚本调用，内置 MCP 服务，AI agent 可以用 Markdown 起草和发布文章
- 写作友好的浅色 / 深色模式（默认跟随系统），文章预览实时匹配阅读端亮暗主题

**代码与内容分离**

- **内容默认私有**：本仓库只提供代码与部署 Action；你的内容仓库可以是 private，加密文章明文与历史记录不外泄
- **空仓库即可启动**：内容仓库完全为空也能直接构建上线，之后全部在 Studio 里写作与配置
- **全自动部署**：自动创建和迁移 Cloudflare D1、生成 Wrangler 配置并部署阅读端与 Studio 两个 Worker

---

## 工作方式

```text
你的内容仓库（可私有）：content/ + .github/workflows/deploy.yml
   │  push（在 Studio 里发布 = 一次 git commit）
   ▼
wnnce/stdout 部署 Action
   ├── 构建静态站点 ──────────────▶ Cloudflare Worker（Site）
   └── 初始化 D1、迁移并部署 ─────▶ Cloudflare Worker + D1（Studio）
                                       └── 图片上传 ──▶ 任意 S3 兼容存储（可选）
```

---

## 快速开始

### 1. 创建内容仓库

在 GitHub 新建一个仓库（推荐 **Private**，空仓库即可），新增 `.github/workflows/deploy.yml`：

```yaml
name: Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: deploy
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: wnnce/stdout@latest
        with:
          secrets: ${{ toJSON(secrets) }}
          vars: ${{ toJSON(vars) }}
```

版本引用方式：

| 写法 | 说明 |
| --- | --- |
| `wnnce/stdout@latest` | 始终跟随最新 Release，下一次 deploy 自动生效 |
| `wnnce/stdout@v1` | 跟随 `1.x` 最新版本，不自动跨 major 版本 |
| `wnnce/stdout@v1.2.3` | 锁定精确版本；可复制 [`examples/dependabot.yml`](examples/dependabot.yml) 到 `.github/dependabot.yml`，由 Dependabot 自动提 PR 升级 |

### 2. 配置 Cloudflare（拉起阅读端）

在内容仓库的 **Settings → Secrets and variables → Actions → Secrets** 中添加：

- `CLOUDFLARE_API_TOKEN`：在 Cloudflare Dashboard 创建的 API Token，所需权限：
  - **Account → Workers Scripts**：Edit
  - **Account → D1**：Edit
  - **Account → Account Settings**：Read
  - **Zone → Workers Routes**：Edit *（仅使用自定义域名时需要）*
- `CLOUDFLARE_ACCOUNT_ID`：你的 Cloudflare Account ID

> 如果是全新 Cloudflare 账户且不打算绑定自定义域名，请先在 Cloudflare Dashboard 的 **Workers & Pages** 里开通一次 `workers.dev` 子域名。

push 到 `main`（或在 Actions 页面手动运行 **Deploy**）即可自动构建并上线阅读端。运行结束后打开该次 Run 的 **Summary**，里面会列出：

- 阅读端访问 URL
- Studio 预期 URL，以及下一步创建 GitHub OAuth App 要填的 **Homepage URL** 和 **Authorization callback URL**

### 3. 启用 Studio（可选）

1. 创建一个 GitHub [OAuth App](https://github.com/settings/developers)，填入上一步 Summary 里的 Homepage URL 和 Callback URL，获取 Client ID 和 Client Secret。
2. 创建一个 [Fine-grained Personal Access Token](https://github.com/settings/personal-access-tokens/new)，只授权你的内容仓库，勾选：
   - **Contents**：Read and write
   - **Actions**：Read-only
3. 在内容仓库添加这 3 个 Secrets：
   - `STUDIO_OAUTH_CLIENT_ID`
   - `STUDIO_OAUTH_CLIENT_SECRET`
   - `STUDIO_CONTENT_TOKEN`

再次运行 **Deploy**，Action 会自动创建 D1 数据库、执行 migration 并部署 Studio。完成后用 GitHub 登录即可开始写作。

---

## 配置参考

所有配置都在内容仓库的 **Settings → Secrets and variables → Actions** 中维护。

### Secrets

| 名称 | 必填条件 | 说明 |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | 必需 | Cloudflare 部署用 API Token |
| `CLOUDFLARE_ACCOUNT_ID` | 必需 | Cloudflare Account ID |
| `STUDIO_OAUTH_CLIENT_ID` | 启用 Studio | GitHub OAuth App Client ID |
| `STUDIO_OAUTH_CLIENT_SECRET` | 启用 Studio | GitHub OAuth App Client Secret |
| `STUDIO_CONTENT_TOKEN` | 启用 Studio | 仅授权内容仓库的 Fine-grained PAT |
| `ENCRYPTION_GROUPS` | 有加密文章时 | JSON 映射，例如 `{"friends":["at-least-12-chars"]}`，每个密码至少 12 位 |
| `S3_ACCESS_KEY_ID` | 图片上传 | S3 兼容存储的 Access Key ID |
| `S3_SECRET_ACCESS_KEY` | 图片上传 | S3 兼容存储的 Secret Access Key |

### Variables（全部可选）

| 名称 | 默认值 | 说明 |
| --- | --- | --- |
| `SITE_DOMAIN` | `<instance>-site.<subdomain>.workers.dev` | 阅读端自定义域名（只填域名，如 `blog.example.com`，需托管在同一 Cloudflare 账户） |
| `STUDIO_DOMAIN` | `<instance>-studio.<subdomain>.workers.dev` | Studio 自定义域名（只填域名，如 `studio.example.com`） |
| `INSTANCE_NAME` | 内容仓库名 | Worker 与 D1 名称前缀（仅小写字母、数字和连字符） |
| `STUDIO_GITHUB_USER_ID` | 个人仓库自动取仓库 owner ID | 允许登录 Studio 的 GitHub 数字 ID（组织仓库必须填写） |
| `S3_ENDPOINT` | — | S3 兼容存储的 Endpoint（支持 Cloudflare R2、MinIO、AWS S3 等） |
| `S3_BUCKET` | — | Bucket 名称 |
| `MEDIA_BASE_URL` | — | 图片公开访问的 URL 前缀 |
| `S3_REGION` | `auto` | Region |
| `S3_PREFIX` | `media` | Bucket 内的 key 前缀 |
| `LOG_LEVEL` | `info` | Studio 日志级别：`debug` / `info` / `warn` / `error` |
| `SITE_ANALYTICS_TOKEN` | — | 阅读端的 Cloudflare Web Analytics token（Cloudflare 后台 Analytics & Logs → Web Analytics 里添加站点后得到）；不设就不加载统计脚本 |

---

## 自定义与本地开发

### 自定义样式或功能

1. Fork 本仓库并在你的 fork 中修改样式或代码（fork 需保持 public 以便 GitHub Actions 引用）。
2. 把内容仓库 `.github/workflows/deploy.yml` 里的 `uses:` 改成：

```yaml
- uses: <your-username>/stdout@main
```

push 或重新运行 Deploy 即可生效，内容仓库的 Secrets、D1 与历史数据无需任何变动。

### 本地开发

需要 [Bun](https://bun.sh/) `1.4.5+`。

```bash
git clone https://github.com/wnnce/stdout.git
cd stdout
bun install

# 启动 Astro 开发服务器（默认 http://localhost:4321）
# dev 模式下示例加密文章的默认密码为 dev-password-only
bun run dev

# 启动 Studio 开发环境（UI :5173，API :4322，免登录，直接读写本地 content/）
bun run studio
```

默认使用 [`examples/content`](examples/content) 里的示例数据。要用自己的内容仓库本地预览，把它 clone 到同级目录并在根目录建一个 `.env`（参考 [`.env.example`](.env.example)）：

```env
CONTENT_ROOT=../my-blog-content
```

构建与校验命令：

```bash
# 构建阅读端与 Studio（包含加密文章时需传入 ENCRYPTION_GROUPS）
ENCRYPTION_GROUPS='{"friends":["dev-password-only"]}' bun run build

# 本地预览构建后的阅读端（含 Pagefind 搜索）
bun run --filter @blog/site preview

# 完整检查：format、lint、typecheck、unit tests、build 与 dist checks
ENCRYPTION_GROUPS='{"friends":["dev-password-only"]}' bun run check
```

### 目录结构

```text
.
├── action.yml           # GitHub Composite Action 入口
├── apps/
│   ├── site/            # Astro 静态阅读端
│   └── studio/          # React + ProseMirror + Hono 写作台（Bun / Cloudflare Workers）
├── packages/
│   ├── content/         # Content schemas、loader、社交图标与统计
│   ├── crypto/          # AES-GCM + PBKDF2 加解密（纯 Web Crypto）
│   ├── document/        # ProseMirror 文档模型、HTML renderer 与主题 tokens
│   └── styles/          # 共享 design tokens 与排版样式
├── deploy/              # Cloudflare 资源编排与部署脚本
├── examples/            # 示例内容与 workflow 模板
└── test/                # 架构边界、代码规范与构建产物校验
```

---

## API Key

在 Studio 的 **API Key** 页面创建 key：每个 key 有名称、权限和有效期（默认 90 天，也可以永不过期）。完整的 key 只在创建时显示一次，Studio 只保存它的哈希。

| 权限 | key 能做什么 |
| --- | --- |
| 只读 | 所有读取接口 |
| 写草稿 | 再加上新建文章、修改草稿、上传图片 |
| 发布 | 再加上发布、撤回、删除、随记和站点设置 |

请求时把 key 放在 Bearer 头里：

```bash
curl -H "Authorization: Bearer $STDOUT_API_KEY" https://studio.example.com/api/posts
```

`/api/openapi.json` 描述了所有接口，每个操作的 `x-access` 就是它需要的权限。带 key 的请求不做浏览器那套检查（`Origin`、`X-Studio`）。key 不能管理 key：创建和撤销只能由登录的作者操作。关闭登录（`STUDIO_AUTH=off`）时，不带 key 的请求就是作者本人。

---

## MCP

Studio 在 `<studio 地址>/api/mcp` 提供 MCP 服务（Streamable HTTP，无状态），用 API Key 认证。agent 只能看到 key 权限允许的工具：

| 权限 | MCP 工具 |
| --- | --- |
| 只读 | `get_site`、`list_posts`、`get_post`、`export_post`、`list_notes`、`get_note` |
| 写草稿 | 再加上 `create_post`、`update_post` |
| 发布 | 再加上 `publish_post`、`create_note`、`move_posts` |

正文用 Markdown。引用另一篇文章写成 `[[id]]`（文章的 id）：显示那篇文章当前的标题，改了 slug 也不会失效。`get_site` 会列出可选的系列，`create_post` / `update_post` 用 `series` 指定。`export_post` 把文章导出成可以拿到别处用的 Markdown 文件，和编辑器里“导出”下载的文件相同：带 frontmatter，文章引用写成指向站点的链接，Markdown 表达不了的样式写成内联 HTML（`html: false` 时只保留内容）。

**Claude Code**

```bash
claude mcp add --transport http --scope user stdout https://studio.example.com/api/mcp \
  --header 'Authorization: Bearer ${STDOUT_API_KEY}'
```

也可以写在项目的 `.mcp.json` 里：

```json
{
  "mcpServers": {
    "stdout": {
      "type": "http",
      "url": "https://studio.example.com/api/mcp",
      "headers": { "Authorization": "Bearer ${STDOUT_API_KEY}" }
    }
  }
}
```

`claude mcp list` 里应该显示 `stdout … ✔ Connected`。

**Codex**

```bash
codex mcp add stdout --url https://studio.example.com/api/mcp \
  --bearer-token-env-var STDOUT_API_KEY
```

也可以写在 `~/.codex/config.toml` 里：

```toml
[mcp_servers.stdout]
url = "https://studio.example.com/api/mcp"
bearer_token_env_var = "STDOUT_API_KEY"
```

Studio 的 API Key 页面也有这些配置，地址和刚创建的 key 都已经填好。

---

## 自托管 Studio

除了部署到 Cloudflare Workers，Studio 也可以直接用 Bun + SQLite 自托管：

```bash
cd apps/studio
bun run build

HOST=127.0.0.1 \
PORT=4322 \
STUDIO_AUTH=github \
STUDIO_PUBLIC_URL=https://studio.example.com \
STUDIO_GITHUB_USER_ID=12345678 \
STUDIO_OAUTH_CLIENT_ID=... \
STUDIO_OAUTH_CLIENT_SECRET=... \
CONTENT_STORE=github \
CONTENT_REPO=owner/my-blog-content \
STUDIO_CONTENT_TOKEN=github_pat_... \
SITE_URL=https://blog.example.com \
bun run start
```

生产环境下必须显式设置 `STUDIO_AUTH`：公网部署用 `github`（需走 HTTPS）；仅在受信任内网使用时可设为 `off`。完整环境变量见 [`.env.example`](.env.example)。

---

## 技术栈

- **Site**：Astro 7、Tailwind CSS 4、Pagefind、KaTeX、beautiful-mermaid、speed-highlight、Satori
- **Studio**：React 19、TanStack Router & Query、ProseMirror、Radix UI、Motion、Hono、Drizzle ORM
- **Runtime & Deploy**：Bun、Cloudflare Workers & D1、GitHub Actions

## Credits

- 终端视觉风格灵感参考 [multiterm-astro](https://github.com/stelcodes/multiterm-astro)（MIT）。
