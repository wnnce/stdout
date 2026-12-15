# AGENTS.md

Guidance for developing stdout. It applies to the whole repository unless a more specific
`AGENTS.md` exists in a subdirectory. User instructions always take precedence.

## What This Project Is

A personal blog as a static site plus a private editor. This repository holds only the code; each
blog's content lives in its own (usually private) content repository, which deploys itself with
this repository's action (Design 05):

- `apps/site`: Astro, builds static HTML from the JSON files in `content/`. Terminal-style themes
  (GitHub Light and One Dark Pro, following the system), bilingual interface (zh at `/`, en at `/en/`), Pagefind search,
  Giscus comments, posts encrypted at build time and decrypted in the browser.
- `apps/studio`: the editor (Vite + React SPA, Hono API on Bun, one process). Login with GitHub
  for one account (`STUDIO_AUTH=github`, required when public) or none on a trusted network
  (`STUDIO_AUTH=off`, development). Drafts in SQLite (D1 on Workers); publishing writes `content/`
  files as one git commit to the content repository through the GitHub API (or into a local
  directory). Scripts and agents call the REST API and the MCP server (`/api/mcp`) with API keys
  of three access levels (Design 06).
- `content/`: a blog's content, at the root of its content repository (`CONTENT_ROOT`). Only the
  studio writes there. Every file is optional: an empty repository builds.
- `action.yml` + `deploy/`: the deploy action a content repository runs: it works out names and
  addresses from the repository's secrets and variables, builds both apps, creates the Cloudflare
  resources and deploys. This repository itself deploys nothing; it releases `vX.Y.Z` tags.

It is a personal project. That shapes how changes should be made:

- Readability and maintainability come first. Prefer the straightforward design over a clever or
  defensive one.
- Badly shaped existing code may be refactored directly. Do not keep old names, forwarding
  methods, or compatibility layers alive; migrate callers, tests and docs in the same change.
- Do not add large, special-cased workarounds. A library's quirk is handled where that library is
  used, not spread through shared code.
- Extreme edge cases do not need elaborate handling. Fail clearly instead.
- Discuss before building: a new feature or a rewrite starts with analysis and options, and a
  design document under `docs/designs/` that the author approves before code is written.

Where to start reading:

1. `docs/memory/context.md`: local, untracked working notes (history, the author's preferences and
   working agreements, current state, open decisions, lessons learned). It may be stale; verify
   against the code, and keep it current.
2. `docs/README.md`: the documentation map.
3. `docs/designs/01-astro-blog/README.md` (the overall design), `docs/architecture/site.md`,
   `docs/architecture/studio-server.md` and `docs/architecture/deploy.md`.

When code and a design disagree, the code wins; record the divergence in the design's
implementation notes.

## Layout

| Directory | What lives there |
| --- | --- |
| `apps/site/src/pages/[...locale]/` | Reader pages; `[...locale]` is empty for zh and `en` for English |
| `apps/site/src/{layouts,components}/` | Astro components (no React on the site) |
| `apps/site/src/scripts/` | Browser scripts: theme, search, copy, zoom, unlock, Giscus, drawer, heatmap. Web APIs only. `contracts.ts` types what the build hands them (`LockedBody`, `ThemeConfig`) |
| `apps/site/src/lib/` | Build-time code: `env` (the only reader of `process.env`), content loading, rendering per locale (resolving post references), backlinks, encryption, TOC, SEO, OG cards |
| `apps/site/src/i18n/` | Messages (`zh.ts` is the reference, `en.ts` must match) and routing helpers |
| `apps/studio/src/server/` | The studio API, in layers (below) |
| `apps/studio/src/client/` | The SPA: `router.tsx` (TanStack Router), `api/` (typed client, generated types, `queries.ts`: every read as a TanStack Query option), `editor/` (ProseMirror, Design 08: chunks, plain DOM node views, React only for the menus), `components/` (`AppShell`, `ui/`), `pages/`, `lib/` |
| `apps/studio/scripts/` | `generate-api.ts`: writes `openapi.json` and the client's `schema.gen.ts` |
| `apps/studio/drizzle/` | SQLite migrations (generated) |
| `packages/document` | Document model, validation, renderer (speed-highlight, KaTeX, beautiful-mermaid), the two terminal themes (fixed token values) |
| `packages/content` | Schemas and paths for `content/`, loader (Node), stats for the heatmap |
| `packages/crypto` | Locked posts: AES-GCM + PBKDF2, Web Crypto only (build and browser) |
| `packages/styles` | Token contract (`theme.css`), `base.css`, `content.css`, `terminal.css` |
| `deploy/` | The deploy action's code (`action.yml` runs it): `settings` (the only reader of `process.env`), `plan` (pure: names, addresses, what is enabled), `cloudflare`, `wrangler` (generated configurations), `summary`, `main` |
| `examples/` | `content/`: the sample content (tests, e2e, the default `CONTENT_ROOT`); `deploy.yml` and `dependabot.yml` for a content repository to copy |
| `test/` | Architecture, convention, content and i18n tests; checks on the built site (`test/build/`), on the example content only (instances run no tests) |
| `e2e/` | Browser tests of the reading site, driven through obscura over CDP |
| `docs/` | Documentation (Chinese); see `docs/README.md` |
| `.agents/skills/` | `blog-review`, `blog-testing`, `blog-docs`: how to review, test, and document |

