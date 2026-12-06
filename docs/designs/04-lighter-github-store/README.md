# Design 04：更轻的 GitHub 内容存储

| 字段 | 值 |
| --- | --- |
| **Status** | `Implemented` |
| **Target Module** | `apps/studio/src/server/platform/content/`, `apps/studio/src/server/services/` |
| **Base Commit** | `1b447cac0d6111fc02513962528dab6c908edad4` |
| **Created** | `2026-12-06` |
| **Updated** | `2026-12-06` |
| **Related ADRs** | 无 |

## 1. 背景与思路

现在的 `GitHubStore` 每次列目录或读文件，都要串行调用 3 次 GitHub API：取分支引用、取 commit、取整个仓库的文件树。发布则是在远程手工拼一个 commit：先读 head 和文件树检查冲突，然后建树、建 commit、移动分支引用。

按代码估算，一次预览约 6–7 次请求，一次发布约 12–16 次，在 GitHub 模式下都要秒级时间，而且每一次都计入 API 速率限制。

已和作者确认的思路：

- **继续用 GitHub API**：服务器上不需要 git，也不需要克隆仓库。
- **读取靠缓存**：每个 GET 请求带上 ETag 做条件请求。内容没变时 GitHub 返回 304（不计入速率限制），直接用缓存的结果。
- **写入用 Contents API**：一个 PUT 或 DELETE 就产生一个 commit。把读取时拿到的 blob sha 一起传过去，由 GitHub 判断文件有没有在别处被改过；冲突就直接报错，不重试。内容基本只有 studio 在改，冲突几乎不会发生。

## 2. 目标与非目标

- **目标**：
  - 一次发布约 2–4 次请求，一次预览 1–2 次；内容没变时，大部分请求都是 304。
  - `GitHubStore` 变得更简单：去掉手工拼 commit 和分支被推进时的重试。
  - 冲突的行为不变：返回 `ContentConflictError`（409 `content_conflict`），什么都不写。
- **非目标**：
  - 不改成本地克隆加 push（不采用之前讨论的方案 A）。
  - 不加带过期时间的缓存（TTL）：每次都向 GitHub 确认一次，保证读到的永远是最新内容。
  - 一次提交不支持改多个文件，现在也没有这样的需求。

## 3. 设计方案

### 3.1 `ContentStore` 接口收窄为一次改一个文件

现在 8 处调用全都只改一个文件，所以接口改成：

```ts
/** 把一个文件的改动提交成一个 commit，返回 commit id。 */
commit(message: string, change: FileChange, expectedSha: string | null): Promise<string>;
```

- `expectedSha` 是调用方读取这个文件时拿到的 blob sha；`null` 表示这个文件必须还不存在。
- 不一致时抛 `ContentConflictError`。
- `LocalStore` 也改成同样的签名，冲突检查的逻辑不变。

### 3.2 读取：每个请求只发一次，带上 ETag

| 方法 | 请求 | 以前 | 以后 |
| --- | --- | --- | --- |
| `list(dir)` | `GET /git/trees/<branch>?recursive=1`（trees 接口可以直接传分支名） | 3 次 | 1 次 |
| `read(path)` | `GET /contents/<path>?ref=<branch>`，返回内容和 blob sha；404 表示文件不存在 | 3–4 次 | 1 次 |
| `load(file)` | `GET /git/blobs/<sha>`，blob 按 sha 永远不变 | 1 次 | 1 次，内容没变时 304 |
| `history(path)` | `GET /commits?path=…&sha=<branch>` | 1 次 | 1 次，内容没变时 304 |
| `readAt(path, commit)` | `GET /contents/<path>?ref=<commit>` | 4 次 | 1 次 |
| `deployStatus()` | `GET /actions/runs?branch=…&per_page=1` | 1 次 | 1 次，内容没变时 304 |

缓存放在 `GitHubStore` 内部，每个 GET 都经过它：

