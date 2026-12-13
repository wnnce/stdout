import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { createStudio, doc, tempRepo } from "../testing";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const db = { id: "seriesaa", slug: "db", title: "数据库", description: "" };

describe("series", () => {
  test("saved as a whole; a series that still has published posts cannot be removed", async () => {
    root = await tempRepo({
      "content/series.json": [db],
      "content/posts/post0001.json": {
        id: "post0001",
        slug: "first",
        title: "第一篇",
        publishedAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        series: "seriesaa",
        doc: doc("x"),
      },
    });
    const { series } = createStudio(root);
    const loaded = await series.list();
    expect(loaded.data).toEqual([db]);

    const renamed = { ...db, title: "从零写数据库" };
    const sha = await series.save([renamed], loaded.sha);
    expect(JSON.parse(await Bun.file(join(root, "content/series.json")).text())).toEqual([renamed]);

    await expect(series.save([], sha)).rejects.toThrow("系列“从零写数据库”下还有文章《第一篇》");
    await expect(series.save([renamed, { ...renamed, id: "seriesbb" }], sha)).rejects.toThrow(
      'slug "db" is used by more than one series',
    );
  });
});
