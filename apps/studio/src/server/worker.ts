/**
 * Studio entry on Cloudflare Workers: D1 for the database (migrated by `wrangler d1 migrations
 * apply`), content on GitHub, and the built client from the static-assets binding. Configured by
 * the Worker's variables and secrets, which the deploy action (`deploy/`) generates and uploads.
 * `main.ts` is the entry under Bun; both wire the services through `compose.ts`.
 */
import type { OpenAPIHono } from "@hono/zod-openapi";
import { createServices, githubLoginFromEnv, storageFromEnv } from "./compose";
import { systemClock } from "./domain/clock";
import { createApp } from "./http/app";
import { parseEnv } from "./platform/config";
import { GitHubStore } from "./platform/content/github";
import { type D1Binding, openD1 } from "./platform/db/d1";
import { Logger } from "./platform/logger";

/** The Worker's bindings: D1, the static assets, and the variables and secrets (strings). */
export interface WorkerEnv {
  readonly DB: D1Binding;
  readonly ASSETS: { readonly fetch: (request: Request) => Promise<Response> };
  readonly [name: string]: unknown;
}

/** Built on the first request and kept for the isolate's life: bindings do not change. */
let app: OpenAPIHono | undefined;

function build(bindings: WorkerEnv): OpenAPIHono {
  const strings = Object.fromEntries(
    Object.entries(bindings).filter((entry): entry is [string, string] => {
      return typeof entry[1] === "string";
    }),
  );
  // A Worker has no file system or git: content is always on GitHub.
  const env = parseEnv({ ...strings, NODE_ENV: "production", CONTENT_STORE: "github" });
  const { STUDIO_CONTENT_TOKEN, CONTENT_REPO, STUDIO_PUBLIC_URL } = env;
  if (!STUDIO_CONTENT_TOKEN || !CONTENT_REPO) {
    throw new Error("STUDIO_CONTENT_TOKEN and CONTENT_REPO are required");
  }
  if (!STUDIO_PUBLIC_URL) throw new Error("STUDIO_PUBLIC_URL is required on Workers");
  // A Worker is on the public internet: never without a login.
  if (env.STUDIO_AUTH !== "github") throw new Error("STUDIO_AUTH must be github on Workers");

  const logger = new Logger({ level: env.LOG_LEVEL });
  const services = createServices({
    db: openD1(bindings.DB),
    store: new GitHubStore(STUDIO_CONTENT_TOKEN, CONTENT_REPO, env.CONTENT_BRANCH),
    target: { store: "github", repo: CONTENT_REPO },
    storage: storageFromEnv(env),
    mediaPrefix: env.S3_PREFIX,
    siteUrl: env.SITE_URL,
    github: githubLoginFromEnv(env),
    now: systemClock,
    logger,
  });
  const studio = createApp({
    ...services,
    https: STUDIO_PUBLIC_URL.startsWith("https:"),
    // Only the public URL: the *.workers.dev address and any other host are refused.
    hosts: [new URL(STUDIO_PUBLIC_URL).host],
  });
  // Everything outside /api is the client; the assets binding answers client routes with
  // index.html (`not_found_handling`). Going through the app adds the security headers.
  studio.get("*", (c) => bindings.ASSETS.fetch(c.req.raw));
  return studio;
}

function handle(request: Request, bindings: WorkerEnv): Response | Promise<Response> {
  try {
    app ??= build(bindings);
  } catch (error) {
    // Uncaught, this would only be Cloudflare's error 1101. The message names the variables
    // (never their values); the next request tries again, after the settings are fixed.
    const reason = error instanceof Error ? error.message : String(error);
    new Logger().error("studio cannot start", { reason });
    return new Response(`studio 无法启动：${reason}`, {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return app.fetch(request);
}

export default { fetch: handle };