Boundaries between packages and apps are enforced by `test/architecture.test.ts`; see its header.
In short: browser code (site scripts, studio client, crypto) never uses Node or `process.env` and
never imports the renderer's values; the site never imports React; the studio client and server
meet only over HTTP; `deploy/` imports no workspace package.

## Studio Server

`apps/studio/src/server/` is organized in layers. A file may import from its own layer or a lower
one, never from a higher one; `test/layers.ts` enforces this, together with the rules below.

| # | Directory | What lives there |
| --- | --- | --- |
| 1 | `domain/` | `AppError`s and error codes, `Clock`, the post draft schema, publishing types (`COMMIT_PATTERN`, deploy states), callers and access levels (`access`) |
| 2 | `platform/` | Infrastructure: `config`, `Logger`, `db/` (Drizzle), `Drafts` (draft table, optimistic locking), `PostCategories` (categories of posts that are only drafts), `Sessions`, `ApiKeys` (hashes only), `content/` (`ContentStore` (one-file and multi-file commits) with `GitHubStore` and `LocalStore`, `FormatGuardedStore` around them, `ContentIndex`, `readJson`, `jsonChange`), `media/s3` |
| 3 | `services/` | One service per area: `PostService`, `NoteService`, `AboutService`, `SettingsService`, `SeriesService`, `OrganizeService` (categories and moving posts, one commit per batch), `MediaService`, `PreviewService`, `ExportService` (a post as a Markdown file), `StatusService`, `ApiKeyService`; shared by them: `ContentCatalog` (published summaries), `CategoryService` (`categories.json`, which posts are private) and `ReferenceService` (post references); `AccessService` (who is calling) and `AgentService` (the MCP tools' use cases, Markdown in and out) |
| 4 | `http/` | `security.ts` (headers), `guard.ts` (Host; Origin and `X-Studio` for requests without a Bearer key), `auth.ts` (callers, the access check, the session cookie), `rate-limit.ts`, `contracts/` (OpenAPI), `routes/`, `mcp/` (the MCP server and its tools), `openapi.ts` (validation and error mapping, the contract document), `app.ts`, `spa.ts` |

- Two entries share the wiring in `compose.ts`: `main.ts` under Bun (SQLite, a local or GitHub
  content store, `Bun.serve`) and `worker.ts` on Cloudflare Workers (D1, GitHub, the static-assets
  binding). `testing.ts` wires the same way for tests. All sit above every layer. Nothing
  `worker.ts` reaches may use `bun:` modules or the `Bun` global (`test/architecture.test.ts`).
- **Routes are thin.** Every route is declared in `http/contracts/<area>.ts` with
  `defineRoute(access, …)` and zod schemas, registered with `router.openapi`, and reads input only
  through `c.req.valid(...)`. It calls **one** service method and maps the result to its contract.
  Anything with branching or business rules lives in the service, where it can be tested without
  Hono. Routes and contracts never import `platform/`.
- **Every route declares its access level** (`read` ⊂ `write` ⊂ `publish`, `owner` for the author
  alone, `public` for the login flow) in its contract; the level goes into the OpenAPI document as
  `x-access` and the check runs before validation. A test fails on a contract without one.
- **MCP tools** live in `http/mcp/tools.ts`: each declares its access level and calls **one**
  `AgentService` method. A caller sees only the tools its level allows.
- **Contracts are the only source of the client's types.** Name schemas with `.meta({ id })`
  (zod's own method; `.openapi()` exists only on schemas created after `@hono/zod-openapi` was
  loaded). After changing a contract, run `bun run --filter @blog/studio generate:api` and commit
  `apps/studio/openapi.json` and `src/client/api/schema.gen.ts` with it. The client calls the API
  through `api` / `unwrap` in `src/client/api/client.ts`.
- **API conventions**: plural nouns (`/posts/{id}/revisions`); a non-CRUD operation is
  `POST /<resource>/{id}/<verb>`; camelCase fields; responses are objects with named keys, never
  bare arrays; 201 on create, 204 without a body, 200 otherwise; failures are
  `{ error: <code>, message }`, and every error status a route returns is in its contract.
- **Errors**: throw the `AppError` subclasses from `domain/errors.ts` with a specific code; the
  HTTP layer maps them. Messages are Chinese (the author reads them) and name what is involved.
- **Dependencies** are constructor-injected through a `deps` object typed by a `<Name>Deps`
  interface, narrowed to what is used (`Pick<SettingsService, "site">`). Time (`Clock`), `fetch`
  and the `Logger` are injectable. Nothing reads `process.env` outside `platform/config.ts`.
- **Outbound HTTP** (`fetch`) happens only in `platform/`. **Logging** goes through the injected
  `Logger` (only `platform/logger.ts` writes to the console): a short static message plus
  structured fields, at the right level. Never log passwords, tokens, or keys.
- A function that returns a promise is `async`, so validation failures reject instead of throwing.

## Development Workflow

1. Read the relevant implementation, tests, and design documents before changing behavior.
2. Keep changes scoped to the task. Preserve unrelated changes in a dirty worktree.
3. Add or update tests for every behavior change. A regression test should fail on the old code.
4. Run targeted tests while iterating, then the checks listed under Validation before handing off.
5. Never commit generated output (`dist/`, `.astro/`), local data (`apps/studio/data/`), `.env`
   files, or secrets. `openapi.json`, `schema.gen.ts` and the Drizzle migrations are generated
   but committed; never edit them by hand.

Use Bun workspaces for packages and scripts. Keep `bun.lock` in sync; do not add npm, pnpm, or
Yarn lockfiles. TypeScript stays on 6.x (Astro 7 requires it).

### Database changes (studio)

1. Edit `apps/studio/src/server/platform/db/schema.ts`.
2. Run `bun run --filter @blog/studio db:generate` and commit the new migration and its `meta/`
   snapshot together with the schema change.
3. SQLite holds only drafts, sessions and caches: published content lives in git, so losing the
   database loses only unpublished drafts and logins.
4. The data layer is written for both SQLite (Bun) and D1 (Workers, later): `Db` is drizzle's
   async SQLite database. Await every query; bind at most `MAX_BOUND_PARAMS` (100) parameters per
   statement (the SQLite driver refuses more, as D1 does), so batch long `IN (…)` lists; use no
   interactive transactions; and make a write check its own precondition (`UPDATE … WHERE …
   RETURNING`, `INSERT … ON CONFLICT DO NOTHING RETURNING`) instead of reading first.
5. Read only what is needed: a key prefix is a range (`startsWith` in `db.ts`, not `LIKE`, which
   scans the table), existence and keys never read a draft's data, and listings read the summary
   stored with each draft (`Drafts.summaries`), never the documents.

### Live verification

The development machine is a headless server. Do not install browsers (Playwright, Chromium,
Puppeteer) or other tools that download binaries or write outside the repository; ask first.
Browser tests use `/usr/bin/obscura`; the author checks visuals in their own browser. How to start
the preview servers on the Tailscale address is in `docs/memory/context.md` and `README.md`.
Report which checks were done live and which were only covered by tests.

## Code Style

- TypeScript strict with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
  `verbatimModuleSyntax`. Use `import type` for type-only imports. An optional field set to
  `undefined` is not the same as an absent one; in forms, clear a field with `applyPatch`.
- Validate external input with zod at the boundary (content files, API bodies, env). No `any`;
  `as` casts only at validated boundaries.
- Explicit types at public boundaries; exports are the minimum callers need. `readonly` on deps,
  records, and inputs that are not mutated. More than two optional parameters become an options
  object.
- Small, focused functions; early returns. Named constants with units for limits and delays.
- Comments explain why, or what a contract guarantees. A public class or function with a
  non-obvious contract has a doc comment. No commented-out code, no dead exports.
- Handle async failures deliberately; no floating promises.
- Styling: only token utilities; see `docs/references/frontend.md`.
- Reader-facing text goes through `apps/site/src/i18n`; add keys to `zh.ts` and `en.ts`. The
  studio is Chinese only.
- React Compiler is on in the studio: no hand-written `useMemo` / `useCallback`. Every component and
  hook must compile (`src/client/react-compiler.test.ts`): no refs read or written during render
  (`useEffectEvent` for the latest callback), no `finally`.
- Studio data goes through TanStack Query (`api/queries.ts`): reads are query options there, writes
  are mutations that invalidate the keys they change. Documents being edited are always read
  fresh (`gcTime: 0`, `refetchOnMount: "always"`): an editor that opened on a cached copy would
  save over newer work.
- Code, comments, log messages, and commit messages in English; documentation in Chinese.
- Formatting is Prettier's: run `bun run format` before committing (`bun run check` fails on
  unformatted code). Double quotes, semicolons, trailing commas, 100-character print width.

