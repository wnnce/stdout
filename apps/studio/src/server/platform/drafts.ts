import { eq, like } from "drizzle-orm";
import type { Clock } from "../domain/clock";
import { ConflictError, ErrorCode } from "../domain/errors";
import type { Db } from "./db/client";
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

/**
 * The draft table. Every write gets a strictly increasing `updatedAt`, which editors send back
 * on their next save: a different value means the draft was saved elsewhere in between.
 */
export class Drafts {
  constructor(
    private readonly db: Db,
    private readonly now: Clock,
  ) {}

  get(key: string): DraftRecord | null {
    const row = this.db.select().from(drafts).where(eq(drafts.key, key)).get();
    return row ? toRecord(row) : null;
  }

  /** Drafts whose key starts with `prefix`. */
  list(prefix: string): DraftRecord[] {
    return this.db
      .select()
      .from(drafts)
      .where(like(drafts.key, `${prefix}%`))
      .all()
      .map(toRecord);
  }

  /**
   * Saves the editor's copy when nobody saved since `expectedUpdatedAt` (null: the editor
   * started from the published file). `baseSha` applies only when the draft is created.
   */
  save(
    key: string,
    data: unknown,
    options: { expectedUpdatedAt: number | null; baseSha: string | null },
  ): number {
    const current = this.get(key);
    if ((current?.updatedAt ?? null) !== options.expectedUpdatedAt) {
      throw new ConflictError("草稿在别处被修改过，请刷新后再编辑", ErrorCode.DRAFT_CONFLICT);
    }
    return this.write(key, data, current, current ? current.baseSha : options.baseSha);
  }

  /**
   * Replaces a draft without the conflict check, for server-side changes (restoring a
   * revision, unpublishing). Without `baseSha`, an existing draft keeps its own.
   */
  put(key: string, data: unknown, options: { baseSha?: string | null } = {}): number {
    const current = this.get(key);
    const baseSha = options.baseSha !== undefined ? options.baseSha : (current?.baseSha ?? null);
    return this.write(key, data, current, baseSha);
  }

  delete(key: string): void {
    this.db.delete(drafts).where(eq(drafts.key, key)).run();
  }

  private write(
    key: string,
    data: unknown,
    current: DraftRecord | null,
    baseSha: string | null,
  ): number {
    const updatedAt = Math.max(this.now().getTime(), (current?.updatedAt ?? 0) + 1);
    const json = JSON.stringify(data);
    this.db
      .insert(drafts)
      .values({ key, data: json, baseSha, createdAt: updatedAt, updatedAt })
      .onConflictDoUpdate({ target: drafts.key, set: { data: json, baseSha, updatedAt } })
      .run();
    return updatedAt;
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
