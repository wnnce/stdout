# Design 05：代码公开、内容私有，一个 workflow 文件拉起整套博客

| 字段 | 值 |
| --- | --- |
| **Status** | `Implemented` |
| **Target Module** | 仓库根目录（新增 `action.yml`、`deploy/`、`examples/`）、`.github/workflows/`、`packages/content`、`apps/site`、`apps/studio/src/server/platform/config.ts`、`apps/studio/src/server/worker.ts` |
| **Base Commit** | `238e06764d777230024f956b801ded5f39532e17` |
| **Created** | `2026-12-07` |
| **Updated** | `2026-12-07` |
| **Related ADRs** | [ADR-0002](../adrs/ADR-0002-public-code-private-content.md) |

## 1. 背景与思路

现在代码和内容放在同一个私有仓库里。想把阅读端和编辑器开源，就必须把内容拆出去：`content/` 里存的是加密文章的**明文**（构建时才加密），历史里还有删掉的文章和旧版本。

作者的目标比"拆仓库"更进一步：

> 私有仓库哪怕是空的，只要放一个引用本仓库的 workflow 文件，再配好必需的 Secrets，推上去就能部署、拉起整套博客，不需要其他操作。

结论：**能做到。** 第一次推送就能拉起阅读端；studio 再多配 3 个 secret 即可。有几项一次性的准备工作做不成自动的：在 Cloudflare 建 API token，在 GitHub 建 OAuth App 和 fine-grained token，原因是这两家都不提供创建这些东西的 API。但它们都属于"配置 Secrets"这一步，workflow 会在运行摘要里明确告诉你还差什么、回调地址填什么。

整体思路是**公开仓库是一个"发行版"，私有仓库是一个"实例"**：

```mermaid
flowchart LR
  subgraph pub[公开仓库：代码]
    action[action.yml<br/>部署 action]
    code[apps/ packages/ deploy/]
    ex[examples/content<br/>示例内容和测试数据]
  end
  subgraph priv[私有仓库：实例]
    wf[.github/workflows/deploy.yml<br/>十几行，引用 action]
    content[content/<br/>可以没有]
    secrets[(Secrets / Variables)]
  end
  wf -- uses --> action
  action -- 构建阅读端和 studio --> cf[Cloudflare<br/>阅读端 Worker + studio Worker + D1]
  studio[studio] -- 发布 = 一次 commit --> content
  content -- push 触发 --> wf
```

现在没有真实内容，Cloudflare 部署也还没真正跑过，所以本设计**不考虑兼容旧结构**，围绕这个能力重写部署、配置和内容加载三部分。

## 2. 目标与非目标

- **目标**：
  - 私有仓库的最小形态是**一个 workflow 文件**（`content/` 可以完全不存在），加上 Secrets。
  - 只配 Cloudflare 的两个 secret，第一次运行就把阅读端部署到 `*.workers.dev`，内容为空时站点照样能正常构建和访问。
  - 再配 3 个 secret，studio 也自动部署好；需要的资源（Worker、D1 数据库和它的迁移、Worker 上的变量和密钥）全部由 workflow 创建和更新，**不进 Cloudflare 后台**。
  - 所有配置只在一个地方：私有仓库的 Secrets / Variables。
  - 公开仓库按 release 发布。私有仓库可以自动跟随，也可以固定版本；升级不需要手动迁移内容，降级会明确失败，不会悄悄丢数据。
  - 公开仓库的 CI 不需要任何 secret，fork 的人能直接跑通。
- **非目标**：
  - 部署到 Cloudflare 以外的平台。`main.ts`（Bun）继续用于本地开发和愿意自己托管的人，但不提供它的自动部署。
  - 自动创建 GitHub OAuth App、fine-grained token、Cloudflare API token（平台不提供 API）。
  - 多个实例共用一个 studio、多作者。

## 3. 设计方案

### 3.1 私有仓库里只有什么

