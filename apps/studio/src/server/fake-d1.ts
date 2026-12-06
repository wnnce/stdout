/**
 * A stand-in for a Worker's D1 binding over in-memory `bun:sqlite`, for tests of `worker.ts`
 * without workerd. It covers what drizzle's D1 driver calls (`prepare`, `bind`, `run`, `all`,
 * `raw`, `batch`) and refuses more than `MAX_BOUND_PARAMS` parameters, as D1 does.
 */
import { Database, type SQLQueryBindings } from "bun:sqlite";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { D1Binding } from "./platform/db/d1";
import { MAX_BOUND_PARAMS } from "./platform/db/db";

interface FakeStatement {
  bind(...params: SQLQueryBindings[]): FakeStatement;
  run(): Promise<{ success: true; meta: object; results: [] }>;
  all(): Promise<{ success: true; meta: object; results: unknown[] }>;
  raw(): Promise<unknown[][]>;
}

export function fakeD1(): D1Binding {
  const sqlite = new Database(":memory:");
  // The same migrations `wrangler d1 migrations apply` runs.
  migrate(drizzle(sqlite), { migrationsFolder: resolve(import.meta.dir, "../../drizzle") });

  const statement = (sql: string, params: SQLQueryBindings[]): FakeStatement => {
    const query = () => {
      if (params.length > MAX_BOUND_PARAMS) throw new Error(`D1: too many SQL variables`);
      return sqlite.query(sql);
    };
    return {
      bind: (...bound) => statement(sql, bound),
      run: async () => {
        query().run(...params);
        return { success: true, meta: {}, results: [] };
      },
      all: async () => ({ success: true, meta: {}, results: query().all(...params) }),
      raw: async () => query().values(...params) as unknown[][],
    };
  };
  const binding = {
    prepare: (sql: string) => statement(sql, []),
    batch: (statements: FakeStatement[]) => Promise.all(statements.map((s) => s.all())),
  };
  // The fake implements only what the driver uses, not the whole D1 interface.
  return binding as unknown as D1Binding;
}
