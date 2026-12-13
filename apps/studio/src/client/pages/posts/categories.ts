/**
 * The category tree as the posts page shows it, and the drag data passed between post rows and
 * tree rows. Pure functions, tested on their own.
 */
import { MAX_CATEGORY_DEPTH } from "@blog/content/categories";
import type { Category, CategoryOverview, OrganizeOperation } from "@/api/types";

/** Drag data: posts (the selection, or the one row) or a category. */
export type DragData =
  | { readonly kind: "posts"; readonly ids: readonly string[] }
  | { readonly kind: "category"; readonly id: string };

export function isDragData(data: Record<string | symbol, unknown>): data is DragData {
  return data.kind === "posts" || data.kind === "category";
}

export interface TreeRow {
  readonly category: Category;
  readonly depth: number;
  readonly hasChildren: boolean;
  /** Posts in it and below (drafts included). */
  readonly total: number;
  /** Private by itself or because of a category above. */
  readonly private: boolean;
  readonly inherited: boolean;
}

/** The rows to show, depth first, skipping what is under a collapsed category. */
export function treeRows(overview: CategoryOverview, collapsed: ReadonlySet<string>): TreeRow[] {
  const { categories, counts } = overview;
  const children = (parent: string | null) => categories.filter((c) => c.parent === parent);
  const total = (id: string): number =>
    (counts[id] ?? 0) + children(id).reduce((sum, child) => sum + total(child.id), 0);
  const rows: TreeRow[] = [];
  const visit = (parent: string | null, depth: number, privateAbove: boolean) => {
    for (const category of children(parent)) {
      const isPrivate = privateAbove || category.private;
      rows.push({
        category,
        depth,
        hasChildren: children(category.id).length > 0,
        total: total(category.id),
        private: isPrivate,
        inherited: privateAbove,
      });
      if (!collapsed.has(category.id)) visit(category.id, depth + 1, isPrivate);
    }
  };
  visit(null, 0, false);
  return rows;
}

/** Levels from a category down to its deepest subcategory: 1 for a leaf. */
function height(categories: readonly Category[], id: string): number {
  const below = categories.filter((c) => c.parent === id).map((c) => height(categories, c.id));
  return 1 + Math.max(0, ...below);
}

function depthOf(categories: readonly Category[], id: string | null): number {
  let depth = 0;
  for (
    let c = categories.find((x) => x.id === id);
    c;
    c = categories.find((x) => x.id === c?.parent)
  ) {
    depth += 1;
  }
  return depth;
}

/** Whether `id` is `ancestor` or below it. */
export function isWithin(categories: readonly Category[], id: string, ancestor: string): boolean {
  for (
    let c = categories.find((x) => x.id === id);
    c;
    c = categories.find((x) => x.id === c?.parent)
  ) {
    if (c.id === ancestor) return true;
  }
  return false;
}

/** Whether `dragged` (with what is below it) fits under `parent` without going too deep. */
export function fitsUnder(
  categories: readonly Category[],
  dragged: string,
  parent: string | null,
): boolean {
  return depthOf(categories, parent) + height(categories, dragged) <= MAX_CATEGORY_DEPTH;
}

export type DropPlace = "before" | "after" | "inside";

/** The operation for a category dropped next to or into another one. */
export function moveCategoryTo(
  categories: readonly Category[],
  dragged: string,
  target: Category,
  place: DropPlace,
): OrganizeOperation {
  if (place === "inside") {
    return { type: "moveCategory", id: dragged, parent: target.id, index: Number.MAX_SAFE_INTEGER };
  }
  const siblings = categories.filter((c) => c.parent === target.parent && c.id !== dragged);
  const at = siblings.findIndex((c) => c.id === target.id);
  return {
    type: "moveCategory",
    id: dragged,
    parent: target.parent,
    index: place === "before" ? at : at + 1,
  };
}

export interface CategoryChoice {
  readonly category: Category;
  /** Its names from the top level down: "技术 / Go". */
  readonly path: string;
  /** 0 at the top level. */
  readonly depth: number;
  /** Private by itself or because of a category above. */
  readonly private: boolean;
  readonly inherited: boolean;
}

/** Categories to pick from (a "move to" menu, a select), depth first, named by their path. */
export function categoryChoices(categories: readonly Category[]): CategoryChoice[] {
  const out: CategoryChoice[] = [];
  const visit = (parent: string | null, names: readonly string[], privateAbove: boolean) => {
    for (const category of categories.filter((c) => c.parent === parent)) {
      const path = [...names, category.name];
      out.push({
        category,
        path: path.join(" / "),
        depth: names.length,
        private: privateAbove || category.private,
        inherited: privateAbove,
      });
      visit(category.id, path, privateAbove || category.private);
    }
  };
  visit(null, [], false);
  return out;
}
