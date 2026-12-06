import { inArray, like } from "drizzle-orm";
import { type Db, MAX_BOUND_PARAMS } from "../db/client";
import { contentIndex } from "../db/schema";
import type { Logger } from "../logger";
import type { ContentStore, StoredFile } from "./types";

export interface ContentIndexDeps {
  readonly db: Db;
  readonly store: Pick<ContentStore, "load">;
  readonly logger: Logger;
}

/**
 * Summaries of content files, cached in SQLite by blob sha: each file version is read from the
 * store once (one GitHub API call), later listings only compare shas. A pure cache: dropping the
 * table only makes the next listing slower.
 */
export class ContentIndex {
  constructor(private readonly deps: ContentIndexDeps) {}

  /**
   * The summary of each file, in the order given. Files whose summary is null (they do not
   * parse) are left out and logged; the site build reports them properly.
   */
  async summaries<T>(
    files: readonly StoredFile[],
    summarize: (raw: unknown) => T | null,
  ): Promise<T[]> {
    const { db, store, logger } = this.deps;
    const rows = [];
    for (const paths of chunks(files.map((f) => f.path))) {
      rows.push(
        ...(await db.select().from(contentIndex).where(inArray(contentIndex.path, paths)).all()),
      );
    }
    const cached = new Map(rows.map((row) => [row.path, row]));
    const missing = files.filter((file) => cached.get(file.path)?.sha !== file.sha);
    const loaded = await mapLimited(missing, LOAD_CONCURRENCY, async (file) => {
      try {
        return { file, entry: summarize(JSON.parse(await store.load(file))) };
      } catch (error) {
        logger.warn("content file unreadable", { path: file.path, error });
        return { file, entry: null };
      }
    });
    for (const { file, entry } of loaded) {
      if (entry === null) {
        logger.warn("content file skipped", { path: file.path });
        continue;
      }
      const data = JSON.stringify(entry);
      await db
        .insert(contentIndex)
        .values({ path: file.path, sha: file.sha, data })
        .onConflictDoUpdate({ target: contentIndex.path, set: { sha: file.sha, data } })
        .run();
      cached.set(file.path, { path: file.path, sha: file.sha, data });
    }
    const out: T[] = [];
    for (const file of files) {
      const row = cached.get(file.path);
      if (row?.sha === file.sha) out.push(JSON.parse(row.data) as T);
    }
    return out;
  }

  /**
   * Drops the rows under `dir` whose file is no longer in `present`. Reads the cached paths and
   * deletes the stale ones in batches: `NOT IN (every path)` would exceed the parameter limit.
   */
  async prune(dir: string, present: readonly StoredFile[]): Promise<void> {
    const { db } = this.deps;
    const keep = new Set(present.map((f) => f.path));
    const cached = await db
      .select({ path: contentIndex.path })
      .from(contentIndex)
      .where(like(contentIndex.path, `${dir}/%`))
      .all();
    const stale = cached.map((row) => row.path).filter((path) => !keep.has(path));
    for (const paths of chunks(stale)) {
      await db.delete(contentIndex).where(inArray(contentIndex.path, paths)).run();
    }
  }
}

/** `items` in slices small enough to bind each slice as one statement's parameters. */
function chunks<T>(items: readonly T[]): T[][] {
  const size = MAX_BOUND_PARAMS - 10;
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Store reads in flight at once while filling the index (GitHub allows some parallelism). */
const LOAD_CONCURRENCY = 8;

/** Runs `fn` over `items` with at most `limit` calls in flight. */
async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
