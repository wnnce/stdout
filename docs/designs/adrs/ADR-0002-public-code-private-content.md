# ADR-0002: 代码公开，内容放在各自的内容仓库，由部署 action 拉起

| 字段 | 值 |
| --- | --- |
| **Status** | `Accepted` |
| **Date** | `2026-12-07` |
| **Base Commit** | `238e06764d777230024f956b801ded5f39532e17` |
| **Related** | [Design 05](../05-public-code-private-content/README.md) · [architecture/deploy.md](../../architecture/deploy.md) |

## 1. 背景

[Design 01](../01-astro-blog/README.md) 定的是"代码和内容放在同一个私有仓库"，CI 在这个仓库里构建和部署。作者想把阅读端和编辑器开源，但 `content/` 里是加密文章的明文（构建时才加密），历史里还有删掉的文章，不能公开。

## 2. 决策

- 本仓库只放代码，以后可以公开。示例内容放在 `examples/content/`，作为测试数据和新实例的参考。
- 每个博客是一个**内容仓库**：`content/` 加上一个引用本仓库 composite action 的 workflow 文件。部署在内容仓库的 Actions 里运行，所有配置来自它的 Secrets / Variables；Worker、D1、密钥、域名都由 action 创建和更新。
- 本仓库按 `vX.Y.Z` 发布，并维护移动的 `vX` 和 `latest` tag。内容仓库默认引用 `@latest`，也可以固定版本、用 Dependabot 升级。
- 内容格式有版本号（`CONTENT_FORMAT` 和 `content/format.json`）：新代码总能读旧内容，旧代码遇到更新的内容会拒绝写入，避免降级时丢字段。
- 站点地址不再是内容：`site.json` 去掉 `url`，由部署推导出 `SITE_URL`。

## 3. 备选方案

1. **内容仓库调用 composite action（采纳）**：代码和部署逻辑天然同一版本；构建日志和产物都留在私有仓库；studio 读取内容仓库的 Actions 记录作为部署状态，不用改。
2. **可复用 workflow**：拿不到自己所在的仓库和版本，只能写死，或者靠读 OIDC token 绕过去。
3. **公开仓库拉取私有内容来构建**：Actions 日志和构建产物都公开；部署状态读的仓库不对。
4. **git submodule**：别人克隆不下来，每次升级都要手动改指针。

## 4. 影响与约束

- **收益**：
  - 代码可以公开，公开仓库的 CI 不需要任何 secret。
  - 新建博客只要一个 workflow 文件加几个 secret。
  - 配置只有一个来源。
- **代价**：
  - 多了一层发布流程（tag、release、`latest`）。
  - 内容格式的改动要守规则：新增字段带默认值，结构改动在读取时升级，每次改动都要把 `CONTENT_FORMAT` 加 1。
- **后续约束**：
  - 本仓库不再部署任何东西。
  - 实例的部署只构建和部署，不跑测试；测试只在本仓库的 CI 里对示例内容运行。
  - 实例需要动手的改动（secret 改名、新增必需配置）只能放进大版本。
  - 部署相关的配置名在 GitHub、Worker、本地 `.env` 里保持一致；secret 不能以 `GITHUB_` 开头。