```yaml
# 私有仓库 .github/workflows/deploy.yml（从 examples/deploy.yml 复制，不需要修改）
name: Deploy
on:
  push:
    branches: [main] # studio 发布 = 一次 push
  workflow_dispatch: # 手动重新部署，或公开仓库更新后触发
permissions:
  contents: read
concurrency:
  group: deploy
  cancel-in-progress: false
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: <owner>/<repo>@v1 # 版本的写法见 §3.5
        with:
          secrets: ${{ toJSON(secrets) }}
          vars: ${{ toJSON(vars) }}
```

- **为什么用 composite action（根目录的 `action.yml`），不用可复用 workflow**：可复用 workflow 拿不到"自己所在的仓库和版本"，GitHub 的 `github` 上下文总是指向调用方。这样拉取代码时只能把仓库名和版本写死，或者靠读 OIDC token 绕过去。composite action 被引用时，runner 会把**整个公开仓库在该版本的代码**下载到 `github.action_path`，代码和部署逻辑天然是同一个版本。
- **为什么传 `toJSON(secrets)`**：以后新增配置项时，调用方文件不用跟着改。action 只认识它定义过的名字，其余的忽略。所有值都在 GitHub 的日志打码范围内。介意把全部 secret 交给 action 的话，也可以在调用方逐个列出，action 两种都接受。
- **版本**：公开仓库按 release 发布。私有仓库可以跟随大版本，也可以固定到某个版本、通过 Dependabot 升级，见 §3.5。

### 3.2 部署流程

action 内部按顺序执行下面这些步骤，任何一步失败都会让整次运行失败，线上保持上一个版本：

```mermaid
flowchart TD
  A[检出私有仓库的内容] --> B[读取配置：secrets + vars + 推导值<br/>校验，算出启用哪些部分]
  B --> C[安装依赖<br/>bun install --frozen-lockfile，在 action_path 下]
  C --> D[构建阅读端<br/>CONTENT_ROOT=私有仓库，恢复 OG 缓存]
  D --> E[检查构建产物 test:dist]
  E --> F[部署阅读端 Worker]
  F --> G{studio 配置齐全?}
  G -- 否 --> S[写运行摘要：已启用 / 还差什么]
  G -- 是 --> H[确保 D1 存在 → 应用迁移]
  H --> I[生成 wrangler 配置 → 部署 studio Worker<br/>同时上传 Worker 密钥]
  I --> S
```

- **每次都部署两端**：不再按 diff 判断谁受影响（现在 `ci.yml` 里的 "Detect changes" 删掉）。studio 的部署和迁移都是幂等的，多花约半分钟，换来的是流程简单，代码更新也不会漏部署。
- **wrangler 配置在部署时生成**，仓库里不再提交 `apps/*/wrangler.jsonc`。生成器知道 Worker 名字、D1 的 id、自定义域名、变量，`keep_vars` 关掉：GitHub 是唯一的配置来源，后台手改的值下次部署会被覆盖。
- **Worker 密钥**随部署一起上传（`wrangler deploy --secrets-file`，文件写在 runner 的临时目录，用完删除）。
- **D1**：部署脚本先通过 Cloudflare API 按名字查数据库，没有就创建，再把 id 写进生成的配置，然后 `d1 migrations apply`。wrangler 4.45 起有自动创建资源的功能（配置里不写 id），但目前还是 beta、参数名也在变，而且它在 `deploy` 时才创建，迁移又必须在部署之前跑，所以不依赖它。
- **运行摘要**（`$GITHUB_STEP_SUMMARY`）是这个设计里最重要的易用性部分。每次运行都写出：阅读端地址、studio 地址、启用了哪些部分；每个没启用的部分缺哪几个 secret；OAuth App 的回调地址应该填什么（直接给出完整地址）。

### 3.3 配置：名字、来源和推导

