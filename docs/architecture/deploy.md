# 部署 action

| 字段 | 值 |
| --- | --- |
| **状态** | `Experimental`（还没有在真实的 Cloudflare 账户上跑过） |
| **对应源码** | `action.yml`, `deploy/`, `examples/deploy.yml`, `.github/workflows/` |
| **最后更新** | `2026-12-13`（`Base Commit: efba08a`） |
| **相关文档** | [Design 05](../designs/05-public-code-private-content/README.md) · [ADR-0002](../designs/adrs/ADR-0002-public-code-private-content.md) |

> 本仓库只放代码，内容放在作者自己的（通常是私有的）**内容仓库**里。内容仓库只需要一个引用本仓库 action 的 workflow 文件和若干 Secrets，每次 push 就由这个 action 把阅读端和 studio 构建好、部署到 Cloudflare。所有配置都从内容仓库的 Secrets / Variables 推导出来，Cloudflare 后台不需要手动设置任何东西。

## 1. 职责与边界

- **负责**：
  - 读取配置，推导名字和地址，判断启用哪些部分。
  - 构建阅读端；需要时构建 studio。
  - 准备 Cloudflare 资源：查找或创建 D1、应用迁移、生成 wrangler 配置、上传 Worker 密钥。
  - 部署两端，并在运行摘要里写出结果和还缺的配置。
- **不负责**：
  - 内容的读写和校验：由 `packages/content` 负责，构建时校验失败会让部署失败。
  - 创建 GitHub OAuth App、fine-grained token、Cloudflare API token：平台不提供 API，由作者手动创建，运行摘要会给出要填的值。
  - 本仓库自己的发布：由 `release.yml` 负责，见 §3.3。
- **依赖方向**：`deploy/` 不引入任何工作区包（`test/architecture.test.ts` 检查），只调用各应用的构建脚本和 wrangler。

## 2. 核心概念

| 概念 | 说明 | 在哪里 |
| --- | --- | --- |
| 内容仓库（实例） | 有 `content/`（可以没有）和 `.github/workflows/deploy.yml` 的仓库 | 作者的 GitHub |
| 实例名 | `INSTANCE_NAME`，没有就用内容仓库名（转成小写，只保留字母、数字和连字符） | 推导 |
| 计划（plan） | 这一次部署什么、部署到哪、缺什么：`deploy/src/plan.ts` 的纯函数 | 内存，每一步重新推导 |
| 运行摘要 | 给作者看的部署结果和启用指引 | `$GITHUB_STEP_SUMMARY` |
| 生成的 wrangler 配置 | `apps/site/wrangler.deploy.json`、`apps/studio/wrangler.deploy.json`，不提交 | runner 上的临时文件 |

名字和地址的推导：

| 项目 | 规则 |
| --- | --- |
| 阅读端 Worker | `<实例名>-site` |
| studio Worker 和 D1 | `<实例名>-studio` |
| 地址 | 设了 `SITE_DOMAIN` / `STUDIO_DOMAIN` 就是 `https://<域名>`（同时关掉 workers.dev 地址）；否则 `https://<Worker 名>.<账户子域名>.workers.dev` |
| 允许登录 studio 的账号 | `STUDIO_GITHUB_USER_ID`；没设且内容仓库属于个人时，取仓库主人的数字 ID |
| studio 读写的仓库和分支 | 内容仓库本身和它的默认分支 |

