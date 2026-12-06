# ADR-0001: studio 前后端以 OpenAPI 契约连接

| 字段 | 值 |
| --- | --- |
| **Status** | `Accepted` |
| **Date** | `2026-12-06` |
| **Base Commit** | 无（仓库历史在这次决策时重置） |
| **Related** | [Design 02](../02-studio-server-layering/README.md) · [architecture/studio-server.md](../../architecture/studio-server.md) |

## 1. 背景

studio 的界面和 API 放在同一个应用里，同一个进程同时提供两者。原来前后端交换的类型手写在 `src/shared/types.ts` 里，服务端实际返回什么，没有任何机制去核对。架构规则要求"前后端只通过 HTTP 交互"：界面代码运行在浏览器里，不能引入服务端代码。

## 2. 决策

- 每个接口用 `@hono/zod-openapi` 的 `createRoute` 加 zod schema 写成契约，同一份 schema 既负责运行时校验，也生成 OpenAPI 文档。
- `bun run generate:api` 根据契约写出 `apps/studio/openapi.json` 和客户端的 `schema.gen.ts`。客户端用 `openapi-fetch` 加生成的类型调用 API，只依赖生成出来的类型，不引入服务端代码。
- 三项检查防止前后端不一致：
  - 处理函数的返回值必须符合响应 schema，由 TypeScript 检查。
  - 服务实际提供的文档必须等于从契约构建的文档。
  - 仓库里提交的生成文件必须是最新的。

## 3. 备选方案

1. **OpenAPI 契约加生成类型（采纳）**：保留了"只通过 HTTP 交互"的边界；请求在入口处就被校验；契约文件可读、可以评审；和参考项目 `agent-orchestrator` 的做法一致。
2. **Hono RPC（`hc<AppType>`）**：不需要生成步骤，类型直接从路由推导。放弃的原因是客户端要引入服务端的类型，前后端会在类型层面耦合，而且没有一份可以阅读的契约。
3. **保留手写类型，靠测试校验响应**：改动最小，但类型仍然要手写两遍，只能发现测试覆盖到的那部分不一致。

## 4. 影响与约束

- **收益**：前后端类型只有一个来源；请求体验证由契约完成；接口改动会体现在 `openapi.json` 的 diff 里。
- **代价**：多了 `@hono/zod-openapi`、`openapi-fetch`、`openapi-typescript` 三个依赖；每个接口要写契约；改契约之后要运行 `bun run generate:api`。
- **后续约束**：
  - 新接口先写契约，再写路由。
  - 处理函数只通过 `c.req.valid(...)` 读取输入。
  - 生成的文件不能手改，也不交给 Prettier 格式化。
  - schema 的名字用 `.meta({ id })` 声明。
  - 如果 studio 拆成独立部署的前后端，或者以后要对外开放 API，这个决策依然适用；如果 studio 不再需要单独的 API，就重新评估这个决策。
