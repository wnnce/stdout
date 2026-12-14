import { inArray, sql } from "drizzle-orm";
import { mapLimited } from "../../domain/async";
import { type Db, MAX_BOUND_PARAMS, slices, startsWith } from "../db/db";
import { contentIndex } from "../db/schema";
import type { Logger } from "../logger";
import type { ContentStore, StoredFile } from "./types";

export interface ContentIndexDeps {
  readonly db: Db;
  readonly store: Pick<ContentStore, "load">;
  readonly logger: Logger;
}

type IndexRow = typeof contentIndex.$inferSelect;

/** Store reads in flight at once while filling the index (GitHub allows some parallelism). */
const LOAD_CONCURRENCY = 8;
/** Paths bound in one `IN (…)` list. */
const PATHS_PER_STATEMENT = MAX_BOUND_PARAMS - 10;
/** Rows in one insert: each binds its path, sha and data. */
const ROWS_PER_INSERT = Math.floor(MAX_BOUND_PARAMS / 3);

/**
 * Summaries of content files, cached in SQLite by blob sha: each file version is read from the
 * store once (one GitHub API call), later listings only compare shas. A pure cache: dropping the
 * table only makes the next listing slower.
 */
export class ContentIndex {
  constructor(private readonly deps: ContentIndexDeps) {}

  /**
   * The summary of every file of `dir`, given its full listing, in that order. One query reads
   * the directory's rows; rows of files no longer listed are dropped.
   */
  async directory<T>(
    dir: string,
    files: readonly StoredFile[],
    summarize: (raw: unknown) => T | null,
  ): Promise<T[]> {
    const rows = await this.deps.db
      .select()
      .from(contentIndex)
      .where(startsWith(contentIndex.path, `${dir}/`))
      .all();
    await this.dropStale(
      rows.map((row) => row.path),
      files,
    );
    return this.complete(files, rows, summarize);
  }

  /**
   * The summary of each of some files (a month of notes), in the order given. Files whose
   * summary is null (they do not parse) are left out and logged; the site build reports them.
   */
  async summaries<T>(
    files: readonly StoredFile[],
    summarize: (raw: unknown) => T | null,
  ): Promise<T[]> {
    const rows: IndexRow[] = [];
    for (const paths of slices(
      files.map((f) => f.path),
      PATHS_PER_STATEMENT,
    )) {
      rows.push(
        ...(await this.deps.db
          .select()
          .from(contentIndex)
          .where(inArray(contentIndex.path, paths))
          .all()),
      );
    }
    return this.complete(files, rows, summarize);
  }

  /** Drops the rows of `dir` whose file is not in `present` (its full listing). */
  async prune(dir: string, present: readonly StoredFile[]): Promise<void> {
    const rows = await this.deps.db
      .select({ path: contentIndex.path })
      .from(contentIndex)
      .where(startsWith(contentIndex.path, `${dir}/`))
      .all();
    await this.dropStale(
      rows.map((row) => row.path),
      present,
    );
  }

  /** Deletes the rows among `cached` (paths) whose file is not in `present`. */
  private async dropStale(cached: readonly string[], present: readonly StoredFile[]) {
    const keep = new Set(present.map((f) => f.path));
    const stale = cached.filter((path) => !keep.has(path));
    for (const paths of slices(stale, PATHS_PER_STATEMENT)) {
      await this.deps.db.delete(contentIndex).where(inArray(contentIndex.path, paths)).run();
    }
  }

  /** Summaries for `files` from the cached `rows`, loading and storing the ones missing. */
  private async complete<T>(
    files: readonly StoredFile[],
    rows: readonly IndexRow[],
    summarize: (raw: unknown) => T | null,
  ): Promise<T[]> {
    const { db, store, logger } = this.deps;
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
    const fresh: IndexRow[] = [];
    for (const { file, entry } of loaded) {
      if (entry === null) {
        logger.warn("content file skipped", { path: file.path });
        continue;
      }
      const row = { path: file.path, sha: file.sha, data: JSON.stringify(entry) };
      fresh.push(row);
      cached.set(file.path, row);
    }
    for (const batch of slices(fresh, ROWS_PER_INSERT)) {
      await db
        .insert(contentIndex)
        .values(batch)
        .onConflictDoUpdate({
          target: contentIndex.path,
          set: { sha: sql`excluded.sha`, data: sql`excluded.data` },
        })
        .run();
    }
    const out: T[] = [];
    for (const file of files) {
      const row = cached.get(file.path);
      if (row?.sha === file.sha) out.push(JSON.parse(row.data) as T);
    }
    return out;
  }
}