配置项的完整列表和用途见 [README](../../README.md#部署一个实例)。同一个名字放在 Secrets 或 Variables 里都能读到；同名时以 Secrets 为准。

## 3. 运行流程

```mermaid
flowchart TD
  A[检出内容仓库] --> B[安装依赖<br/>在 action 自己的目录]
  B --> C[plan：推导计划，写摘要<br/>有问题就在这里失败]
  C --> D[构建阅读端<br/>CONTENT_ROOT、SITE_URL 来自 plan]
  D --> F{studio 启用?}
  F -- 是 --> G[构建 studio 客户端]
  F -- 否 --> H
  G --> H[deploy：部署阅读端<br/>启用时：D1 → 迁移 → 部署 studio 并上传密钥]
  H --> I[重写摘要：已部署 / 失败]
```

### 3.1 主流程

1. **plan**（`bun deploy/src/main.ts plan`）：读取 Secrets 和 Variables，向 Cloudflare 查询账户的 workers.dev 子域名，推导计划，写运行摘要。计划里有问题（缺少 Cloudflare 配置、实例名不合法、没有子域名也没有域名、组织仓库没有指定账号）就在这里失败，此时还没有构建或改动任何东西。没问题就把 `SITE_URL`、`CONTENT_ROOT`（设置了的话还有 `SITE_ANALYTICS_TOKEN`）写进 `$GITHUB_ENV`，供后面的构建步骤使用。
2. **构建**：构建阅读端（内容不合法、加密文章没有密码、内容格式太新、公开仓库里有私密文章都会让构建失败；仓库是否私有来自事件里的 `github.event.repository.private`）；studio 启用时再构建它的客户端。实例上不跑测试：`test:dist` 只在本仓库的 CI 里、对示例内容运行，它守的是代码，有些规则（比如按行比对加密文章的文字）只有在内容已知时才不会误报。
3. **deploy**（`bun deploy/src/main.ts deploy`）：重新推导同一份计划，然后：
   - 生成阅读端的 wrangler 配置，执行 `wrangler deploy`。
   - studio 启用时：按名字查找 D1，没有就创建；生成 studio 的配置（D1 id、变量、域名路由）；先 `d1 migrations apply`，再 `wrangler deploy --secrets-file` 一起上传代码和密钥；最后检查 `STUDIO_CONTENT_TOKEN` 能否访问内容仓库。
   - 不管成功还是失败，都重写运行摘要。

### 3.2 部分启用

| 配置了什么 | 部署什么 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | 阅读端 |
| 再加 `STUDIO_OAUTH_CLIENT_ID`、`STUDIO_OAUTH_CLIENT_SECRET`、`STUDIO_CONTENT_TOKEN` | 阅读端和 studio |
| 再加 S3 的 3 个变量和 2 个 secret | studio 能上传图片 |
| `ENCRYPTION_GROUPS` | 加密文章能构建（有加密文章却没有密码时构建失败） |
| 变量 `SITE_ANALYTICS_TOKEN` | 阅读端每页加载 Cloudflare Web Analytics（token 在 Cloudflare 后台 Web Analytics 里添加站点后得到） |

studio 的配置只齐了一部分时，studio 不部署，摘要里列出缺的名字，运行本身不算失败。studio 在 Workers 上必须用 GitHub 登录，入口会拒绝 `STUDIO_AUTH=off`。

### 3.3 本仓库的 CI 和发布

- `ci.yml`：先跑 `bun run check`（示例内容，加密文章用公开的示例密码）；通过以后，再用 `uses: ./` 以演练模式（`dry-run`）对一个空实例（`deploy/fixtures/empty`）跑一遍 action：会构建、生成配置，但不访问 Cloudflare 和 GitHub，结果只打印在日志里，不写运行摘要，免得看起来像真的部署过。两项都不需要任何 secret。
- `release.yml`：push `vX.Y.Z` tag 时，确认这个 commit 在 main 上并且 CI 通过，按提交标签生成 release 说明，创建 Release，再把 `vX` 和 `latest` 移到这个版本（只往前移，给旧大版本发修复时不会回退）。

## 4. 关键约束

1. **配置只有一个来源**：生成的 wrangler 配置里 `keep_vars` 是关的，在 Cloudflare 后台手改的值下次部署会被覆盖。
2. **密钥不进配置文件**：secret 只写进 runner 临时目录里的 secrets 文件（权限 600），部署后立即删除；`wrangler.test.ts` 检查生成的配置里没有任何 secret 的值。
3. **代码和部署逻辑同一版本**：composite action 被引用时，runner 把整个仓库在该版本的代码放到 `github.action_path`，构建用的就是这份代码。
4. **studio 不会裸奔**：只有登录所需的 3 个 secret 都在时才部署，Workers 入口也会拒绝 `STUDIO_AUTH=off`。
5. **wrangler 版本固定**（`deploy/src/wrangler.ts` 的 `WRANGLER`），升级时一起改 `COMPATIBILITY_DATE` 并跑一次真实部署。

## 5. 并发、失败与恢复

- **并发**：调用方的 workflow 用 `concurrency: deploy`、不取消正在进行的运行，部署按 push 的顺序排队。
- **失败**：plan 失败时什么都没改；构建或检查失败时线上保持上一个版本；阅读端部署成功、studio 失败时，摘要里会分别标出。
- **幂等**：D1 按名字复用，迁移只追加，重复运行结果不变。

## 6. 已知限制

- 还没有在真实的 Cloudflare 账户和 GitHub 上跑过：workers.dev 子域名接口在没开通时的返回、自定义域名需要的 token 权限，都还要在第一次真实部署时核对。
- 版本号还没有传给阅读端和 studio 显示。