一个设置在所有地方只用**一个名字**：GitHub Secrets/Variables、Worker、本地 `.env` 都一样。GitHub 不允许 secret 以 `GITHUB_` 开头，所以 studio 现在的 `GITHUB_TOKEN`、`GITHUB_OAUTH_CLIENT_*` 要改名。

**Secrets**

| 名字 | 什么时候需要 | 用途 |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | 必需 | 部署。权限：Workers Scripts 编辑、D1 编辑、读取 workers.dev 子域名；用自定义域名时还要 Zone 的 Workers Routes 编辑（实现时核对最小权限） |
| `CLOUDFLARE_ACCOUNT_ID` | 必需 | |
| `ENCRYPTION_GROUPS` | 有加密文章时 | 和现在一样。文章用到的组没有密码时，构建失败并指出是哪篇 |
| `STUDIO_OAUTH_CLIENT_ID`、`STUDIO_OAUTH_CLIENT_SECRET` | 启用 studio | GitHub OAuth App，回调地址见运行摘要 |
| `STUDIO_CONTENT_TOKEN` | 启用 studio | fine-grained token，只授权这个私有仓库：Contents 读写、Actions 只读 |
| `S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY` | 上传图片 | |

**Variables（都是可选的）**

| 名字 | 默认值 |
| --- | --- |
| `SITE_DOMAIN`、`STUDIO_DOMAIN` | 不设：用 `<名字>.<账户子域名>.workers.dev`。设了：生成 `custom_domain` 路由，wrangler 部署时自动绑定（域名要在这个 Cloudflare 账户里） |
| `INSTANCE_NAME` | 私有仓库名。Worker 叫 `<名字>-site`、`<名字>-studio`，D1 叫 `<名字>-studio` |
| `STUDIO_GITHUB_USER_ID` | 私有仓库属于个人账户时取 `github.repository_owner_id`；属于组织时必须设置 |
| `S3_ENDPOINT`、`S3_BUCKET`、`S3_REGION`、`S3_PREFIX`、`MEDIA_BASE_URL` | 不设就不能上传图片 |

**自动推导、不需要配置的**：内容仓库和分支（`github.repository`、默认分支）、阅读端和 studio 的公开地址（域名，或者通过 API 查到的 workers.dev 子域名）、允许登录的账号、Worker 和 D1 的名字。

**启用规则**：Cloudflare 两项齐全时部署阅读端；studio 的三项都齐全时才部署 studio。在公网上，studio 永远不会以 `STUDIO_AUTH=off` 部署：Workers 入口不再接受这个值。只配了一部分时，那一部分跳过不部署，摘要里写明缺哪几个，运行本身不算失败；必需项缺失才算失败。

### 3.4 空内容也能构建：内容文件全部可选

要求"空仓库能拉起"，所以 `content/` 下的每个文件都必须可以不存在：

| 文件 | 不存在时 |
| --- | --- |
| `site.json` | 全部取默认值。`title` 默认是实例名，`timezone` 默认 `UTC`，其余字段已有默认值 |
| `links.json`、`notices.json`、`pages/about.json` | 已经是可选的，不变 |
| `posts/`、`notes/` | 已经是可选的；各列表页、RSS、站点地图、搜索和热力图要确认空数据时能正常显示（见 §4） |

**`url` 移出 `site.json`。** 站点的地址是"部署到哪里"，不是内容。它改由部署时推导出的 `SITE_URL` 提供：阅读端用于 canonical、站点地图、RSS，studio 用于预览里的文章链接。

- 本地开发默认用 `http://localhost:4321`。
- 加密的组盐现在由 `site.url` 派生（`lib/encrypt.ts`），换成 `SITE_URL` 以后行为不变：换域名时读者需要重新输入密码，和现在一样。

studio 这边：`SettingsService` 读不到 `site.json` 时不再报 `SITE_NOT_FOUND`，而是返回默认值，第一次保存时创建文件。随记的文件路径依赖 `timezone`，所以设置页在**还没有任何随记**时要提示先确认时区。

