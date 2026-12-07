/**
 * Studio entry under Bun (`bun src/server/main.ts`): SQLite for the database, content in a local
 * directory or on GitHub, and, in production, the built client. `worker.ts` is the entry on
 * Cloudflare Workers; both wire the services through `compose.ts`.
 */
import { resolve } from "node:path";
import { createServices, githubLoginFromEnv, storageFromEnv } from "./compose";
import { systemClock } from "./domain/clock";
import { createApp } from "./http/app";
import { serveClient } from "./http/spa";
import { parseEnv } from "./platform/config";
import { GitHubStore } from "./platform/content/github";
import { LocalStore } from "./platform/content/local";
import type { ContentStore } from "./platform/content/types";
import { openDb } from "./platform/db/sqlite";
import { Logger } from "./platform/logger";

const env = parseEnv();
const logger = new Logger({ level: env.LOG_LEVEL });

let store: ContentStore;
let target: { store: string; repo: string };
if (env.CONTENT_STORE === "github" && env.STUDIO_CONTENT_TOKEN && env.CONTENT_REPO) {
  store = new GitHubStore(env.STUDIO_CONTENT_TOKEN, env.CONTENT_REPO, env.CONTENT_BRANCH);
  target = { store: "github", repo: env.CONTENT_REPO };
} else {
  const root = resolve(import.meta.dir, "../../../..", env.CONTENT_ROOT);
  store = new LocalStore(root, env.LOCAL_GIT_COMMIT === "1");
  target = { store: "local", repo: root };
}

const services = createServices({
  db: openDb(env.DATABASE_PATH),
  store,
  target,
  storage: storageFromEnv(env),
  mediaPrefix: env.S3_PREFIX,
  siteUrl: env.SITE_URL,
  github: githubLoginFromEnv(env),
  now: systemClock,
  logger,
});
const { auth, media } = services;

const port = env.PORT;
const names = [env.HOST, ...env.ALLOWED_HOSTS.split(",")].map((h) => h.trim()).filter(Boolean);
// In development the browser talks to the Vite server on :5173, which proxies /api here.
const ports = env.NODE_ENV === "development" ? [port, 5173] : [port];
const hosts = names.flatMap((name) => [name, ...ports.map((p) => `${name}:${p}`)]);
// Requests through the public URL (a tunnel or proxy) carry its host.
if (env.STUDIO_PUBLIC_URL) hosts.push(new URL(env.STUDIO_PUBLIC_URL).host);

const app = createApp({
  ...services,
  https: env.STUDIO_PUBLIC_URL?.startsWith("https:") ?? false,
  hosts,
});

if (env.NODE_ENV === "production") serveClient(app, resolve(import.meta.dir, "../../dist"));

Bun.serve({ hostname: env.HOST, port, fetch: app.fetch, maxRequestBodySize: 12 * 1024 * 1024 });
if (auth.mode === "off") {
  logger.warn("login is off: use the studio on a trusted network only", { auth: auth.mode });
}
logger.info("studio started", {
  auth: auth.mode,
  url: `http://${env.HOST}:${port}`,
  content: target.store,
  repo: target.repo,
  media: media.enabled,
});
