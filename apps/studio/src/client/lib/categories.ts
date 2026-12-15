/**
 * Pure category tree helpers shared by the categories page, the posts filter, and post settings:
 * depth-first flattening, path choices, and horizontal-indentation drag projection.
 */
import { MAX_CATEGORY_DEPTH } from "@blog/content/categories";
import type { Category, CategoryOverview, OrganizeOperation } from "@/api/types";

export interface TreeRow {
  readonly category: Category;
  readonly depth: number;
  readonly hasChildren: boolean;
  /** Direct and nested subcategories under this category. */
  readonly descendantCount: number;
  /** Posts directly in this category (drafts included). */
  readonly ownCount: number;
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
  const descendants = (id: string): number =>
    children(id).reduce((sum, child) => sum + 1 + descendants(child.id), 0);
  const rows: TreeRow[] = [];
  const visit = (parent: string | null, depth: number, privateAbove: boolean) => {
    for (const category of children(parent)) {
      const isPrivate = privateAbove || category.private;
      rows.push({
        category,
        depth,
        hasChildren: children(category.id).length > 0,
        descendantCount: descendants(category.id),
        ownCount: counts[category.id] ?? 0,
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
export function subtreeHeight(categories: readonly Category[], id: string): number {
  const below = categories
    .filter((c) => c.parent === id)
    .map((c) => subtreeHeight(categories, c.id));
  return 1 + Math.max(0, ...below);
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

export interface ProjectedDrop {
  /** Insertion slot index in `remaining` (0..remaining.length). */
  readonly insertIndex: number;
  /** Resulting depth (0 = top-level). */
  readonly depth: number;
  /** Resulting parent id, or null for top-level. */
  readonly parentId: string | null;
  /** Resulting index among siblings of `parentId` (excluding the dragged category). */
  readonly siblingIndex: number;
  /** True when dropping here leaves the category in its exact current place. */
  readonly unchanged: boolean;
}

export interface ProjectDropInput {
  readonly categories: readonly Category[];
  /** Visible rows with the dragged category and its descendants removed. */
  readonly remaining: readonly TreeRow[];
  readonly collapsed: ReadonlySet<string>;
  readonly activeId: string;
  readonly originalDepth: number;
  /** Desired slot in `remaining` (0..remaining.length). */
  readonly insertIndex: number;
  /** Horizontal pointer displacement since drag start, in pixels. */
  readonly deltaX: number;
  /** Width of one indentation level, in pixels. */
  readonly indentPx: number;
}

/**
 * Computes where a dragged category lands given a vertical insertion slot and horizontal drag
 * offset. Clamps the target depth between the slot's legal bounds (below the previous row,
 * at least as deep as the next row, and within `MAX_CATEGORY_DEPTH` including the dragged subtree).
 * Returns null only when no legal depth exists at this slot (a deep subtree near the depth limit).
 */
export function projectCategoryDrop({
  categories,
  remaining,
  collapsed,
  activeId,
  originalDepth,
  insertIndex,
  deltaX,
  indentPx,
}: ProjectDropInput): ProjectedDrop | null {
  const active = categories.find((c) => c.id === activeId);
  if (!active) return null;

  const slot = Math.max(0, Math.min(remaining.length, insertIndex));
  const prev = slot > 0 ? (remaining[slot - 1] ?? null) : null;
  const next = slot < remaining.length ? (remaining[slot] ?? null) : null;
  const height = subtreeHeight(categories, activeId);

  const maxDepth = prev ? Math.min(prev.depth + 1, MAX_CATEGORY_DEPTH - height) : 0;
  const minDepth = next ? next.depth : 0;
  if (minDepth > maxDepth) return null;

  const desired = originalDepth + Math.round(deltaX / indentPx);
  const depth = Math.max(minDepth, Math.min(maxDepth, desired));

  let parentId: string | null = null;
  if (depth > 0) {
    for (let i = slot - 1; i >= 0; i -= 1) {
      const candidate = remaining[i];
      if (candidate && candidate.depth === depth - 1) {
        parentId = candidate.category.id;
        break;
      }
    }
  }

  const siblings = categories.filter((c) => c.parent === parentId && c.id !== activeId);
  let siblingIndex = 0;
  let lastVisibleSibling: Category | null = null;
  for (let i = slot - 1; i >= 0; i -= 1) {
    const candidate = remaining[i];
    if (!candidate) continue;
    if (candidate.depth < depth) break;
    if (candidate.category.parent === parentId) {
      lastVisibleSibling = candidate.category;
      break;
    }
  }

  if (lastVisibleSibling) {
    const at = siblings.findIndex((s) => s.id === lastVisibleSibling.id);
    siblingIndex = at >= 0 ? at + 1 : siblings.length;
  } else if (parentId !== null && prev?.category.id === parentId && collapsed.has(parentId)) {
    // Dropping directly under a collapsed parent appends into it rather than jumping ahead.
    siblingIndex = siblings.length;
  }

  const currentSiblings = categories.filter((c) => c.parent === active.parent);
  const currentIndex = currentSiblings.findIndex((c) => c.id === activeId);
  const unchanged = active.parent === parentId && currentIndex === siblingIndex;

  return { insertIndex: slot, depth, parentId, siblingIndex, unchanged };
}

/** Converts a projected drop into the organize API operation. */
export function dropToOperation(activeId: string, drop: ProjectedDrop): OrganizeOperation {
  return {
    type: "moveCategory",
    id: activeId,
    parent: drop.parentId,
    index: drop.siblingIndex,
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
