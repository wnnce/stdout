# Review standards

What a change to astro-blog is checked against. Each section says what good looks like and what to
look for. Thresholds are prompts to look closer, not automatic findings.

## 1. Behavior and intent

- The change does what the request or design asked, and nothing it did not ask for.
- The changed behavior is right in the cases that realistically happen: empty or missing input,
  the thing not existing, the same request arriving twice, two tabs editing the same draft, a
  content file changed on GitHub in the meantime, the studio restarting in the middle.
- Behavior visible to the author or reader stays truthful: "已发布" only after the commit exists,
  a failure keeps its reason, and a fallback that changes what someone gets is reported rather
  than silent.
- The site and the studio agree: what the studio validates and previews is what the build
  accepts and renders.

## 2. Design and placement

- **The code lives with what it is about.** Content formats in `@blog/content`, rendering in
  `@blog/document`, encryption in `@blog/crypto`; in the studio server a rule sits in the service
  that owns the data (`PostService`, `NoteService`, `SettingsService`, ...), draft locking in
  `Drafts`, file conflicts in the `ContentStore`.
- **Rules sit where every caller passes through them.** A rule applied only in an HTTP route is
  bypassed by every other caller; it belongs in the service.
- **Layers are respected.** In the studio server, `domain → platform → services → http`, and
  `compose.ts` assembles (for `main.ts`, `worker.ts` and `testing.ts`). Routes are thin (section 5). `test/layers.ts` and
  `test/architecture.test.ts` enforce the boundaries; existing exceptions are not a precedent.
- **Dependencies point one way**, with no import cycles. Browser code (site scripts, studio
  client, crypto) never uses Node or `process.env`, and never imports values from the renderer.
  The site never imports React. The studio client and server meet only over HTTP.
- **State has one owner.** Drafts in the `drafts` table, published content in git, summaries in
  `content_index` (a cache). A second copy that several code paths must keep in sync is a design
  problem.
- **Reuse before writing.** The change does not reimplement something the codebase already has:
  `readJson` / `jsonChange`, `Drafts`, `ContentIndex`, the `AppError` classes, `describeIssues`,
  the contract helpers in `http/contracts/common.ts`, `unwrap`, the queries in `api/queries.ts`, `useDraft`, `useFileForm`,
  `applyPatch`, the UI components, the test helpers in `testing.ts`.
- **No leftovers.** Replaced code, old names, forwarding methods, compatibility shims and flags
  for old behavior are removed; callers, tests and docs are migrated.
- **No speculative structure.** No interface with one implementation "for later", no config knob
  nobody sets, no handling for states that cannot occur.

## 3. Complexity

Look closer when a function is longer than about 50 lines, nests more than three levels, takes more
than three positional parameters, or takes a boolean that switches its behavior; or when a file
passes about 500 lines while gaining another responsibility.

It is a finding when you can name the responsibilities that should be separate, for example
"validates, persists, renders, and notifies", or when a reader has to hold too much state to follow
it. Suggest the split along those responsibilities, with names.

Also look for:

- The same logic written twice in the change, or a third copy of something that exists.
- Long `if` / `switch` chains over a type tag that a discriminated union or a lookup table would
  express directly.
- Conditions built from several negations or flags that a well-named helper would explain.

## 4. Readability

- **Names** say what something is in the domain vocabulary: post, draft, note, page, tag, site,
  link, notice, group, revision, publish, blob sha. The same thing has the same name everywhere.
  Booleans read as predicates (`isLocked`, `hasDraft`); units are in names (`delayMs`).
- **Types carry meaning.** States are discriminated unions rather than bags of optional fields.
  No `any`; `as` casts only at validated boundaries. `readonly` on deps, records, and inputs that
  are not mutated.
- **Control flow** uses early returns instead of deep nesting; no clever one-liners that need a
  second read.
- **Constants** that matter (limits, sizes, delays) are named, with units.
- **Comments** explain why something is done or what a contract guarantees, not what the next line
  does. A public class or function with a non-obvious contract has a doc comment. No commented-out
  code, no `TODO` without context.
- **No dead code**: unused exports, parameters, branches, or fields introduced or left behind.

## 5. API conventions

### HTTP (studio)

- Every route is declared in `apps/studio/src/server/http/contracts/<area>.ts` with `createRoute`
  and zod schemas, and registered with `router.openapi`. Handlers read input only through
  `c.req.valid(...)`. Schemas are named with `.meta({ id })`, never `.openapi()`.
- A route calls one service method and maps the result to its contract. Branching and business
  rules go into the service, where they can be tested without Hono.
- Paths use plural nouns (`/posts/{id}/revisions`). An operation that is not CRUD is
  `POST /<resource>/{id}/<verb>` (`/posts/{id}/publish`).
