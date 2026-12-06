/** Test helpers: a temporary content repository and the studio wired the way `main.ts` does. */
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { serialize } from "@blog/content";
import type { Clock } from "./domain/clock";
import { createApp } from "./http/app";
import { ContentIndex } from "./platform/content/content-index";
import { LocalStore } from "./platform/content/local";
import type { ContentStore } from "./platform/content/types";
import { openDb } from "./platform/db/client";
import { Drafts } from "./platform/drafts";
import { Logger } from "./platform/logger";
import type { MediaStorage } from "./platform/media/s3";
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

export const SITE = {
  title: "Test",
  description: "",
  author: "Me",
  url: "https://blog.test",
  timezone: "Asia/Shanghai",
  themes: { mode: "single", include: ["github-light"], default: "github-light" },
  encryptionGroups: [{ id: "friends", hint: "" }],
};

export const doc = (text: string) => ({
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const run = (cwd: string, args: string[]) => {
  const result = Bun.spawnSync(["git", ...args], { cwd, stdout: "ignore", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
};

/** A temporary git repository with `content/site.json` committed. */
export async function tempRepo(files: Record<string, unknown> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "studio-"));
  for (const [path, value] of Object.entries({ "content/site.json": SITE, ...files })) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), serialize(value));
  }
  run(root, ["init", "-q", "-b", "main"]);
  run(root, ["config", "user.email", "test@example.com"]);
  run(root, ["config", "user.name", "Test"]);
  run(root, ["add", "."]);
  run(root, ["commit", "-q", "-m", "init"]);
  return root;
}

/** A clock that starts at `start` and moves one second forward on every call. */
export function steppingClock(start = "2026-12-06T02:00:00Z"): Clock {
  let time = Date.parse(start);
  return () => {
    time += 1000;
    return new Date(time);
  };
}

/** A logger that drops everything. */
export const silentLogger = () => new Logger({ sink: () => {} });

/**
 * The studio's services over a local git repository at `root` (or `options.store`) and an
 * in-memory database, wired like `main.ts`.
 */
export function createStudio(
  root: string,
  options: {
    now?: Clock;
    storage?: MediaStorage | null;
    store?: ContentStore;
    /** The GitHub login; without it, STUDIO_AUTH=off. */
    github?: AuthServiceDeps["github"];
  } = {},
) {
  const now = options.now ?? steppingClock();
  const store = options.store ?? new LocalStore(root, true);
  const db = openDb(":memory:");
  const logger = silentLogger();
  const drafts = new Drafts(db, now);
  const index = new ContentIndex({ db, store, logger });
  const settings = new SettingsService({ store });
  const catalog = new ContentCatalog({ store, index });
  const references = new ReferenceService({ catalog });
  const auth = new AuthService({
    sessions: new Sessions(db),
    github: options.github ?? null,
    now,
    logger,
  });
  const media = new MediaService({ storage: options.storage ?? null, prefix: "media", now });
  return {
    auth,
    store,
    drafts,
    logger,
    settings,
    media,
    references,
    posts: new PostService({ store, drafts, catalog, references, settings, now }),
    notes: new NoteService({ store, catalog, references, settings, now }),
    about: new AboutService({ store, drafts, references, now }),
    preview: new PreviewService({ settings, catalog }),
    status: new StatusService({ store, target: { store: "local", repo: root }, media, logger }),
  };
}

export type TestStudio = ReturnType<typeof createStudio>;

/** The HTTP app over `studio`, accepting the host `studio.test`. */
export function createTestApp(studio: TestStudio) {
  return createApp({ ...studio, https: false, hosts: ["studio.test"] });
}
