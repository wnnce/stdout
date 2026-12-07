---
name: blog-testing
description: How to write and run tests for astro-blog. Use when adding or changing behavior in this repository, fixing a bug (regression test), writing or reviewing *.test.ts files, the convention tests under test/, the built-site checks, or the e2e tests, or deciding whether a change is covered well enough.
---

# Testing astro-blog

Tests prove behavior that the author, a reader, or another module can observe. Unit and convention
tests run fast and offline: no GitHub, no S3, no browser, no real passwords.

## Ground rules

- Unit tests sit next to the code as `*.test.ts` and use `bun:test`. Repository-wide rules live in
  `test/` (architecture, conventions, content, i18n). Checks on the built site live in
  `test/build/site.check.ts` (`bun run test:dist`); browser tests in `e2e/` (`bun run e2e`).
- No real network, GitHub token, S3 bucket, or browser download. Use a temporary git repository
  with `LocalStore`, an in-memory SQLite (`openDb(":memory:")`), an injected `fetch`, and the
  helpers below. Browser tests use `/usr/bin/obscura` only.
- Every behavior change gets a test. Every bug fix gets a regression test that **fails on the old
  code**: write it first, or stash the fix and run it, and say in the handoff that you checked.
- Assert what can be observed: returned values, files written to the repository, commits and
  their messages, rows the service returns, HTTP status and error codes, HTML in the built site.
  Do not reach into private fields or cast to `any` to inspect state.
- Assert absence when the bug was something extra happening: a second commit, a file that should
  not be written, plaintext of a locked post in the built site, an S3 upload that should have been
  refused.
- Name tests after the behavior (`"a stale draft save is a conflict"`), not the method.
- Code and test names are in English.

## Pick the smallest real unit

Test a rule through the object that owns it. Go through HTTP or a browser only when the behavior
really spans them.

| Behavior under test | Build | Example |
| --- | --- | --- |
| A studio service rule (publishing, drafts, notes, settings, about, media) | `createStudio(root)` from `apps/studio/src/server/testing.ts` over `tempRepo(files)` | `services/posts.test.ts`, `services/notes.test.ts` |
| Draft locking, the summary cache, logging | The platform class with `openDb(":memory:")` and a fixed or stepping clock | `platform/drafts.test.ts`, `platform/logger.test.ts` |
| `GitHubStore`, `S3Storage` | The class with an injected fake `fetch` | `platform/content/github.test.ts`, `platform/media/s3.test.ts` |
| The HTTP layer: guard, status and error codes, uploads | `createTestApp(createStudio(root))`, then `app.request(...)` | `http/app.test.ts` |
| The API contract and generated client types | `buildContractDocument()` and the generator | `apps/studio/scripts/generate-api.test.ts` |
| Rendering, validation, plain text | The `@blog/document` function | `packages/document/src/render.test.ts` |
| Content schemas, paths, stats | The `@blog/content` function | `packages/content/src/*.test.ts` |
| Encryption | `@blog/crypto` with low PBKDF2 iterations | `packages/crypto/src/index.test.ts` |
| Site build-time helpers | The function in `apps/site/src/lib/` | `apps/site/src/lib/encrypt.test.ts` |
| Layers, boundaries, token-only styling, i18n keys, content files | The convention tests | `test/*.test.ts` |
| What the built site contains | `test/build/site.check.ts` after `bun run build` | |
| Behavior only a browser shows on the site: unlocking, search, theme | `e2e/site.e2e.ts` through obscura | |

A business rule enforced in a service is tested on the service, and once through HTTP when the
HTTP layer adds something (a status code, an error code, input validation).

## Controlling time and concurrency

- **Time is injected.** Services and `Drafts` take a `Clock`; use `steppingClock()` (one second
  per call) or a frozen clock to make timestamps and note months deterministic.
- **Conflicts are made explicitly**: save a draft with an old `updatedAt`, or edit a published file
  in the temporary repository before publishing.
- **Count store reads** by wrapping `store.load` when caching or paging is the behavior.
- **No fixed sleeps.** If there is no hook to await, poll a condition with a bounded loop and
  assert the condition afterwards so a timeout fails loudly.

## Isolation and cleanup

- Temporary repositories come from `tempRepo()` (under the system temp directory) and are removed
  in `afterEach` with `rm(root, { recursive: true, force: true })`.
- Silence logs with `silentLogger()` or `new Logger({ sink: () => {} })`. To assert on logging,
  collect entries from the sink.
- Tests must not depend on each other or on file order. Build fresh state per test.
- `bun test` sets `NODE_ENV=test`; a test that spawns `astro build` passes `NODE_ENV=production`,
  and its output directory must be on the same filesystem as the project.

## What a change must cover

Go through the list that matches the change:

- **Studio services**: the happy path; a stale draft save (`draft_conflict`); a file changed
  elsewhere (`content_conflict`, nothing written); validation failures with the field named;
  not-found cases with their error code.
- **Studio HTTP**: the guard (Host, Origin, `X-Studio`); status codes (201 on create, 204 without a
  body); error codes; the contract regenerated.
- **Content formats**: every file in `examples/content/` still validates, an empty content
  directory still builds, and content in an older format still reads; the site build and the
  studio accept and reject the same things.
- **Rendering**: the HTML for the new node or mark, escaping of untrusted text, the plain-text and
  word-count output.
- **Encryption and locked posts**: the right password opens, a wrong one does not (`e2e/`); a
  locked page is marked `noindex`, stays out of search and backlinks (`site.check.ts`). A change
  to what a locked page renders gets a targeted assertion on that page's HTML.
- **Site pages and scripts**: both locales; reader-facing text in `i18n/zh.ts` and `en.ts`;
  browser behavior in `e2e/` only when it cannot be checked on the built HTML.
- **Studio client**: pure logic (helpers in `lib/`) gets a unit test. There are no browser tests for
  the studio; its pages are checked by the author in a browser.

## Running tests

```bash
bun test apps/studio/src/server/services/posts.test.ts        # one file
bun test apps/studio/src/server/services/posts.test.ts -t "conflict"  # matching names
bun test                                                      # unit, convention, content tests
bun run test:dist                                             # after bun run build
bun run check                                                 # everything CI runs
bun run e2e                                                   # browser tests (obscura)
```

Report exactly which commands ran and their results. A test that was not run is not passing.
