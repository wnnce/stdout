/** The studio's database on Cloudflare Workers: the D1 binding, migrated by `wrangler`. */
import { drizzle } from "drizzle-orm/d1";
import type { Db } from "./db";
import * as schema from "./schema";

/** A Worker's D1 binding (`env.DB`); its type comes from the Workers runtime. */
export type D1Binding = Parameters<typeof drizzle>[0];

export function openD1(binding: D1Binding): Db {
  return drizzle(binding, { schema });
}
