# astro-blog

一个终端风格的静态博客，加上一个只在 Tailscale 内网里用的编辑器（studio）。文档从 [`docs/README.md`](docs/README.md) 开始看，整体设计见 [`docs/designs/01-astro-blog`](docs/designs/01-astro-blog/README.md)，开发规范（分层、代码风格、测试、提交）见 [`AGENTS.md`](AGENTS.md)。

```
studio（Tailscale 内网） ──发布＝一次 commit──▶ GitHub 私有仓库 ──CI──▶ 静态站点
        └──图片──▶ S3
```

## 本地运行

```bash
bun install

# 阅读端开发服务器：改了 content/ 刷新即可看到。加密文章的密码是 dev-password-only，搜索只在构建后可用。
bun run dev

# studio：API 在 :4322，界面在 :5173。默认直接读写本仓库的 content/。
bun run studio

# 构建并预览阅读端（加密文章需要密码）
ENCRYPTION_GROUPS='{"friends":["一个足够长的密码"]}' bun run build
bun run --filter @blog/site preview
```

在 Tailscale 上访问：给命令加上 `HOST=<本机 Tailscale IP>`；如果要用 MagicDNS 名字访问，再加上 `ALLOWED_HOSTS=<机器名>,<机器名>.<tailnet>.ts.net`。

## 部署 studio

生产模式下必须用 `STUDIO_AUTH` 明确选择登录方式，不配就拒绝启动：

- `STUDIO_AUTH=github`：用 GitHub 登录，只允许一个账号。放到公网时必须用这种方式，并且要走 HTTPS。
- `STUDIO_AUTH=off`：不登录，界面顶部会一直显示警告。只能在受信任的网络里用，比如 Tailscale。

```bash
cd apps/studio
bun run build
HOST=127.0.0.1 \
STUDIO_AUTH=github STUDIO_PUBLIC_URL=https://studio.example.com STUDIO_GITHUB_USER_ID=12345678 \
GITHUB_OAUTH_CLIENT_ID=... GITHUB_OAUTH_CLIENT_SECRET=... \
CONTENT_STORE=github GITHUB_REPO=owner/astro-blog GITHUB_TOKEN=github_pat_... \
S3_ENDPOINT=... S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... MEDIA_BASE_URL=... \
bun run start
```

- **GitHub 登录**：
  - 在 GitHub 的 Settings → Developer settings → OAuth Apps 里新建一个 OAuth App，回调地址（Authorization callback URL）填 `STUDIO_PUBLIC_URL` 加上 `/api/auth/callback`。
  - `STUDIO_GITHUB_USER_ID` 是允许登录的账号的**数字 ID**，可以从 `https://api.github.com/users/<用户名>` 的 `id` 字段查到。用数字 ID 而不是用户名，是因为用户名可以改，改掉之后别人就能注册走原来的名字。
  - 会话 30 天不用就过期，期间每次使用都会续期，但从登录算起最长 90 天。侧边栏可以退出登录，也可以让所有设备上的登录都失效。
- **公网地址**：`STUDIO_PUBLIC_URL` 可以是 Tailscale Funnel、Cloudflare Tunnel 或者反向代理提供的 HTTPS 地址。用 `https` 时，cookie 会带上 `Secure`，响应会带上 HSTS。
- **GitHub token**：使用 fine-grained token，只授权这一个仓库，权限给 Contents 读写和 Actions 只读。
- **S3**：存储桶里的对象需要能公开读取，`MEDIA_BASE_URL` 填对象的公开地址前缀。上传由 studio 服务端完成，所以存储桶不需要配置 CORS。
- **可选的环境变量**：完整列表见 `.env.example`。

## 发布和构建

- **发布即提交**：在 studio 里发布文章、随记，或者修改设置，都会在 `main` 分支上产生一个 `content:` 开头的 commit，CI（`.github/workflows/ci.yml`）随之运行。
- **CI**：
  - 每次 push 到 `main`、每个 PR 都会跑 `bun run check`：格式、lint、类型检查、单测、构建、构建产物检查。e2e 需要 obscura，只在本地跑。
  - push 到 `main` 时，如果阅读端会受影响的文件有改动（`apps/site/`、`content/`、`packages/`、依赖、工作流本身），检查通过后会把**刚刚检查过的那份构建产物**部署到 Cloudflare。只改了 studio、文档或测试，就不部署。studio 不由 CI 部署。
- **Cloudflare**：阅读端是一个只托管静态文件的 Worker（`apps/site/wrangler.jsonc`，Workers Static Assets）。第一次部署后，在 Cloudflare 后台给这个 Worker 绑定域名；绑定之前，它在 `*.workers.dev` 上可以访问。`content/site.json` 里的 `url` 要改成正式域名，canonical、站点地图、RSS 都会用它。
- **仓库 Secrets**：
  - `ENCRYPTION_GROUPS`：加密文章的密码，例如 `{"friends": ["……"]}`，每个至少 12 个字符。
  - `CLOUDFLARE_API_TOKEN`：权限要有 Account → Workers Scripts → Edit。
  - `CLOUDFLARE_ACCOUNT_ID`。

## 检查

```bash
bun run check   # 格式、lint、类型、单测、构建、构建产物检查（与 CI 相同）
bun run e2e     # 用 obscura 驱动的浏览器测试
```

`content/` 里现在是示例内容，可以在 studio 里删除。
