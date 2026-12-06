import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "./schema";

/**
 * The studio's database, asynchronous whatever is underneath: a SQLite file under Bun
 * (`sqlite.ts`), D1 on Cloudflare Workers (`d1.ts`). Code using it keeps to what both allow:
 * awaited queries, at most `MAX_BOUND_PARAMS` parameters per statement, no interactive
 * transactions, and writes that check their own preconditions (`WHERE … RETURNING`) instead of
 * read-then-write.
 */
export type Db = BaseSQLiteDatabase<"async", unknown, typeof schema>;

/** D1's limit of bound parameters per statement; the SQLite driver enforces it too. */
export const MAX_BOUND_PARAMS = 100;
