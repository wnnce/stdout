/**
 * Organizing posts into categories (Design 07): the studio sends a batch of operations, which
 * are applied here to the latest categories and post files, checked as a whole, and written in
 * one commit. A batch that would put published posts on the site or take them off it is only
 * applied once the caller confirms what it does.
 */
import {
  applyCategoryOperation,
  CATEGORIES_FILE,
  type Category,
  type CategoryOperation,
  categoriesSchema,
  isPrivateCategory,
  postFile,
  postSchema,
  serialize,
} from "@blog/content";
import { mapLimited } from "../domain/async";
import { describeIssues, ValidationError } from "../domain/errors";
import type { ContentStore, GuardedChange } from "../platform/content/types";
import type { Drafts } from "../platform/drafts";
import type { PostCategories } from "../platform/post-categories";
import type { ContentCatalog } from "./catalog";
import type { CategoryService } from "./categories";
import { type CategoryCounts, DRAFT_PREFIX, POST_PAGE_MAX, type PostService } from "./posts";

/** Posts one operation may move at most. */
export const MAX_MOVED_POSTS = POST_PAGE_MAX;
/** Post files read at once when moving them (GitHub allows some parallelism). */
const READ_CONCURRENCY = 8;

/** A category operation, or posts moved into a category (null: out of every category). */
export type OrganizeOperation =
  | CategoryOperation
  | {
      readonly type: "movePosts";
      readonly ids: readonly string[];
      readonly category: string | null;
    };

export interface OrganizedItem {
  readonly id: string;
  readonly title: string;
}

/** What a batch changes on the site. */
export interface VisibilityImpact {
  /** Published posts that would leave the site. */
  readonly hidden: readonly OrganizedItem[];
  /** Published posts that would appear on it. */
  readonly shown: readonly OrganizedItem[];
  /** Public posts and notes that reference a hidden post: the site would show "unavailable". */
  readonly referencing: readonly OrganizedItem[];
}

export type OrganizeResult =
  | { readonly status: "applied"; readonly commit: string | null; readonly categories: Category[] }
  | { readonly status: "confirm"; readonly impact: VisibilityImpact };

export interface CategoryOverview extends CategoryCounts {
  readonly categories: Category[];
}

export interface OrganizeServiceDeps {
  readonly store: Pick<ContentStore, "read" | "commitMany">;
  readonly catalog: Pick<ContentCatalog, "posts" | "notes">;
  readonly categories: Pick<CategoryService, "list">;
  readonly drafts: Pick<Drafts, "keys">;
  readonly postCategories: PostCategories;
  readonly posts: Pick<PostService, "categoryCounts">;
}

export class OrganizeService {
  constructor(private readonly deps: OrganizeServiceDeps) {}

  /** The categories with how many posts (drafts included) each one holds. */
  async overview(): Promise<CategoryOverview> {
    const [{ data: categories }, counts] = await Promise.all([
      this.deps.categories.list(),
      this.deps.posts.categoryCounts(),
    ]);
    return { categories, ...counts };
  }