## Things That Bite

- `bun test` sets `NODE_ENV=test`. A child `astro build` inherits it and builds in development
  mode; pass `NODE_ENV=production` when spawning builds from tests.
- The studio refuses to start in production without `STUDIO_AUTH` (`github` or `off`); the `dev`
  script sets `off`. With `github`, every `/api/*` route outside the login flow needs a session or
  an API key, and the session cookie is `SameSite=Strict`: only the studio's own pages call the API
  with it. A request without `Authorization: Bearer` is treated as a browser's and needs
  `X-Studio: 1` to write.
- Encrypted posts need `ENCRYPTION_GROUPS` (`{"group": ["password"]}`, each password at least 12
  characters) at build time. Only the `dev` script sets `BLOG_DEV_PASSWORDS=1`, which falls back
  to `dev-password-only`.
- Content repositories follow released versions, so content written by a newer version can meet
  older code. Every schema change in `packages/content` needs a default for new fields, an
  upgrade on read for structural changes, and a bump of `CONTENT_FORMAT` (older code then refuses
  to build or publish newer content instead of dropping fields).
- A setting has one name everywhere (GitHub secrets and variables, the Worker, `.env`). GitHub
  refuses secret names starting with `GITHUB_`, hence `STUDIO_CONTENT_TOKEN` and
  `STUDIO_OAUTH_CLIENT_*`.
