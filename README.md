# astro-blog

一个终端风格的静态博客，加上一个在线编辑器（studio）。本仓库只放代码；每个博客的内容放在自己的**内容仓库**里，可以是私有的。内容仓库只需要一个 workflow 文件和几个 Secrets，就能把阅读端和 studio 部署到 Cloudflare。

```
内容仓库（私有）：content/ + .github/workflows/deploy.yml
   │  push（在 studio 里发布 = 一次 commit）
   ▼
本仓库的部署 action ──构建、部署──▶ Cloudflare：阅读端 Worker、studio Worker + D1
                                      studio ──图片──▶ S3（可选）
```

文档从 [`docs/README.md`](docs/README.md) 开始看。整体设计见 [Design 01](docs/designs/01-astro-blog/README.md)，内容仓库和部署见 [Design 05](docs/designs/05-public-code-private-content/README.md) 和 [部署 action](docs/architecture/deploy.md)，开发规范见 [`AGENTS.md`](AGENTS.md)。

## 部署一个实例

### 1. 建内容仓库

新建一个仓库（私有也可以，空的也可以），把 [`examples/deploy.yml`](examples/deploy.yml) 复制到 `.github/workflows/deploy.yml`，把里面的 `<owner>/<repo>` 换成本仓库。内容不用准备：没有 `content/` 时，站点用默认设置构建，之后在 studio 里写。

`uses:` 后面的版本：

| 写法 | 效果 |
| --- | --- |
| `@latest`（默认） | 总是用最新的 release，下一次部署时生效 |
| `@v1` | 用 1.x 里最新的版本，不会自动跨大版本 |
| `@v1.2.3`，再加 [`examples/dependabot.yml`](examples/dependabot.yml) | 版本完全固定；有新版本时 Dependabot 开 PR，合并即升级，revert 即回退 |

### 2. 配置 Secrets 和 Variables

在内容仓库的 Settings → Secrets and variables → Actions 里设置。每次运行的摘要都会列出已启用的部分和还缺的配置，按提示补就行。

| 名字 | 放在 | 什么时候需要 | 说明 |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secret | 必需 | 权限：Account → Workers Scripts 编辑、D1 编辑、Account Settings 读取；用自定义域名时再加 Zone → Workers Routes 编辑 |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | 必需 | |
| `ENCRYPTION_GROUPS` | Secret | 有加密文章时 | 例如 `{"friends": ["……"]}`，每个密码至少 12 个字符 |
| `STUDIO_OAUTH_CLIENT_ID`、`STUDIO_OAUTH_CLIENT_SECRET` | Secret | 启用 studio | GitHub OAuth App；回调地址见运行摘要 |
| `STUDIO_CONTENT_TOKEN` | Secret | 启用 studio | fine-grained token：只选这个内容仓库，Contents 读写、Actions 只读 |
| `S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY` | Secret | 上传图片 | |
| `S3_ENDPOINT`、`S3_BUCKET`、`MEDIA_BASE_URL` | Variable | 上传图片 | 任意 S3 兼容服务；对象要能公开读取，`MEDIA_BASE_URL` 是它们的公开地址前缀。可选 `S3_REGION`、`S3_PREFIX` |
| `SITE_DOMAIN`、`STUDIO_DOMAIN` | Variable | 可选 | 只写域名（如 `blog.example.com`），域名要托管在同一个 Cloudflare 账户；不设就用 workers.dev 地址 |
| `INSTANCE_NAME` | Variable | 可选 | Worker 和 D1 的名字前缀，默认是内容仓库名 |
| `STUDIO_GITHUB_USER_ID` | Variable | 内容仓库属于组织时 | 允许登录 studio 的账号的数字 ID（`https://api.github.com/users/<用户名>` 的 `id`）；个人仓库默认就是仓库主人 |

这些都**不需要**设置，由 action 自动推导：站点和 studio 的地址、Worker 和 D1 的名字、studio 读写的仓库和分支、允许登录的账号（个人仓库）。

### 3. 推送

push 到默认分支（或者在 Actions 页面手动运行 Deploy）。第一次运行：

- 只配了 Cloudflare：部署阅读端，摘要里给出 studio 的地址，以及 OAuth App 应该填的 Homepage URL 和回调地址。
- 建好 OAuth App 和 token、补上 3 个 secret 后再运行一次：studio 也部署好，用 GitHub 登录即可开始写。
- 之后在 studio 里每次发布都是一次 commit，会自动触发部署。

做不成自动的只有：Cloudflare API token、GitHub OAuth App、fine-grained token（平台不提供创建它们的 API），以及从没用过 Workers 的账户要在 Cloudflare 后台的 Workers & Pages 里开通一次 workers.dev 子域名（或者直接用自定义域名）。

## 本地开发

```bash
bun install

# 阅读端开发服务器：改了内容刷新即可看到。加密文章的密码是 dev-password-only，搜索只在构建后可用。
bun run dev

# studio：API 在 :4322，界面在 :5173，不需要登录。默认直接读写内容目录下的 content/。
bun run studio
```

默认用的是 `examples/` 里的示例内容。要用自己的内容，把内容仓库克隆到旁边，在本仓库根目录建一个 `.env`（不会被提交），写一行 `CONTENT_ROOT=../<内容仓库>`。`bun run dev` 和 `bun run studio` 都会读它；相对路径从本仓库根目录算起。其他可选项见 [`.env.example`](.env.example)。

```bash
# 构建并预览阅读端（加密文章需要密码）
ENCRYPTION_GROUPS='{"friends":["一个足够长的密码"]}' bun run build
bun run --filter @blog/site preview
```

在 Tailscale 上访问：给命令加上 `HOST=<本机 Tailscale IP>`；如果要用 MagicDNS 名字访问，再加上 `ALLOWED_HOSTS=<机器名>,<机器名>.<tailnet>.ts.net`。

### 自己托管 studio

不想用 Cloudflare 的话，studio 也可以在 Bun 上运行（SQLite 数据库，内容通过 GitHub API 读写，或者直接读写本地目录）：

```bash
cd apps/studio
bun run build
HOST=127.0.0.1 \
STUDIO_AUTH=github STUDIO_PUBLIC_URL=https://studio.example.com STUDIO_GITHUB_USER_ID=12345678 \
STUDIO_OAUTH_CLIENT_ID=... STUDIO_OAUTH_CLIENT_SECRET=... \
CONTENT_STORE=github CONTENT_REPO=owner/my-blog-content STUDIO_CONTENT_TOKEN=github_pat_... \
SITE_URL=https://blog.example.com \
bun run start
```

生产模式下必须用 `STUDIO_AUTH` 明确选择登录方式：`github`（只允许一个账号，放到公网时必须用这种，并且要走 HTTPS），或者 `off`（不登录，只能在受信任的网络里用，比如 Tailscale）。会话 30 天不用就过期，每次使用都会续期，从登录算起最长 90 天。

## 发布本仓库的新版本

在 main 上一个 CI 已经通过的 commit 上打 `vX.Y.Z` tag 并 push。`release.yml` 会创建 Release（说明按提交标签分组），并把 `vX` 和 `latest` 移到这个版本。

- **大版本**：内容仓库需要动手，比如 secret 改名、新增必需配置。
- **小版本**：新功能；内容格式的变化。
- **补丁**：修复。

## 检查

```bash
bun run check   # 格式、lint、类型、单测、构建、构建产物检查（与 CI 相同，用示例内容）
bun run e2e     # 用 obscura 驱动的浏览器测试
```

CI 还会以演练模式对一个空实例跑一遍部署 action，不访问 Cloudflare。
