/** Test helpers: a temporary content repository and the studio wired the way `main.ts` does. */
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { serialize } from "@blog/content";
import { createServices } from "./compose";
import type { Clock } from "./domain/clock";
import { createApp } from "./http/app";
import { LocalStore } from "./platform/content/local";
import type { ContentStore } from "./platform/content/types";
import { openDb } from "./platform/db/sqlite";
import { Logger } from "./platform/logger";
import type { MediaStorage } from "./platform/media/s3";
import type { AuthServiceDeps } from "./services/auth";

export const SITE = {
  title: "Test",
  description: "",
  author: "Me",
  timezone: "Asia/Shanghai",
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

/** A temporary git repository with `content/site.json` committed; `null` leaves a file out. */
export async function tempRepo(files: Record<string, unknown> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "studio-"));
  for (const [path, value] of Object.entries({ "content/site.json": SITE, ...files })) {
    if (value === null) continue;
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), serialize(value));
  }
  run(root, ["init", "-q", "-b", "main"]);
  run(root, ["config", "user.email", "test@example.com"]);
  run(root, ["config", "user.name", "Test"]);
  run(root, ["add", "."]);
  run(root, ["commit", "-q", "--allow-empty", "-m", "init"]);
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
  return createServices({
    db: openDb(":memory:"),
    store: options.store ?? new LocalStore(root, true),
    target: { store: "local", repo: root },
    storage: options.storage ?? null,
    mediaPrefix: "media",
    siteUrl: "https://blog.test",
    github: options.github ?? null,
    now: options.now ?? steppingClock(),
    logger: silentLogger(),
  });
}

export type TestStudio = ReturnType<typeof createStudio>;

/** The HTTP app over `studio`, accepting the host `studio.test`. */
export function createTestApp(studio: TestStudio) {
  return createApp({ ...studio, https: false, hosts: ["studio.test"] });
}