- Bun loads a `.env` only into its own process; the root `dev` and `studio` scripts pass
  `--env-file=.env` so the filtered app scripts see the root `.env`.
- Shared content styles reference `--tk-*` tokens, not Tailwind's `--color-*`: the latter resolve
  once at `:root`, so a theme scoped to an element (the studio preview) would not apply.
- A React render while the editor has focus makes React walk the whole editor's DOM (it saves and
  restores the selection), several milliseconds in a long post. Typing and saving must not render
  the page: `DocEditor`'s `onChange` only signals a change (read the document through its handle
  when needed), and drafts save through `useAutosave`, which renders only when a save fails.
- Long posts in the editor (Design 08): the document is grouped into chunks with
  `content-visibility`, and adding or removing a block must not restyle the whole document. No
  `> * + *` in content styles (use `> :where(:not(:first-child))`), no persistent native form
  controls or mounted Radix menus in node views, KaTeX without MathML, and never read the layout of
  an element inside an off-screen chunk. Details in `docs/references/frontend.md`.
- beautiful-mermaid sets ELK up by deleting `self`, which only works in Bun: in browser workers
  `self` is an accessor on the prototype. `lib/mermaid-worker.ts` handles it.
- zod 4 attaches methods to each schema when it is created: `.openapi()` exists only on schemas
  created after `@hono/zod-openapi` was imported. Contracts use `.meta({ id })` instead.
- Generated files (`openapi.json`, `schema.gen.ts`) are excluded from Prettier and Biome;
  formatting them would break the up-to-date check.
- Satori (OG cards) sizes boxes as content-box and keeps one font per family name.
- The dev server caches `getStaticPaths` per route and `content/` is outside Vite's module graph:
  the `blog-content-watch` plugin in `astro.config.ts` clears the route cache (and the content
  cache in `lib/content.ts`) on changes. Without it, new posts 404 until a restart.
- Official mermaid (studio editor) is stricter than beautiful-mermaid (site build); for example
  xychart labels with CJK or spaces must be quoted.
- Workers refuse `fetch` called as a method of another object (`this.fetcher(...)` where
  `fetcher` is the global `fetch`): default injected fetchers to `(input, init) => fetch(input,
  init)`.