### 3.5 版本、发布和内容格式

#### 发布

公开仓库按 release 发布，版本号是 `vX.Y.Z`。版本号的含义**以实例为准**，也就是看私有仓库要不要动手：

| 升哪一位 | 什么情况 | 私有仓库要做什么 |
| --- | --- | --- |
| 大版本 `X` | 需要实例手动操作：secret 改名、新增必需配置、去掉某个功能 | 按 release 说明操作，再改 `uses:` 的版本 |
| 小版本 `Y` | 新功能；内容格式变化（§下文"内容格式"） | 无 |
| 补丁 `Z` | 修复 | 无 |

发布流程：

- 在 main 上一个 CI 已经通过的 commit 上打 `vX.Y.Z` tag 并 push。
- `release.yml` 先确认这个 commit 的检查是绿的，再创建 GitHub Release，并把移动的大版本 tag `vX` 指向它。
- release 说明按 commit 标签分组生成：`feat` 是新功能，`fix` 是修复，大版本还要手写"升级须知"。现有的 `label: title` 提交格式正好能直接用。
- 部署时把版本号传给两端：阅读端写进 `<meta name="generator">`，studio 的状态页显示当前版本。

#### 私有仓库怎么引用

| 写法 | 效果 | 适合 |
| --- | --- | --- |
| `@v1`（默认，`examples/deploy.yml` 用这个） | 自动用上 1.x 的最新版：修复和新功能都在下一次部署时生效，不需要任何操作 | 大多数情况 |
| `@v1.4.2`，再加 Dependabot | 版本完全固定。公开仓库发新版本时，Dependabot 会在私有仓库开一个 PR，合并以后就部署新版本，想回退时把 PR revert 掉就行 | 想自己掌握什么时候升级 |
| `@main` | 用最新的代码，可能包含还没发布的改动 | 作者自己试新功能 |

- `examples/` 里会提供 `dependabot.yml`（`package-ecosystem: github-actions`），想固定版本时复制到私有仓库的 `.github/` 下。
- 代码升级在**下一次部署**时生效，触发方式有三种：在 studio 里发布任何东西、在私有仓库的 Actions 页面点 "Run workflow"、合并 Dependabot 的 PR。
- 不再做"公开仓库主动触发私有仓库部署"：有了 release 以后，作者自己的实例也可以用 Dependabot，不需要额外的跨仓库 token。

#### 内容格式

阅读端和 studio 总是由**同一个版本**的 action 部署，所以同一个实例里，读内容和写内容的代码版本总是一致的。剩下要处理的是两种跨版本的情况：

- **升级（新代码读旧内容）**：必须透明，不需要手动迁移。
  - 加字段：必须带 `.default()`。
  - 删字段：zod 会丢掉不认识的字段，下次保存时自然消失。
  - 改名、改结构：在 `packages/content` 里写一个按版本执行的升级函数，**读取时**在内存里升级（阅读端和 studio 共用），studio 保存时写出新格式。文件不需要批量改写。
- **降级（旧代码读新内容）**：固定版本以后就可能出现，比如把 `@v1.5.0` 退回 `@v1.4.2`。这时旧版 studio 读到不认识的字段会**悄悄丢掉**，保存时数据就没了。所以降级必须**明确失败**，不能悄悄继续：
  - `packages/content` 里有一个整数 `CONTENT_FORMAT`，schema 每变一次就加 1，并且至少发一个小版本。
  - 内容仓库里有 `content/format.json`（`{ "format": N }`）。studio 每次发布时，如果它小于当前代码的 `CONTENT_FORMAT`，就在同一次提交里把它改成当前值。文件不存在等于 0，所以空仓库没有问题。
  - 阅读端构建和 studio 启动时，如果内容的格式比代码支持的新，就拒绝继续，并提示"内容格式 N 需要 vX.Y 或更新的版本"。部署因此失败，线上保持原样。
