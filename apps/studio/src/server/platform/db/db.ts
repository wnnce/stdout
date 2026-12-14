import { and, gte, lt, type SQL } from "drizzle-orm";
import type { BaseSQLiteDatabase, SQLiteColumn } from "drizzle-orm/sqlite-core";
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

/**
 * `column` starts with `prefix`, as a range on the column: it uses the column's index, where
 * `LIKE 'prefix%'` (case-insensitive in SQLite) scans the whole table.
 */
export function startsWith(column: SQLiteColumn, prefix: string): SQL {
  const last = prefix.charCodeAt(prefix.length - 1);
  const end = prefix.slice(0, -1) + String.fromCharCode(last + 1);
  return and(gte(column, prefix), lt(column, end)) as SQL;
}

/** `items` in slices of at most `size`, to stay within `MAX_BOUND_PARAMS` per statement. */
export function slices<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
