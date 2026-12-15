import { describe, expect, test } from "bun:test";
import type { Category, CategoryOverview } from "@/api/types";
import {
  categoryChoices,
  dropToOperation,
  isWithin,
  projectCategoryDrop,
  subtreeHeight,
  treeRows,
} from "./categories";

const category = (id: string, parent: string | null = null, isPrivate = false): Category => ({
  id,
  slug: id,
  name: id,
  parent,
  private: isPrivate,
});

// tech > go, rust; life (private) > diary
const categories = [
  category("tech"),
  category("go", "tech"),
  category("life", null, true),
  category("diary", "life"),
  category("rust", "tech"),
];

const overview: CategoryOverview = {
  categories,
  counts: { tech: 1, go: 2, diary: 4 },
  uncategorized: 0,
  total: 7,
};

function remainingFor(
  source: CategoryOverview,
  activeId: string,
  collapsed: ReadonlySet<string> = new Set(),
) {
  const nextCollapsed = new Set(collapsed);
  nextCollapsed.add(activeId);
  const all = treeRows(source, nextCollapsed);
  const active = all.find((r) => r.category.id === activeId)!;
  return {
    active,
    remaining: all.filter((r) => r.category.id !== activeId),
  };
}

describe("category tree rows", () => {
  test("depth first, totals and descendants include subcategories, privacy inherits", () => {
    const rows = treeRows(overview, new Set());
    expect(rows.map((r) => `${r.depth}:${r.category.id}:${r.ownCount}/${r.total}`)).toEqual([
      "0:tech:1/3",
      "1:go:2/2",
      "1:rust:0/0",
      "0:life:0/4",
      "1:diary:4/4",
    ]);
    expect(rows.find((r) => r.category.id === "tech")?.descendantCount).toBe(2);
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

  test("categoryChoices formats indented paths and inherited privacy", () => {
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
    expect(isWithin(categories, "go", "tech")).toBe(true);
    expect(isWithin(categories, "tech", "go")).toBe(false);
    expect(subtreeHeight(categories, "tech")).toBe(2);
  });
});

describe("magnetic category drop projection", () => {
  test("horizontal drag snaps between root, sibling, and child at a boundary slot", () => {
    // Dragging `rust` (depth 1); remaining is [tech(0), go(1), life(0), diary(1)].
    const { active, remaining } = remainingFor(overview, "rust");
    const base = {
      categories,
      remaining,
      collapsed: new Set<string>(),
      activeId: "rust",
      originalDepth: active.depth,
      insertIndex: 2, // between go(1) and life(0)
      indentPx: 24,
    };

    // No horizontal move: stays child of tech, unchanged at index 1.
    expect(projectCategoryDrop({ ...base, deltaX: 0 })).toEqual({
      insertIndex: 2,
      depth: 1,
      parentId: "tech",
      siblingIndex: 1,
      unchanged: true,
    });

    // Slide left 24px: un-nests cleanly to root between tech and life.
    const toRoot = projectCategoryDrop({ ...base, deltaX: -24 });
    expect(toRoot).toEqual({
      insertIndex: 2,
      depth: 0,
      parentId: null,
      siblingIndex: 1,
      unchanged: false,
    });
    expect(dropToOperation("rust", toRoot!)).toEqual({
      type: "moveCategory",
      id: "rust",
      parent: null,
      index: 1,
    });

    // Slide right 24px: nests inside `go`.
    expect(projectCategoryDrop({ ...base, deltaX: 24 })).toEqual({
      insertIndex: 2,
      depth: 2,
      parentId: "go",
      siblingIndex: 0,
      unchanged: false,
    });

    // Overshooting far right still clamps to prev.depth + 1 (2).
    expect(projectCategoryDrop({ ...base, deltaX: 200 })?.depth).toBe(2);
  });

  test("reordering before a sibling under an expanded parent yields index 0", () => {
    const { active, remaining } = remainingFor(overview, "rust");
    // Slot 1 is between tech(0) and go(1): only depth 1 is legal.
    const beforeGo = projectCategoryDrop({
      categories,
      remaining,
      collapsed: new Set(),
      activeId: "rust",
      originalDepth: active.depth,
      insertIndex: 1,
      deltaX: -100, // tries to go to root, must clamp to minDepth = 1
      indentPx: 24,
    });
    expect(beforeGo).toEqual({
      insertIndex: 1,
      depth: 1,
      parentId: "tech",
      siblingIndex: 0,
      unchanged: false,
    });
  });

  test("dropping directly under a collapsed parent appends after its hidden children", () => {
    const collapsed = new Set(["tech"]);
    // Remaining without `life`: [tech(0)].
    const { active, remaining } = remainingFor(overview, "life", collapsed);
    const intoCollapsed = projectCategoryDrop({
      categories,
      remaining,
      collapsed,
      activeId: "life",
      originalDepth: active.depth,
      insertIndex: 1,
      deltaX: 24,
      indentPx: 24,
    });
    expect(intoCollapsed).toEqual({
      insertIndex: 1,
      depth: 1,
      parentId: "tech",
      siblingIndex: 2, // after hidden go and rust
      unchanged: false,
    });
  });

  test("enforces MAX_CATEGORY_DEPTH including the dragged subtree's own height", () => {
    // Chain of 5 levels: c0(0) > c1(1) > c2(2) > c3(3) > c4(4), plus a 2-level subtree x > y.
    const chain = [
      category("c0"),
      category("c1", "c0"),
      category("c2", "c1"),
      category("c3", "c2"),
      category("c4", "c3"),
      category("x"),
      category("y", "x"),
    ];
    const chainOverview: CategoryOverview = {
      categories: chain,
      counts: {},
      uncategorized: 0,
      total: 0,
    };
    const { active, remaining } = remainingFor(chainOverview, "x");
    // Slot 5 (after c4 at depth 4, next is null): x has height 2, so max legal depth is 5 - 2 = 3.
    const drop = projectCategoryDrop({
      categories: chain,
      remaining,
      collapsed: new Set(),
      activeId: "x",
      originalDepth: active.depth,
      insertIndex: 5,
      deltaX: 200,
      indentPx: 24,
    });
    expect(drop).toMatchObject({ depth: 3, parentId: "c2" });

    // Slot 4 (between c3(3) and c4(4)): minDepth is 4, maxDepth for height-2 subtree is 3 -> blocked.
    const blocked = projectCategoryDrop({
      categories: chain,
      remaining,
      collapsed: new Set(),
      activeId: "x",
      originalDepth: active.depth,
      insertIndex: 4,
      deltaX: 0,
      indentPx: 24,
    });
    expect(blocked).toBeNull();
  });
});
