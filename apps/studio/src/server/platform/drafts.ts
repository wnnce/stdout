import { and, eq, sql } from "drizzle-orm";
import type { Clock } from "../domain/clock";
import { ConflictError, ErrorCode } from "../domain/errors";
import { type Db, startsWith } from "./db/db";
import { drafts } from "./db/schema";

/** Unpublished work: the editor's copy of one content file. */
export interface DraftRecord {
  readonly key: string;
  /** The parsed JSON; its owner validates it with its own schema. */
  readonly data: unknown;
  /** Blob sha of the file the draft started from; null for something never published. */
  readonly baseSha: string | null;
  readonly updatedAt: number;
}

/** A draft's summary (`Drafts.summaries`), not yet validated; null when none was stored. */
export interface DraftSummary {
  readonly key: string;
  readonly updatedAt: number;
  readonly summary: unknown;
}

/** What a write stores besides the draft: its summary for listings (null: not listed). */
export interface DraftContent {
  readonly data: unknown;
  readonly summary: unknown;
}

const conflict = () =>
  new ConflictError("草稿在别处被修改过，请刷新后再编辑", ErrorCode.DRAFT_CONFLICT);

/**
 * The draft table. Every write gets a strictly increasing `updatedAt`, which editors send back
 * on their next save: a different value means the draft was saved elsewhere in between. Each
 * write checks its precondition in the statement itself, so two saves racing (two tabs, or two
 * Workers instances) cannot both win.
 */
export class Drafts {
  constructor(
    private readonly db: Db,
    private readonly now: Clock,
  ) {}

  async get(key: string): Promise<DraftRecord | null> {
    const row = await this.db.select().from(drafts).where(eq(drafts.key, key)).get();
    return row ? toRecord(row) : null;
  }

  /** Whether there is a draft under `key`, without reading it. */
  async exists(key: string): Promise<boolean> {
    const row = await this.db
      .select({ key: drafts.key })
      .from(drafts)
      .where(eq(drafts.key, key))
      .get();
    return row !== undefined;
  }

  /** The keys of the drafts whose key starts with `prefix`. */
  async keys(prefix: string): Promise<string[]> {
    const rows = await this.db
      .select({ key: drafts.key })
      .from(drafts)
      .where(startsWith(drafts.key, prefix))
      .all();
    return rows.map((row) => row.key);
  }

  /**
   * The summary of each draft whose key starts with `prefix` (what `save` and `put` stored with
   * it), without the drafts themselves. The caller validates it.
   */
  async summaries(prefix: string): Promise<DraftSummary[]> {
    const rows = await this.db
      .select({ key: drafts.key, updatedAt: drafts.updatedAt, summary: drafts.summary })
      .from(drafts)
      .where(startsWith(drafts.key, prefix))
      .all();
    return rows.map((row) => ({
      key: row.key,
      updatedAt: row.updatedAt,
      summary: row.summary === null ? null : (JSON.parse(row.summary) as unknown),
    }));
  }

  /**
   * Saves the editor's copy when nobody saved since `expectedUpdatedAt` (null: there is no draft
   * yet, the editor started from the published file). `baseSha` applies only to a new draft.
   */
  async save(
    key: string,
    content: DraftContent,
    options: { expectedUpdatedAt: number | null; baseSha: string | null },
  ): Promise<number> {
    const { data, summary } = serialize(content);
    if (options.expectedUpdatedAt === null) {
      const updatedAt = this.now().getTime();
      const inserted = await this.db
        .insert(drafts)
        .values({ key, data, summary, baseSha: options.baseSha, createdAt: updatedAt, updatedAt })
        .onConflictDoNothing()
        .returning({ updatedAt: drafts.updatedAt });
      if (inserted.length === 0) throw conflict();
      return updatedAt;
    }
    const updatedAt = Math.max(this.now().getTime(), options.expectedUpdatedAt + 1);
    const updated = await this.db
      .update(drafts)
      .set({ data, summary, updatedAt })
      .where(and(eq(drafts.key, key), eq(drafts.updatedAt, options.expectedUpdatedAt)))
      .returning({ updatedAt: drafts.updatedAt });
    if (updated.length === 0) throw conflict();
    return updatedAt;
  }

  /**
   * Replaces a draft without the conflict check, for server-side changes (restoring a
   * revision, unpublishing). Without `baseSha`, an existing draft keeps its own.
   */
  async put(
    key: string,
    content: DraftContent,
    options: { baseSha?: string | null } = {},
  ): Promise<number> {
    const { data, summary } = serialize(content);
    const now = this.now().getTime();
    const [row] = await this.db
      .insert(drafts)
      .values({
        key,
        data,
        summary,
        baseSha: options.baseSha ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: drafts.key,
        set: {
          data,
          summary,
          // Still strictly increasing when the clock has not moved since the last write.
          updatedAt: sql`max(${now}, ${drafts.updatedAt} + 1)`,
          ...(options.baseSha !== undefined ? { baseSha: options.baseSha } : {}),
        },
      })
      .returning({ updatedAt: drafts.updatedAt });
    if (!row) throw new Error(`Draft ${key} was not written`);
    return row.updatedAt;
  }

  async delete(key: string): Promise<void> {
    await this.db.delete(drafts).where(eq(drafts.key, key)).run();
  }
}

function toRecord(row: typeof drafts.$inferSelect): DraftRecord {
  return {
    key: row.key,
    data: JSON.parse(row.data) as unknown,
    baseSha: row.baseSha,
    updatedAt: row.updatedAt,
  };
}

function serialize(content: DraftContent): { data: string; summary: string | null } {
  return {
    data: JSON.stringify(content.data),
    summary: content.summary === null ? null : JSON.stringify(content.summary),
  };
}
