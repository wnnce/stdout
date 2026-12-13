import { describe, expect, test } from "bun:test";
import type { Category } from "@/api/types";
import { categoryChoices, fitsUnder, isWithin, moveCategoryTo, treeRows } from "./categories";

const category = (id: string, parent: string | null = null, isPrivate = false): Category => ({
  id,
  slug: id,
  name: id,
  parent,
  private: isPrivate,
});
// life (private) > diary; tech > go, rust
const categories = [
  category("tech"),
  category("go", "tech"),
  category("life", null, true),
  category("diary", "life"),
  category("rust", "tech"),
];

describe("category tree rows", () => {
  test("depth first, totals include subcategories, privacy comes from above", () => {
    const overview = {
      categories,
      counts: { tech: 1, go: 2, diary: 4 },
      uncategorized: 0,
      total: 7,
    };
    const rows = treeRows(overview, new Set());
    expect(rows.map((r) => `${r.depth}:${r.category.id}:${r.total}`)).toEqual([
      "0:tech:3",
      "1:go:2",
      "1:rust:0",
      "0:life:4",
      "1:diary:4",
    ]);
    expect(rows.find((r) => r.category.id === "diary")).toMatchObject({
      private: true,
      inherited: true,
    });
    expect(treeRows(overview, new Set(["tech"])).map((r) => r.category.id)).toEqual([
      "tech",
      "life",
      "diary",
    ]);
  });

  test("dropping a category before, after or inside another", () => {
    const go = categories[1] as Category;
    expect(moveCategoryTo(categories, "rust", go, "before")).toEqual({
      type: "moveCategory",
      id: "rust",
      parent: "tech",
      index: 0,
    });
    expect(moveCategoryTo(categories, "diary", go, "after")).toMatchObject({
      parent: "tech",
      index: 1,
    });
    expect(moveCategoryTo(categories, "life", go, "inside")).toMatchObject({ parent: "go" });
    expect(isWithin(categories, "go", "tech")).toBe(true);
    expect(isWithin(categories, "tech", "go")).toBe(false);
    expect(fitsUnder(categories, "life", "go")).toBe(true);
    const chain = Array.from({ length: 5 }, (_, i) => category(`c${i}`, i ? `c${i - 1}` : null));
    expect(fitsUnder([...chain, category("x")], "x", "c4")).toBe(false);
    expect(categoryChoices(categories).map((c) => `${c.path}${c.private ? " 🔒" : ""}`)).toEqual([
      "tech",
      "tech / go",
      "tech / rust",
      "life 🔒",
      "life / diary 🔒",
    ]);
    expect(categoryChoices(categories).find((c) => c.category.id === "diary")).toMatchObject({
      inherited: true,
      depth: 1,
    });
  });
});
