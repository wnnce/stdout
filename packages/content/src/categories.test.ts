import { describe, expect, test } from "bun:test";
import {
  categoryPath,
  categoryWithDescendants,
  isPrivateCategory,
  MAX_CATEGORY_DEPTH,
  treeProblems,
} from "./categories";
import { categoriesSchema } from "./schema";

const node = (id: string, parent: string | null = null, isPrivate = false) => ({
  id,
  parent,
  private: isPrivate,
});

describe("category tree", () => {
  // life (private) > diary > 2026; tech > go
  const list = [
    node("diary", "life"),
    node("life", null, true),
    node("y2026", "diary"),
    node("tech"),
    node("go", "tech"),
  ];

  test("the parent decides first: everything under a private category is private", () => {
    expect(isPrivateCategory(list, "y2026")).toBe(true);
    expect(isPrivateCategory(list, "go")).toBe(false);
    expect(isPrivateCategory(list, null)).toBe(false);
    expect(isPrivateCategory([node("a"), node("b", "a", true)], "b")).toBe(true);
  });

  test("paths run from the top; descendants include the category itself", () => {
    expect(categoryPath(list, "y2026").map((c) => c.id)).toEqual(["life", "diary", "y2026"]);
    expect(categoryPath(list, "missing")).toEqual([]);
    expect([...categoryWithDescendants(list, "life")].sort()).toEqual(["diary", "life", "y2026"]);
  });

  test("unknown parents, cycles and too many levels are problems", () => {
    expect(treeProblems(list)).toEqual([]);
    expect(treeProblems([node("a", "nowhere")])).toEqual([
      'category "a": parent "nowhere" does not exist',
    ]);
    expect(treeProblems([node("a", "b"), node("b", "a")])).toHaveLength(2);
    const deep = Array.from({ length: MAX_CATEGORY_DEPTH + 1 }, (_, i) =>
      node(`level${i}`, i === 0 ? null : `level${i - 1}`),
    );
    expect(treeProblems(deep)).toEqual([`category "level5" is more than 5 levels deep`]);
  });

  test("the schema also refuses a slug used twice", () => {
    const parsed = categoriesSchema.safeParse([
      { id: "aaaaaa", slug: "x", name: "A" },
      { id: "bbbbbb", slug: "x", name: "B", parent: "aaaaaa" },
    ]);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe('slug "x" is used by more than one category');
  });
});
