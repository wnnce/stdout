import { describe, expect, test } from "bun:test";
import { inArray } from "drizzle-orm";
import { silentLogger } from "../../testing";
import { MAX_BOUND_PARAMS } from "../db/db";
import { openDb } from "../db/sqlite";
import { contentIndex } from "../db/schema";
import { ContentIndex } from "./content-index";
import type { StoredFile } from "./types";

/** `count` files under content/notes, each with a distinct sha. */
const files = (count: number, version = "v1"): StoredFile[] =>
  Array.from({ length: count }, (_, i) => ({ path: `content/notes/n${i}.json`, sha: `${version}-${i}` }));

describe("content index", () => {
  test("the database refuses statements over D1's parameter limit", async () => {
    const db = openDb(":memory:");
    const paths = Array.from({ length: MAX_BOUND_PARAMS + 1 }, (_, i) => `p${i}`);
    await expect(
      db.select().from(contentIndex).where(inArray(contentIndex.path, paths)).all(),
    ).rejects.toMatchObject({
      // drizzle wraps the driver's error as "Failed query: …"
      cause: expect.objectContaining({ message: expect.stringContaining("bound parameters") }),
    });
  });

  test("hundreds of files are summarized and pruned within the limit", async () => {
    const db = openDb(":memory:");
    let loads = 0;
    const index = new ContentIndex({
      db,
      store: {
        load: async (file) => {
          loads++;
          return JSON.stringify({ path: file.path });
        },
      },
      logger: silentLogger(),
    });
    const summarize = (raw: unknown) => raw as { path: string };
    const all = files(350);
    expect(await index.summaries(all, summarize)).toHaveLength(350);
    expect(await index.summaries(all, summarize)).toHaveLength(350);
    expect(loads).toBe(350);

    await index.prune("content/notes", all.slice(0, 20));
    const left = await db.select({ path: contentIndex.path }).from(contentIndex).all();
    expect(left.map((row) => row.path).sort()).toEqual(all.slice(0, 20).map((f) => f.path).sort());
  });
});