- **测试数据**：`examples/` 里保留每一版格式的样例，新代码必须都能读。

### 3.6 公开仓库的样子

```text
action.yml                 部署 action 的入口（composite）
deploy/                    部署脚本（TypeScript，Bun 运行）：读配置、推导、查/建 D1、
                           生成 wrangler 配置、写运行摘要。有自己的 config.ts 和单测
examples/
  content/                 示例内容：单测、构建产物检查、e2e 的测试数据，也是新实例的参考
  deploy.yml               私有仓库要复制的那个 workflow 文件
  dependabot.yml           想固定版本时复制到私有仓库，用来自动开升级 PR
apps/ packages/ test/ e2e/ 基本不变
.github/workflows/ci.yml   只跑 bun run check（加上 action 的"演练模式"，见下），不部署
.github/workflows/release.yml  打 tag 后发 release、移动大版本 tag（§3.5）
```

- **`CONTENT_ROOT`** 在阅读端、studio、测试里统一使用，默认指向 `examples/`。studio 的 `LOCAL_ROOT` 改名为 `CONTENT_ROOT`。
- **本地开发**：把私有仓库克隆到旁边，在仓库根目录不提交的 `.env` 里写一行 `CONTENT_ROOT=../<私有仓库>`。之后 `bun run dev` 和 `bun run studio` 用的都是真实内容。Bun 和 Astro 怎样读取根目录的 `.env` 要在实现时确认，必要时由 `lib/env.ts` 和 `config.ts` 自己读。
- **CI 不需要 secret**：示例内容里加密文章的密码写在公开的 workflow 里，e2e 现在就是这么做的。
- **演练模式**：公开仓库的 CI 用 `uses: ./` 以 `dry-run` 跑一次 action，用的是示例内容和一组假配置。它会校验配置解析、生成 wrangler 配置、构建，但不调用 Cloudflare。这样 action 本身也被 CI 覆盖。
- **开源前要做的**：正式扫描一次历史里的密钥（例如 gitleaks；之前只用关键词搜过，没有发现问题），加 LICENSE，注明终端风格参考了 multiterm-astro（MIT）。还要注意，提交记录里的作者邮箱会随仓库一起公开。

### 3.7 取舍和备选方案

| 问题 | 选择 | 备选和放弃的原因 |
| --- | --- | --- |
| 构建在哪个仓库跑 | 私有仓库 | 在公开仓库拉私有内容构建：Actions 日志和构建产物都公开；studio 读 `GITHUB_REPO` 的运行记录来显示部署状态，会变成空的 |
| 怎么引用代码 | composite action | 可复用 workflow：拿不到自己的版本号（§3.1）。git submodule：别人克隆不下来，每次升级要改指针 |
| studio 的登录和写入 | OAuth App + fine-grained token（3 个 secret） | GitHub App：一个 App 同时负责登录和写仓库，token 自动轮换、权限更细；但要签 JWT、换 installation token，代码明显更多，创建 App 也同样要手动。以后需要时再换 |
| 用户 OAuth token 直接写仓库 | 不用 | OAuth App 的 `repo` 权限覆盖所有私有仓库，范围太大 |
| 怎么拿到代码更新 | 按 release 发布；默认跟随 `@v1`，也可以固定版本再用 Dependabot 升级 | 只用 `@main`：main 上还没发布的改动会直接进到实例里。公开仓库主动触发私有仓库部署：要多配一个跨仓库 token，有 Dependabot 以后就不需要了 |
| 每次都部署 studio | 是 | 按 diff 判断：私有仓库看不到代码的 diff，判断不了代码有没有变 |

### 3.8 做不到自动的部分

