import { eq, inArray } from "drizzle-orm";
import { type Db, MAX_BOUND_PARAMS } from "./db/db";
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

  /** Puts posts in a category; null takes them out of every category. */
  async set(postIds: readonly string[], categoryId: string | null): Promise<void> {
    for (let i = 0; i < postIds.length; i += IDS_PER_STATEMENT) {
      const ids = postIds.slice(i, i + IDS_PER_STATEMENT);
      await this.db.delete(postCategories).where(inArray(postCategories.postId, ids)).run();
      if (categoryId === null) continue;
      const rows = ids.map((postId) => ({ postId, categoryId }));
      await this.db.insert(postCategories).values(rows).run();
    }
  }
}
