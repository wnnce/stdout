/** The studio's database under Bun: a SQLite file (or `:memory:`), migrated when opened. */
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { drizzle as drizzleBun } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { drizzle as drizzleProxy } from "drizzle-orm/sqlite-proxy";
import { type Db, MAX_BOUND_PARAMS } from "./db";
import * as schema from "./schema";

const MIGRATIONS = resolve(import.meta.dir, "../../../../drizzle");

/** Opens (and migrates) a SQLite database; `:memory:` for tests. */
export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  migrate(drizzleBun(sqlite), { migrationsFolder: MIGRATIONS });
  return drizzleProxy(
    async (sql, params, method) => {
      if (params.length > MAX_BOUND_PARAMS) {
        throw new Error(`${params.length} bound parameters: D1 allows ${MAX_BOUND_PARAMS}`);
      }
      const statement = sqlite.query(sql);
      if (method === "run") {
        statement.run(...params);
        return { rows: [] };
      }
      const rows = statement.values(...params) as unknown[][];
      // drizzle's proxy protocol: `get` answers one row's values, the others a list of rows.
      return { rows: method === "get" ? (rows[0] as unknown[]) : rows };
    },
    { schema },
  );
}
