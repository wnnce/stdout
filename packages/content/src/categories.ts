/**
 * The category tree (`categories.json`, Design 07), shared by the schemas, the site and the
 * studio (its browser code too): no dependencies. Categories form a tree through `parent`; the
 * order of the list is the order of siblings. A category is private when it or any category
 * above it is: the parent decides first.
 */

/** Levels of categories at most, the top level included. */
export const MAX_CATEGORY_DEPTH = 5;

export interface CategoryNode {
  readonly id: string;
  readonly parent: string | null;
  readonly private: boolean;
}

/** What makes a list not a tree: unknown parents, cycles, too many levels. */
export function treeProblems(list: readonly CategoryNode[]): string[] {
  const byId = new Map(list.map((category) => [category.id, category]));
  const problems: string[] = [];
  for (const category of list) {
    if (category.parent !== null && !byId.has(category.parent)) {
      problems.push(`category "${category.id}": parent "${category.parent}" does not exist`);
      continue;
    }
    const path = lineage(byId, category.id);
    if (path === null) problems.push(`category "${category.id}" is inside itself`);
    else if (path.length > MAX_CATEGORY_DEPTH) {
      problems.push(`category "${category.id}" is more than ${MAX_CATEGORY_DEPTH} levels deep`);
    }
  }
  return problems;
}

/**
 * The category and those above it, the top level first; empty for an unknown id or null; null
 * when the parents run in a circle.
 */
function lineage<T extends CategoryNode>(byId: ReadonlyMap<string, T>, id: string | null): T[] | null {
  const path: T[] = [];
  const seen = new Set<string>();
  for (let current = id ? byId.get(id) : undefined; current; ) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    path.unshift(current);
    current = current.parent ? byId.get(current.parent) : undefined;
  }
  return path;
}

/** The category and those above it, the top level first (breadcrumbs); [] for none. */
export function categoryPath<T extends CategoryNode>(list: readonly T[], id: string | null): T[] {
  return lineage(new Map(list.map((category) => [category.id, category])), id) ?? [];
}

/** Whether posts in this category are private: it or any category above it is. */
export function isPrivateCategory(list: readonly CategoryNode[], id: string | null): boolean {
  return categoryPath(list, id).some((category) => category.private);
}

/** The ids of a category and every category below it. */
export function categoryWithDescendants(list: readonly CategoryNode[], id: string): Set<string> {
  const ids = new Set([id]);
  // Parents may come after their children in the list: repeat until nothing is added.
  for (let grew = true; grew; ) {
    grew = false;
    for (const category of list) {
      if (category.parent && ids.has(category.parent) && !ids.has(category.id)) {
        ids.add(category.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** A category as `categories.json` holds it. */
export interface CategoryRecord extends CategoryNode {
  readonly slug: string;
  readonly name: string;
}

/** `index` is the position among the category's new siblings; past the end means last. */
export type CategoryOperation =
  | {
      readonly type: "createCategory";
      readonly id: string;
      readonly name: string;
      readonly slug: string;
      readonly parent: string | null;
      readonly index: number;
    }
  | {
      readonly type: "updateCategory";
      readonly id: string;
      readonly name?: string | undefined;
      readonly slug?: string | undefined;
      readonly private?: boolean | undefined;
    }
  | {
      readonly type: "moveCategory";
      readonly id: string;
      readonly parent: string | null;
      readonly index: number;
    }
  | { readonly type: "deleteCategory"; readonly id: string };

/**
 * The list after one operation, shared by the studio's server (which checks the operation
 * first) and its browser code (which shows the result before the server has it). An operation
 * on a category that is not there changes nothing; a deleted category's subcategories take its
 * place under its parent. The result is not checked as a tree: see `treeProblems`.
 */
export function applyCategoryOperation(
  list: readonly CategoryRecord[],
  op: CategoryOperation,
): CategoryRecord[] {
  const current = list.find((c) => c.id === op.id);
  switch (op.type) {
    case "createCategory": {
      if (current) return [...list];
      const created = { id: op.id, slug: op.slug, name: op.name, parent: op.parent, private: false };
      return place(list, created, op.index);
    }
    case "updateCategory": {
      if (!current) return [...list];
      const next = {
        ...current,
        ...(op.name === undefined ? {} : { name: op.name }),
        ...(op.slug === undefined ? {} : { slug: op.slug }),
        ...(op.private === undefined ? {} : { private: op.private }),
      };
      return list.map((c) => (c.id === op.id ? next : c));
    }
    case "moveCategory":
      return current ? place(list, { ...current, parent: op.parent }, op.index) : [...list];
    case "deleteCategory":
      return current ? remove(list, current) : [...list];
  }
}

/**
 * The list with `category` (taken out first, if there) placed among its siblings at `index`.
 * Only the order of siblings means anything; a first child goes right after its parent, so the
 * file reads like the tree.
 */
function place(
  list: readonly CategoryRecord[],
  category: CategoryRecord,
  index: number,
): CategoryRecord[] {
  const rest = list.filter((c) => c.id !== category.id);
  const siblings = rest.filter((c) => c.parent === category.parent);
  const anchor = siblings[Math.max(0, index)];
  const last = siblings.at(-1);
  const parent = rest.find((c) => c.id === category.parent);
  let at = rest.length;
  if (anchor) at = rest.indexOf(anchor);
  else if (last) at = rest.indexOf(last) + 1;
  else if (parent) at = rest.indexOf(parent) + 1;
  return [...rest.slice(0, at), category, ...rest.slice(at)];
}

function remove(list: readonly CategoryRecord[], doomed: CategoryRecord): CategoryRecord[] {
  const children = list
    .filter((c) => c.parent === doomed.id)
    .map((c) => ({ ...c, parent: doomed.parent }));
  const rest = list.filter((c) => c.id !== doomed.id && c.parent !== doomed.id);
  const at = list.slice(0, list.indexOf(doomed)).filter((c) => c.parent !== doomed.id).length;
  return [...rest.slice(0, at), ...children, ...rest.slice(at)];
}