| 事项 | 为什么 | 怎么减轻 |
| --- | --- | --- |
| Cloudflare API token 和账户 id | Cloudflare 不允许用 API 给自己创建第一个 token | README 给出最小权限清单 |
| GitHub OAuth App | GitHub 没有创建 OAuth App 的 API | 第一次运行后，摘要里直接给出要填的回调地址 |
| fine-grained token | GitHub 没有创建它的 API | README 给出权限清单；摘要检查它是否能访问本仓库 |
| workers.dev 子域名 | 账户从没用过 Workers 时可能还没有 | 部署脚本检测到没有时，报错并说明去哪里开；也可以只用自定义域名 |
| 自定义域名 | 域名要先托管在 Cloudflare | 不设就用 workers.dev |

## 4. 测试覆盖点

- **部署配置**（`deploy/` 的单测，假的 Cloudflare API 和 `fetch`）：
  - 只有 Cloudflare 两项：只部署阅读端，摘要列出 studio 缺的 3 项。
  - studio 三项齐全：部署两端；名字、地址、允许登录的账号都按 §3.3 推导。
  - 组织仓库没设 `STUDIO_GITHUB_USER_ID`：明确报错。
  - 设了域名：生成 `custom_domain` 路由；没设：使用查到的 workers.dev 子域名。
  - D1 已存在时复用，不存在时创建；重复运行结果不变。
  - 生成的配置里没有任何 secret 的值；secret 只进临时的 secrets 文件。
  - 传入未知的 secret 名字时忽略，不报错。
- **空内容**：`content/` 不存在时，`loadContent` 返回默认值；阅读端能构建，`test:dist` 能通过（首页、文章列表、随记、标签、RSS、站点地图、搜索索引、404）；studio 设置页能打开，第一次保存会创建 `site.json`。
- **格式兼容**：每一版旧格式的测试数据都能读；`content/format.json` 比代码支持的新时，构建和 studio 启动都拒绝继续，报错里写着需要的版本；studio 发布时会把较旧的 `format.json` 一起更新；没有这个文件时按 0 处理。
- **发布**：`release.yml` 拒绝给检查没通过的 commit 发版本；大版本 tag 会移到新的 release；release 说明按提交标签分组。
- **`SITE_URL`**：canonical、RSS、站点地图、预览链接、加密组盐都用它；没有 `url` 字段的 `site.json` 能通过校验。
- **Workers 入口**：不接受 `STUDIO_AUTH=off`；配置名改成 `STUDIO_*` 以后，缺项时的报错里写的是新名字。
- **CI**：公开仓库的 `bun run check` 不依赖任何 secret；`dry-run` 模式的 action 能跑通。
- **真机验证（实现后作者操作）**：新建一个空私有仓库，只放 `deploy.yml` 并配两个 secret，确认阅读端拉起；补上 studio 的三项，确认能登录、发布，发布后自动重新部署，studio 里的部署状态正确。

## 5. 待作者确认

1. composite action + `toJSON(secrets)` 的调用方式（§3.1）可以吗？
2. 每次都部署两端（§3.2），换来不再按 diff 判断，可以接受吗？
3. `url` 移出 `site.json`、改由部署推导（§3.4），可以吗？
4. studio 第一版用 OAuth App + fine-grained token，以后再考虑 GitHub App（§3.7），可以吗？
5. 发布和版本的规则（§3.5）：版本号按"实例要不要动手"来定，默认 `@v1`，固定版本时用 Dependabot 升级；降级时靠 `content/format.json` 明确失败。可以吗？
6. 公开仓库的名字和许可证。

## 6. 实现说明

2026-12-07 实现。作者确认了 §5 的第 1–5 条，第 6 条（仓库名和许可证）暂缓。

