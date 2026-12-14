import { eq, inArray } from "drizzle-orm";
import { type Db, MAX_BOUND_PARAMS, slices } from "./db/db";
import { postCategories } from "./db/schema";

/** Two parameters per inserted row: well within `MAX_BOUND_PARAMS`. */
const IDS_PER_STATEMENT = Math.floor(MAX_BOUND_PARAMS / 2) - 5;

/**
 * Categories of posts that exist only as drafts (Design 07). Published posts keep theirs in
 * their files; this table is never consulted for them.
 */
export class PostCategories {
  constructor(private readonly db: Db) {}

  async get(postId: string): Promise<string | null> {
    const row = await this.db
      .select()
      .from(postCategories)
      .where(eq(postCategories.postId, postId))
      .get();
    return row?.categoryId ?? null;
  }

  /** Every recorded category by post id. */
  async all(): Promise<Map<string, string>> {
    const rows = await this.db.select().from(postCategories).all();
    return new Map(rows.map((row) => [row.postId, row.categoryId]));
  }

  /** Puts posts in a category; null takes them out of every category. One statement per slice. */
  async set(postIds: readonly string[], categoryId: string | null): Promise<void> {
    for (const ids of slices(postIds, IDS_PER_STATEMENT)) {
      if (categoryId === null) {
        await this.db.delete(postCategories).where(inArray(postCategories.postId, ids)).run();
      } else {
        await this.db
          .insert(postCategories)
          .values(ids.map((postId) => ({ postId, categoryId })))
          .onConflictDoUpdate({ target: postCategories.postId, set: { categoryId } })
          .run();
      }
    }
  }
}
