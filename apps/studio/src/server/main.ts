/**
 * Studio entry (`bun src/server/main.ts`) and composition root: reads the configuration, builds
 * the stores and services, and serves the API (and, in production, the built client).
 */
import { resolve } from "node:path";
import { systemClock } from "./domain/clock";
import { createApp } from "./http/app";
import { serveClient } from "./http/spa";
import { parseEnv } from "./platform/config";
import { ContentIndex } from "./platform/content/content-index";
import { GitHubStore } from "./platform/content/github";
import { LocalStore } from "./platform/content/local";
import type { ContentStore } from "./platform/content/types";
import { openDb } from "./platform/db/client";
import { GitHubOAuth } from "./platform/github-oauth";
import { Drafts } from "./platform/drafts";
import { Logger } from "./platform/logger";
import { S3Storage } from "./platform/media/s3";
import { Sessions } from "./platform/sessions";
import { AboutService } from "./services/about";
import { AuthService, type AuthServiceDeps } from "./services/auth";
import { ContentCatalog } from "./services/catalog";
import { MediaService } from "./services/media";
import { NoteService } from "./services/notes";
import { PostService } from "./services/posts";
import { PreviewService } from "./services/preview";
import { ReferenceService } from "./services/references";
import { SettingsService } from "./services/settings";
import { StatusService } from "./services/status";

const env = parseEnv();
const logger = new Logger({ level: env.LOG_LEVEL });
const db = openDb(env.DATABASE_PATH);
const now = systemClock;

let store: ContentStore;
let target: { store: string; repo: string };
if (env.CONTENT_STORE === "github" && env.GITHUB_TOKEN && env.GITHUB_REPO) {
  store = new GitHubStore(env.GITHUB_TOKEN, env.GITHUB_REPO, env.GITHUB_BRANCH);
  target = { store: "github", repo: env.GITHUB_REPO };
} else {
  store = new LocalStore(env.LOCAL_ROOT, env.LOCAL_GIT_COMMIT === "1");
  target = { store: "local", repo: env.LOCAL_ROOT };
}

const storage =
  env.S3_ENDPOINT &&
  env.S3_BUCKET &&
  env.S3_ACCESS_KEY_ID &&
  env.S3_SECRET_ACCESS_KEY &&
  env.MEDIA_BASE_URL
    ? new S3Storage({
        endpoint: env.S3_ENDPOINT,
        region: env.S3_REGION,
        bucket: env.S3_BUCKET,
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        publicUrl: env.MEDIA_BASE_URL,
      })
    : null;

/** The GitHub login, when STUDIO_AUTH=github (`parseEnv` has checked its settings are there). */
function githubLogin(): AuthServiceDeps["github"] {
  const clientId = env.GITHUB_OAUTH_CLIENT_ID;
  const clientSecret = env.GITHUB_OAUTH_CLIENT_SECRET;
  const allowedUserId = env.STUDIO_GITHUB_USER_ID;
  const publicUrl = env.STUDIO_PUBLIC_URL;
  if (env.STUDIO_AUTH !== "github") return null;
  if (!clientId || !clientSecret || !allowedUserId || !publicUrl) {
    throw new Error("STUDIO_AUTH=github is missing its settings");
  }
  const oauth = new GitHubOAuth({
    clientId,
    clientSecret,
    githubUrl: env.GITHUB_URL,
    apiUrl: env.GITHUB_API_URL,
  });
  return { oauth, allowedUserId, publicUrl };
}

const auth = new AuthService({ sessions: new Sessions(db), github: githubLogin(), now, logger });
const drafts = new Drafts(db, now);
const index = new ContentIndex({ db, store, logger });
const settings = new SettingsService({ store });
const catalog = new ContentCatalog({ store, index });
const references = new ReferenceService({ catalog });
const media = new MediaService({ storage, prefix: env.S3_PREFIX, now });

const port = env.PORT;
const names = [env.HOST, ...env.ALLOWED_HOSTS.split(",")].map((h) => h.trim()).filter(Boolean);
// In development the browser talks to the Vite server on :5173, which proxies /api here.
const ports = env.NODE_ENV === "development" ? [port, 5173] : [port];
const hosts = names.flatMap((name) => [name, ...ports.map((p) => `${name}:${p}`)]);
// Requests through the public URL (a tunnel or proxy) carry its host.
if (env.STUDIO_PUBLIC_URL) hosts.push(new URL(env.STUDIO_PUBLIC_URL).host);

const app = createApp({
  auth,
  https: env.STUDIO_PUBLIC_URL?.startsWith("https:") ?? false,
  posts: new PostService({ store, drafts, catalog, references, settings, now }),
  notes: new NoteService({ store, catalog, references, settings, now }),
  about: new AboutService({ store, drafts, references, now }),
  settings,
  media,
  preview: new PreviewService({ settings, catalog }),
  references,
  status: new StatusService({ store, target, media, logger }),
  hosts,
  logger,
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