- **与原提案的差异**：
  - **默认引用 `@latest`，不是 `@v1`**（作者的决定）。`latest` 是一个由 `release.yml` 移动的普通 tag，GitHub 本身没有这个写法；它会跨大版本，大版本里需要实例动手的改动会让部署明确失败。`release.yml` 只往前移 `vX` 和 `latest`。
  - **`site.json` 不存在时，`title` 默认是 `stdout`，不是实例名**：内容层拿不到实例名，传进来不值得多一条通道。`author`、`description` 默认是空字符串；页面的 description 为空时回退到站点名称（空实例的构建产物检查发现了这个问题）。
  - **`CONTENT_FORMAT` 从 0 开始，现在不写 `content/format.json`**：只有格式第一次升级时才需要这个文件，那个版本的 studio 会自动写入。
  - **studio 只在写入时检查格式**（`FormatGuardedStore`），不在启动时检查：Workers 没有启动步骤，而读取本身不会丢数据。阅读端构建时检查。
  - **没有把版本号传给两端显示**：action 只知道引用的 ref（可能就是 `latest`），要显示准确的版本号得先在发布流程里维护版本字段。留作后续。
  - **同一个名字放在 Secrets 或 Variables 里都可以**，同名时以 Secrets 为准；`ENCRYPTION_GROUPS` 只从 Secrets 读。
  - **action 多了三个输入**：`checkout`、`content-path`、`dry-run`，供本仓库的 CI 用演练模式跑一个空实例（`deploy/fixtures/empty`）。
  - **studio 的 token 只检查能否访问内容仓库**：fine-grained token 不实际写一次，看不出有没有写权限。
  - **本地开发**：Bun 只把 `.env` 加载进自己的进程，不会传给 `--filter` 启动的子进程，所以根目录的 `dev`、`studio` 脚本改成 `bun --env-file=.env run --filter …`。
  - **配置改名**：`LOCAL_ROOT` → `CONTENT_ROOT`，`GITHUB_REPO` / `GITHUB_BRANCH` → `CONTENT_REPO` / `CONTENT_BRANCH`，`GITHUB_TOKEN` → `STUDIO_CONTENT_TOKEN`，`GITHUB_OAUTH_CLIENT_*` → `STUDIO_OAUTH_CLIENT_*`；错误码 `site_not_found` 删除，新增 `content_format_too_new`（409）。
  - **wrangler 固定为 4.168.0**，用 `wrangler deploy --secrets-file` 一起上传代码和密钥。
  - **实例的部署不跑 `test:dist`**（作者的决定，2026-12-07 评审后）：§3.2 原本把它放在部署流程里，但它的规则是为示例内容写的，放到真实内容上会误报。比如加密文章泄漏检查按行比对文字，加密文章和公开文章里有一行相同就会失败；"有文章引用就必须渲染出引用链接"在只有加密文章含引用时也会失败。现在它只在本仓库的 CI 里对示例内容运行，守的是代码；实例的构建本身仍然会在内容不合法、缺密码或格式太新时失败。空实例由 CI 的演练任务构建一次。
  - **格式升级是两次提交，不是"同一次提交"**（§3.5 原文）：`GitHubStore` 用 Contents API，一次只能写一个文件，为一年最多一两次的格式升级重新引入 Git Data API 不值得。所以 `FormatGuardedStore` 先单独提交 `content/format.json`，再提交正文，格式升级后的第一次发布会触发两次部署（按顺序排队）。如果第二次提交失败，仓库已经被标记成新格式而正文还是旧的：新代码照样能读旧内容，只是更早地挡住了降级，不会丢数据。
- **验证情况**：`bun run check`、`bun run e2e` 通过；在本地用演练模式跑过 action 的 plan 和 deploy 两步，空内容能构建并通过 `test:dist`。**没有**在真实的 Cloudflare 账户和 GitHub 上跑过：workers.dev 子域名接口、D1 创建、自定义域名、`--secrets-file`、release 流程都还要在第一次真实部署时验证。
- **同步更新的文档**：[architecture/deploy.md](../../architecture/deploy.md)（新增）、[architecture/site.md](../../architecture/site.md)、[architecture/studio-server.md](../../architecture/studio-server.md)、[ADR-0002](../adrs/ADR-0002-public-code-private-content.md)、Design 01 §15.13、`README.md`、`AGENTS.md`、`.env.example`、`.agents/skills/`。
