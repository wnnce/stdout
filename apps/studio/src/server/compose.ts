/**
 * Wiring shared by the two entries (`main.ts` under Bun, `worker.ts` on Cloudflare Workers) and
 * `testing.ts`: the services over a database, a content store and the outside services. Each
 * entry only decides what those are.
 */
import type { Clock } from "./domain/clock";
import type { Env } from "./platform/config";
import { ContentIndex } from "./platform/content/content-index";
import { FormatGuardedStore } from "./platform/content/format-guard";
import type { ContentStore } from "./platform/content/types";
import type { Db } from "./platform/db/db";
import { Drafts } from "./platform/drafts";
import { PostCategories } from "./platform/post-categories";
import { GitHubOAuth } from "./platform/github-oauth";
import type { Logger } from "./platform/logger";
import { type MediaStorage, S3Storage } from "./platform/media/s3";
import { ApiKeys } from "./platform/api-keys";
import { Sessions } from "./platform/sessions";
import { AboutService } from "./services/about";
import { AccessService } from "./services/access";
import { AgentService } from "./services/agent";
import { ApiKeyService } from "./services/api-keys";
import { AuthService, type AuthServiceDeps } from "./services/auth";
import { ContentCatalog } from "./services/catalog";
import { CategoryService } from "./services/categories";
import { ExportService } from "./services/export";
import { MediaService } from "./services/media";
import { NoteService } from "./services/notes";
import { OrganizeService } from "./services/organize";
import { PostService } from "./services/posts";
import { PreviewService } from "./services/preview";
import { ReferenceService } from "./services/references";
import { SeriesService } from "./services/series";
import { SettingsService } from "./services/settings";
import { StatusService } from "./services/status";

export interface StudioParts {
  readonly db: Db;
  readonly store: ContentStore;
  /** Where content is published, as the status page shows it. */
  readonly target: { readonly store: string; readonly repo: string };
  /** Null turns media uploads off. */
  readonly storage: MediaStorage | null;
  readonly mediaPrefix: string;
  /** The live site's origin (`SITE_URL`). */
  readonly siteUrl: string;
  /** Null when STUDIO_AUTH=off. */
  readonly github: AuthServiceDeps["github"];
  readonly now: Clock;
  readonly logger: Logger;
}

export function createServices(parts: StudioParts) {
  const { db, now, logger } = parts;
  // Every write first checks content/format.json (Design 05).
  const store = new FormatGuardedStore(parts.store);
  const drafts = new Drafts(db, now);
  const index = new ContentIndex({ db, store, logger });
  const settings = new SettingsService({ store });
  const catalog = new ContentCatalog({ store, index });
  const categories = new CategoryService({ store });
  const postCategories = new PostCategories(db);
  const references = new ReferenceService({ catalog, categories });
  const series = new SeriesService({ store, catalog });
  const media = new MediaService({ storage: parts.storage, prefix: parts.mediaPrefix, now });
  const auth = new AuthService({ sessions: new Sessions(db), github: parts.github, now, logger });
  const apiKeys = new ApiKeyService({ keys: new ApiKeys(db), now, logger });
  const posts = new PostService({
    store,
    drafts,
    catalog,
    settings,
    series,
    categories,
    postCategories,
    now,
  });
  const exporter = new ExportService({
    posts,
    catalog,
    categories,
    series,
    siteUrl: parts.siteUrl,
  });
  const organize = new OrganizeService({
    store,
    catalog,
    categories,
    drafts,
    postCategories,
    posts,
  });
  const notes = new NoteService({ store, catalog, references, settings, now });
  return {
    auth,
    apiKeys,
    access: new AccessService({ auth, keys: apiKeys }),
    store,
    drafts,
    logger,
    settings,
    series,
    categories,
    organize,
    media,
    references,
    posts,
    notes,
    exporter,
    agent: new AgentService({
      posts,
      notes,
      exporter,
      settings,
      series,
      organize,
      catalog,
      siteUrl: parts.siteUrl,
    }),
    about: new AboutService({ store, drafts, references, now }),
    preview: new PreviewService({ catalog, siteUrl: parts.siteUrl }),
    status: new StatusService({ store, target: parts.target, media, logger }),
  };
}

export type StudioServices = ReturnType<typeof createServices>;

/** S3 storage when every S3 setting is there; otherwise null, and uploads are off. */
export function storageFromEnv(env: Env): MediaStorage | null {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, MEDIA_BASE_URL } = env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY || !MEDIA_BASE_URL) {
    return null;
  }
  return new S3Storage({
    endpoint: S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: S3_BUCKET,
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
    publicUrl: MEDIA_BASE_URL,
  });
}

/** The GitHub login when STUDIO_AUTH=github (`parseEnv` has checked its settings are there). */
export function githubLoginFromEnv(env: Env): AuthServiceDeps["github"] {
  if (env.STUDIO_AUTH !== "github") return null;
  const clientId = env.STUDIO_OAUTH_CLIENT_ID;
  const clientSecret = env.STUDIO_OAUTH_CLIENT_SECRET;
  const allowedUserId = env.STUDIO_GITHUB_USER_ID;
  const publicUrl = env.STUDIO_PUBLIC_URL;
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