- JSON fields are camelCase. Responses are objects with named keys (`{ revisions }`,
  `{ themes }`), never bare arrays. Lists are paged: `items` with `total` (offset paging) or
  `next` (cursor paging).
- Creation returns 201, an action without a result 204, other successes 200. Failures throw
  `AppError` subclasses, which produce `{ error: <code>, message }`; every error status a route
  can return is declared in its contract. A client that must tell failures apart gets a specific
  `ErrorCode`.
- A contract change is regenerated (`bun run generate:api`) and the client migrated in the same
  change.

### TypeScript

- Exported functions and classes have explicit parameter and return types where inference would
  not make the contract obvious. Exports are the minimum the callers need.
- More than two optional parameters become an options object. Inputs and records are `readonly`.
- `exactOptionalPropertyTypes` is on: an absent field and a field set to `undefined` differ. Use
  `applyPatch` to clear optional fields in forms.

## 6. Async and lifecycle

- **Every promise is handled.** It is awaited, returned, or deliberately detached with `void` plus
  a `.catch` and a comment saying why it must not be awaited.
- **A function that returns a promise rejects instead of throwing.** Mark it `async` so validation
  failures become rejections.
- **No check-then-act across `await`.** Code that reads state, awaits, and then acts on what it
  read can interleave with another request. Make the write itself conditional (the sha and
  `updatedAt` checks) instead.
- **Waits on things outside the process** (GitHub, S3) report failures clearly; the studio does not
  retry silently except where documented (a moved branch in `GitHubStore`).
- **Everything started is stopped.** Timers, listeners and observers in the browser are released
  in the effect's cleanup; servers and child processes started by tests are stopped.
- **No timing-based coordination** in production code: no sleeps to wait for something else.

## 7. Dependencies

- A class with more than two collaborators takes a single `deps` object typed by a
  `<Name>Deps` interface, not a positional list.
- Dependencies are required by default. Optional only when there is a real default behavior,
  never to let a capability silently do nothing.
- Depend on the narrowest shape that is used (`Pick<SettingsService, "site">`, a small interface),
  so tests can pass a fake.
- No module-level mutable state or singletons in the studio server. Configuration is read in
  `platform/config.ts` and passed in; nothing reads `process.env` deep inside modules.
- External effects that tests need to control (fetch, clock, git) are injectable.
- A new package is justified (not trivially written in a few lines, maintained), added with Bun,
  and `bun.lock` is updated. Nothing that downloads browsers or other heavy binaries.

## 8. Errors

- Failures the author sees are `AppError` subclasses from `domain/errors.ts` with a specific code,
  not bare `Error` or string matching. Messages are Chinese and name what is involved (the file,
  the slug, the group).
- Errors are not swallowed. A `catch` either handles the failure meaningfully, or adds context and
  rethrows, or is a boundary that logs once.
- No silent fallback that hides a broken configuration or content file; fail with a clear
  message. The build fails on invalid content rather than skipping it.
- Messages never contain passwords, tokens, or keys.

## 9. Logging

- The studio server logs through the injected `Logger`; no `console.*` outside `platform/logger.ts`
  (and scripts or build-time code that report progress).
- Messages are short, lowercase, static phrases (`"content file skipped"`); variable data goes in
  structured fields (`{ path, error }`), not string interpolation.
- Levels: `debug` for detail useful only when diagnosing, `info` for lifecycle milestones, `warn`
  for recovered or degraded situations, `error` for failures that need attention.
- A failure is logged once, where it is handled.
- Never log passwords, tokens, S3 keys, or authorization headers.

## 10. Tests

Judge with the `blog-testing` skill. In short:

- Every behavior change has a test, and every fix a regression test that would fail without it.
- The test exercises the rule at the object that owns it (a service, `Drafts`, a store, a
  renderer function), and through HTTP only for what the HTTP layer adds.
- Existing tests were not deleted or loosened just to make the change pass.
- Tests clean up what they start.

## 11. Content, security, and hygiene

- **Content**: a change to a schema in `@blog/content` keeps every file in `examples/content/`
  valid (`test/content.test.ts`), keeps older content readable, bumps `CONTENT_FORMAT`, and is
  reflected in the studio's forms and contracts. Content repositories follow releases, so a
  change that needs them to act is a major version.
- **Encryption**: passwords live only in `ENCRYPTION_GROUPS`; nothing from a locked post (text,
  headings, search index, OG card) reaches the built site unencrypted.
- **Studio**: no route bypasses the guard; untrusted input is not joined into file paths or git
  arguments without validation (`COMMIT_PATTERN`, ids, the store's path check).
- **Hygiene**: no generated output (`dist/`, `.astro/`), local data (`apps/studio/data/`), `.env`
  files, or secrets; no hand edits to `openapi.json` or `schema.gen.ts`; docs describing changed
  behavior are updated.