- 以 URL 为 key，存最近一次 200 响应的 ETag 和响应体。
- 下一次请求带上 `If-None-Match`。收到 304 就返回缓存的响应体，收到 200 就更新缓存。
- 最多保留 500 条，超出时淘汰最久没用的（LRU），内存占用有上限。原来那个只增不减的 blob 缓存就不需要了。
- 不设过期时间：每次都会发一个请求确认，所以永远不会读到过时的内容，只是没变时代价很小。

### 3.3 写入：Contents API

| 改动 | 请求 | 冲突时 GitHub 的响应 |
| --- | --- | --- |
| 创建（`expectedSha` 为 null） | `PUT /contents/<path>`，带 `message`、`content`（base64）、`branch`，不带 `sha` | 文件已经存在：422 |
| 修改 | `PUT /contents/<path>`，带上面三项和 `sha: expectedSha` | sha 不一致：409 |
| 删除 | `DELETE /contents/<path>`，带 `message`、`sha`、`branch` | sha 不一致：409；文件不存在：404 |

- 上表里的冲突响应都映射成 `ContentConflictError([path])`，其他错误照常抛出（最终返回 500）。不重试，按作者的要求直接报错。
- 返回值取响应里的 `commit.sha`。
- 分支在这期间被推进（比如推了一次代码）不算冲突：Contents API 会在最新的 head 上提交，只检查这一个文件的 sha。
- 写入成功后，清掉这个路径相关的缓存条目（`contents/<path>`），下一次读取直接拿新内容。文件树和提交历史的缓存靠 ETag 自然失效。

### 3.4 调用方的调整

- 各个服务把 `commit(msg, [change], { [path]: sha })` 改成 `commit(msg, change, sha)`。
- `jsonChange` 返回的 `sha` 字段继续用来回报新文件的 sha（设置页保存后要用）。

### 3.5 API 和数据库变更

都没有。HTTP 接口、错误码和数据库都不变。

## 4. 测试覆盖点

- **`GitHubStore`**：用一个模拟 GitHub 的假 `fetch`（扩展现有的 `fakeGitHub`），覆盖这些情况：
  - `list` 和 `read` 各只发 1 次请求。
  - 第二次请求带上了 `If-None-Match`；收到 304 时返回的是缓存内容，而且请求计数里能看出用的是 304。
  - 写入后再读，拿到的是新内容。
  - 创建、修改、删除分别产生一个 commit，commit 信息正确。
  - 修改时 sha 不一致（409）、创建时文件已存在（422）都变成 `ContentConflictError`，并且什么都没写。
  - `history`、`readAt`、`deployStatus` 照常工作。
  - 缓存达到上限后，会淘汰最久没用的条目。
- **请求次数基准**：用同一个假 GitHub 统计"打开预览"和"发布一篇文章"各发了多少次请求、其中多少次是 304，断言不超过 §2 的目标。这样以后请求次数变多了，测试会失败。
- **`LocalStore` 和各个服务**：现有测试改成新的签名后照常通过，冲突相关的测试保持不变。

## 5. 实现说明

- **与原提案的差异**：
  - **冷启动多出来的请求**：基准测试一开始就揪出来，§2 的数字没算上这一项。第一次打开预览或列表时，还没进入摘要缓存（`ContentIndex`）的每个文件，要再读 1 次 blob。之后同一个版本的文件就不会再读了。测试里按"2 次，加上每个没缓存的文件 1 次"来断言。
  - **删除时 sha 不能为空**：删除一个文件时如果不知道它的 sha，`GitHubStore` 直接报错。所有调用方都会传入读取时拿到的 sha，所以这条只是防御。
  - **假 GitHub 挪到了 `src/server/fake-github.ts`**：`GitHubStore` 的测试和请求次数基准测试都要用它。它实现了 trees、contents、blobs、commits、actions 这几个接口，会返回 ETag 和 304，并记录每一次请求。
- **同步更新的文档**：[architecture/studio-server.md](../../architecture/studio-server.md)。