- obscura has no layout: `IntersectionObserver` never fires, so paged lists load their first
  page on mount.
- Astro moves build output with `rename()`: an `--outDir` on another filesystem (like `/tmp`)
  fails with EXDEV.
- React Compiler 1.0 needs Babel 7: under Babel 8 it skips every function that destructures with a
  default (`{ compact = false }`), and the build stays silent. Keep the studio's `@babel/core` on 7.
- Prettier's Tailwind plugin reorders classes inside `cn("...")` strings, and moves
  `biome-ignore` comments away from multi-line JSX attributes.

## Testing

See `.agents/skills/blog-testing/SKILL.md`. In short:

- Unit tests sit next to the code (`*.test.ts`); repository-wide rules in `test/`; checks on the
  built site in `test/build/`; browser tests in `e2e/`.
- Test a rule through the object that owns it (a service, `Drafts`, a store, a renderer
  function), with a temporary git repository (`tempRepo`) and the wiring in `testing.ts`; go
  through HTTP only for what the HTTP layer adds.
- No real network, GitHub, S3, or browser download; inject `fetch` and the clock.

## Validation

```bash
bun run formatCheck   # prettier --check
bun run lint          # biome lint
bun run typecheck     # tsc + astro check
bun test              # unit, convention and content tests
bun run build         # site (with Pagefind) and studio; needs ENCRYPTION_GROUPS
bun run test:dist     # checks on the built site
bun run check         # all of the above, the same as CI (on examples/; CI also dry-runs the action)
bun run e2e           # browser tests (obscura); not part of check
```

Before handoff, run every check the change affects (always `bun run check`; `bun run e2e` for
what the reading site's browser scripts do). Report commands that could not
be run. Never claim a check passed unless it was actually executed.

## Documentation

See `docs/README.md` for the map, the writing rules, and the sync rules, and use
`.agents/skills/blog-docs/SKILL.md` with the templates in `docs/templates/`.

- `docs/architecture/<topic>.md`: how a subsystem works today. Update when behavior or
  boundaries change.
- `docs/references/<topic>.md`: exact conventions and contracts. Keep strictly in sync with code.
- `docs/designs/<NN>-<kebab-title>/README.md`: design proposals, numbered from the current
  maximum. When implemented, mark `Implemented`, record divergences in the implementation notes
  (do not rewrite the body), and fold durable behavior into `architecture/` or `references/`.
- `docs/designs/adrs/ADR-<NNNN>-<kebab-title>.md`: short, append-only records of single
  high-impact decisions. Supersede an old ADR with a new one instead of rewriting it.
- `docs/memory/`: local, untracked working notes. They may be stale; verify against the code.
- Keep `docs/README.md` and the directory indexes in sync when adding, moving, or renaming a
  document.
- Write documentation in clear, human-readable Chinese as files in the repository. Keep
  passwords, tokens, private repository URLs and Tailscale addresses out of tracked docs.
- Leave a new or substantially rewritten design document uncommitted until the author has
  reviewed it and asked for it to be committed.

## Commits

Use `label: title`: a short, imperative, lowercase title without a trailing period. Labels: `feat`,
`fix`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`, and `content` (commits the studio makes
when publishing, in a content repository, and hand edits to `examples/content/` here). Release
notes are built from `feat` and `fix` titles, so write those for the people running an instance.

```text
feat: page the studio's note list by month
fix: keep the base sha when a revision is restored into a draft
refactor: split the studio server into layers
test: cover stale draft saves over HTTP
docs: design the studio server layering
content: publish hello-world
```

- Make atomic commits: one coherent change each, independently understandable and, where
  practical, passing the checks. Do not split tightly coupled changes just to add commits, and do
  not mix unrelated cleanup into a feature or fix.
- Large refactors land as a sequence: first a behavior-preserving split, then fixes with their own
  regression tests, then caller migration.
- Inspect the staged diff before committing: no secrets, local config, generated build output, or
  unrelated changes.
- Create commits only when asked. Do not amend, rebase, push, or force-push unless asked.

## Pull Requests

Only create a pull request when the author explicitly asks. Use the `label: title` format for the
title and this body:

```markdown
## Summary

- What the change does.
- Main implementation details or behavior differences.

## Testing

- `bun run check`
- Any targeted, e2e, or live checks that were run.

## Notes

- Follow-up work, or checks that could not be run.
- Remove this section when empty.
```

Keep the body concise and factual, and list only validation that actually ran.