  /**
   * Applies `operations` in order, all or none. Refuses (`ValidationError`) an operation on
   * something missing, a category that still holds posts being deleted, and a resulting tree
   * that is not valid. Returns the impact instead of applying when published posts would
   * change visibility and `confirmVisibility` is not set.
   */
  async apply(
    operations: readonly OrganizeOperation[],
    options: { readonly confirmVisibility: boolean },
  ): Promise<OrganizeResult> {
    if (operations.length === 0) throw new ValidationError("没有要执行的操作");
    const [file, published, unpublished, draftKeys] = await Promise.all([
      this.deps.categories.list(),
      this.deps.catalog.posts(),
      this.deps.postCategories.all(),
      this.deps.drafts.keys(DRAFT_PREFIX),
    ]);
    const placed = placement(published, unpublished, draftKeys);

    let list: Category[] = [...file.data];
    const moved = new Map<string, string | null>();
    const where = (id: string) => (moved.has(id) ? (moved.get(id) ?? null) : placed.get(id));
    const find = (id: string) => {
      const category = list.find((c) => c.id === id);
      if (!category) throw new ValidationError("分类不存在，可能已经被删除了");
      return category;
    };

    for (const op of operations) {
      switch (op.type) {
        case "createCategory":
          if (list.some((c) => c.id === op.id)) throw new ValidationError("分类已经存在");
          list = applyCategoryOperation(list, op);
          break;
        case "updateCategory":
        case "moveCategory":
          find(op.id);
          list = applyCategoryOperation(list, op);
          break;
        case "deleteCategory": {
          const doomed = find(op.id);
          const holding = [...placed.keys()].filter((id) => where(id) === doomed.id).length;
          if (holding > 0) {
            throw new ValidationError(
              `分类“${doomed.name}”里还有 ${holding} 篇文章，先把它们移到别的分类再删除`,
            );
          }
          list = applyCategoryOperation(list, op);
          break;
        }
        case "movePosts": {
          if (op.ids.length > MAX_MOVED_POSTS) {
            throw new ValidationError(`一次最多移动 ${MAX_MOVED_POSTS} 篇文章`);
          }
          if (op.category !== null) find(op.category);
          for (const id of op.ids) {
            if (!placed.has(id)) throw new ValidationError("文章不存在，可能已经被删除了");
            moved.set(id, op.category);
          }
          break;
        }
      }
    }

    const parsed = categoriesSchema.safeParse(list);
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    list = parsed.data;

    const impact = await this.impact(published, file.data, list, where);
    const visible = impact.hidden.length > 0 || impact.shown.length > 0;
    if (visible && !options.confirmVisibility) return { status: "confirm", impact };

    const changes: GuardedChange[] = [];
    if (serialize(list) !== serialize(file.data)) {
      changes.push({ path: CATEGORIES_FILE, content: serialize(list), expectedSha: file.sha });
    }
    const isPublished = new Set(published.map((p) => p.id));
    const draftMoves = new Map<string | null, string[]>();
    const filesToMove: { id: string; category: string | null }[] = [];
    for (const [id, category] of moved) {
      if (category === placed.get(id)) continue;
      if (isPublished.has(id)) {
        filesToMove.push({ id, category });
        continue;
      }
      const ids = draftMoves.get(category);
      if (ids) ids.push(id);
      else draftMoves.set(category, [id]);
    }
    // Each moved file is read for its blob sha and content: a few at a time, not one by one.
    const read = await mapLimited(filesToMove, READ_CONCURRENCY, async ({ id, category }) => {
      const path = postFile(id);
      const current = await this.deps.store.read(path);
      if (!current) throw new ValidationError("文章不存在，可能已经被删除了");
      const post = postSchema.parse(JSON.parse(current.content));
      return { path, content: serialize({ ...post, category }), expectedSha: current.sha };
    });
    changes.push(...read);

    const commit =
      changes.length > 0
        ? await this.deps.store.commitMany(commitMessage(operations, list), changes)
        : null;
    for (const [category, ids] of draftMoves) await this.deps.postCategories.set(ids, category);
    return { status: "applied", commit, categories: list };
  }

  private async impact(
    published: Awaited<ReturnType<ContentCatalog["posts"]>>,
    before: readonly Category[],
    after: readonly Category[],
    where: (id: string) => string | null | undefined,
  ): Promise<VisibilityImpact> {
    const hidden: OrganizedItem[] = [];
    const shown: OrganizedItem[] = [];
    const privateAfter = new Set<string>();
    for (const post of published) {
      const was = isPrivateCategory(before, post.category);
      const is = isPrivateCategory(after, where(post.id) ?? null);
      if (is) privateAfter.add(post.id);
      if (!was && is) hidden.push({ id: post.id, title: post.title });
      if (was && !is) shown.push({ id: post.id, title: post.title });
    }
    if (hidden.length === 0) return { hidden, shown, referencing: [] };
    const hiddenIds = new Set(hidden.map((p) => p.id));
    const referencing: OrganizedItem[] = published
      .filter((p) => !privateAfter.has(p.id) && p.refs.some((id) => hiddenIds.has(id)))
      .map((p) => ({ id: p.id, title: p.title }));
    for (const note of await this.deps.catalog.notes()) {
      if (note.refs.some((id) => hiddenIds.has(id))) {
        referencing.push({ id: note.id, title: note.excerpt.split("\n")[0] ?? "" });
      }
    }
    return { hidden, shown, referencing };
  }
}

function commitMessage(
  operations: readonly OrganizeOperation[],
  list: readonly Category[],
): string {
  const moves = operations.filter((op) => op.type === "movePosts");
  if (moves.length === operations.length) {
    const targets = new Set(moves.map((op) => op.category));
    const count = moves.reduce((n, op) => n + op.ids.length, 0);
    const [target] = [...targets];
    if (targets.size === 1) {
      const name = list.find((c) => c.id === target)?.slug ?? "no category";
      return `content: move ${count} post${count === 1 ? "" : "s"} to ${name}`;
    }
  }
  return "content: organize categories";
}

/** The category of every post: a published one's from its file, a draft's from `unpublished`. */
function placement(
  published: readonly { id: string; category: string | null }[],
  unpublished: ReadonlyMap<string, string>,
  draftKeys: readonly string[],
): Map<string, string | null> {
  const placed = new Map<string, string | null>(published.map((p) => [p.id, p.category]));
  for (const key of draftKeys) {
    const id = key.slice(DRAFT_PREFIX.length);
    if (!placed.has(id)) placed.set(id, unpublished.get(id) ?? null);
  }
  return placed;
}
