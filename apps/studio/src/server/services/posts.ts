/**
 * Posts: drafts live in the draft table, published posts are `content/posts/<id>.json`.
 * Publishing validates the draft against the published schema and commits it in one commit.
 * A post's category is not part of its draft (Design 07): it is in the published file, or in
 * `PostCategories` while there is none, and only `OrganizeService` moves it.
 */
import {
  type Category,
  categoryWithDescendants,
  isPrivateCategory,
  normalizeTags,
  newId,
  type Post,
  postEditHistory,
  postFile,
  postSchema,
  tagSlug,
} from "@blog/content";
import { postRefs } from "@blog/document/refs";
import type { Clock } from "../domain/clock";
import {
  ContentConflictError,
  describeIssues,
  ErrorCode,
  NotFoundError,
  ValidationError,
} from "../domain/errors";
import { emptyPostDraft, type PostDraft, postDraftSchema, type PostStatus } from "../domain/post";
import { jsonChange } from "../platform/content/files";
import type { Revision } from "../domain/publishing";
import type { ContentStore } from "../platform/content/types";
import type { DraftContent, Drafts } from "../platform/drafts";
import type { PostCategories } from "../platform/post-categories";
import type { ContentCatalog, PublishedPost } from "./catalog";
import type { CategoryService } from "./categories";
import { checkReferences } from "./references";
import type { SeriesService } from "./series";
import type { SettingsService } from "./settings";

export interface PostSummary {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly status: PostStatus;
  readonly publishedAt: string | null;
  /** When the post or its draft was last edited. */
  readonly editedAt: string;
  readonly pinned: boolean;
  readonly encrypted: boolean;
  readonly tags: readonly string[];
  readonly category: string | null;
  /** In a private category: committed, but never on the site. */
  readonly private: boolean;
}

export interface PostPage {
  readonly items: PostSummary[];
  /** Matching posts in total, for "showing n of total". */
  readonly total: number;
}

/** A tag and how many posts (published or draft) carry it. */
export interface TagCount {
  readonly name: string;
  readonly posts: number;
}

/** The `category` filter for posts in no category. */
export const UNCATEGORIZED = "none";

export interface PostQuery {
  readonly q?: string | undefined;
  readonly status?: PostStatus | "all" | undefined;
  /** A category id (its subcategories included), or `UNCATEGORIZED`. */
  readonly category?: string | undefined;
  readonly offset?: number | undefined;
  readonly limit?: number | undefined;
}

export interface PostDetail {
  readonly post: PostDraft;
  readonly status: PostStatus;
  /** Timestamp of the saved draft, sent back on the next save; null without a draft. */
  readonly draftUpdatedAt: number | null;
  /** Slugs the published post had before; they redirect to it. Kept by publishing, not edited. */
  readonly aliases: readonly string[];
  readonly category: string | null;
  readonly private: boolean;
}

/** How many posts (published or draft) each category holds itself, subcategories not counted. */
export interface CategoryCounts {
  readonly counts: Readonly<Record<string, number>>;
  readonly uncategorized: number;
  readonly total: number;
}

const FIELD_NAMES = ["title", "slug", "summary", "tags", "series", "doc"] as const;
type FieldName = (typeof FIELD_NAMES)[number];

/**
 * The fields a new post may start with, or an edit may change. A field left out, or undefined,
 * keeps its value.
 */
export type PostFields = { readonly [K in FieldName]?: PostDraft[K] | undefined };

/** Only the fields actually given. */
function given(fields: PostFields): Partial<Pick<PostDraft, FieldName>> {
  const result: Partial<Pick<PostDraft, FieldName>> = {};
  for (const name of FIELD_NAMES) {
    const value = fields[name];
    if (value !== undefined) Object.assign(result, { [name]: value });
  }
  return result;
}

export const POST_PAGE_DEFAULT = 30;
export const POST_PAGE_MAX = 100;

export interface PostServiceDeps {
  readonly store: ContentStore;
  readonly drafts: Drafts;
  readonly catalog: Pick<ContentCatalog, "posts">;
  readonly settings: Pick<SettingsService, "site">;
  readonly series: Pick<SeriesService, "list">;
  readonly categories: Pick<CategoryService, "list">;
  readonly postCategories: PostCategories;
  readonly now: Clock;
}

/** Post drafts are keyed `post:<id>`. */
export const DRAFT_PREFIX = "post:";
const draftKey = (id: string) => `${DRAFT_PREFIX}${id}`;

/** What a listing needs from a draft, stored with it so listings never read the documents. */
const draftSummarySchema = postDraftSchema.pick({
  id: true,
  slug: true,
  title: true,
  tags: true,
  publishedAt: true,
  pinned: true,
  encryption: true,
});

/** A post draft as the draft table stores it: with its summary. */
function stored(post: PostDraft): DraftContent {
  const { id, slug, title, tags, publishedAt, pinned, encryption } = post;
  return { data: post, summary: { id, slug, title, tags, publishedAt, pinned, encryption } };
}

/** The draft of a published post: what publishing keeps or sets is not part of it. */
function toDraft(post: Post): PostDraft {
  const {
    updatedAt: _updated,
    editHistory: _history,
    aliases: _aliases,
    category: _category,
    ...rest
  } = post;
  return rest;
}

/** The old slugs of a post about to go live under `slug`: its live slug joins them. */
function aliasesFor(live: PublishedPost | undefined, slug: string): string[] {
  if (!live) return [];
  return [...new Set([...live.aliases, live.slug])].filter((name) => name !== slug);
}

export class PostService {
  constructor(private readonly deps: PostServiceDeps) {}

  /** Posts and drafts, most recently edited first, filtered and paged. */
  async list(query: PostQuery = {}): Promise<PostPage> {
    const q = query.q?.trim().toLowerCase() ?? "";
    const status = query.status ?? "all";
    // The categories file matters only to filter by a category, or once a post is in one.
    const filterById = query.category !== undefined && query.category !== UNCATEGORIZED;
    const [rows, filterCategories] = await Promise.all([
      this.summaries(),
      filterById ? this.categories() : null,
    ]);
    const categories =
      filterCategories ?? (await this.categories(rows.some((row) => row.category !== null)));
    const inCategory = categoryFilter(categories, query.category);
    const matches = rows
      .map((row) => ({ ...row, private: isPrivateCategory(categories, row.category) }))
      .filter((post) => status === "all" || post.status === status)
      .filter((post) => inCategory(post.category))
      .filter(
        (post) =>
          !q ||
          post.title.toLowerCase().includes(q) ||
          post.slug.includes(q) ||
          post.tags.some((tag) => tag.toLowerCase().includes(q)),
      );
    const offset = Math.max(0, query.offset ?? 0);
    const limit = Math.min(POST_PAGE_MAX, Math.max(1, query.limit ?? POST_PAGE_DEFAULT));
    return { items: matches.slice(offset, offset + limit), total: matches.length };
  }

  /**
   * Every tag on a post or a draft (a draft's tags stand for its post), most used first. Tags
   * that differ only in case or punctuation share a slug and count as one, spelled as on the
   * most recently edited post.
   */
  async tags(): Promise<TagCount[]> {
    const counts = new Map<string, { name: string; posts: number }>();
    for (const post of await this.summaries()) {
      for (const name of normalizeTags(post.tags)) {
        const slug = tagSlug(name);
        const counted = counts.get(slug);
        if (counted) counted.posts += 1;
        else counts.set(slug, { name, posts: 1 });
      }
    }
    return [...counts.values()].sort((a, b) => b.posts - a.posts || a.name.localeCompare(b.name));
  }

  async categoryCounts(): Promise<CategoryCounts> {
    const counts: Record<string, number> = {};
    let uncategorized = 0;
    const summaries = await this.summaries();
    for (const post of summaries) {
      if (post.category === null) uncategorized += 1;
      else counts[post.category] = (counts[post.category] ?? 0) + 1;
    }
    return { counts, uncategorized, total: summaries.length };
  }

  /** A new draft, empty but for `fields`, in `category`; returns its id and timestamp. */
  async create(
    fields: PostFields = {},
    category: string | null = null,
  ): Promise<{ id: string; updatedAt: number }> {
    if (category !== null) {
      const { data: categories } = await this.deps.categories.list();
      if (!categories.some((c) => c.id === category)) throw new ValidationError("分类不存在");
    }
    const id = newId();
    const draft = this.parseDraft({ ...emptyPostDraft(id), ...given(fields) });
    const updatedAt = await this.deps.drafts.save(draftKey(id), stored(draft), {
      expectedUpdatedAt: null,
      baseSha: null,
    });
    if (category !== null) await this.deps.postCategories.set([id], category);
    return { id, updatedAt };
  }

  async get(id: string): Promise<PostDetail> {
    const [record, file, draftCategory] = await Promise.all([
      this.deps.drafts.get(draftKey(id)),
      this.deps.store.read(postFile(id)),
      this.deps.postCategories.get(id),
    ]);
    const live = file ? postSchema.parse(JSON.parse(file.content)) : null;
    if (!record && !live) throw new NotFoundError("文章不存在", ErrorCode.POST_NOT_FOUND);
    const category = live ? live.category : draftCategory;
    const categories = await this.categories(category !== null);
    const placed = {
      aliases: live?.aliases ?? [],
      category,
      private: isPrivateCategory(categories, category),
    };
    if (record) {
      return {
        post: postDraftSchema.parse(record.data),
        status: live ? "changed" : "draft",
        draftUpdatedAt: record.updatedAt,
        ...placed,
      };
    }
    // Checked above: without a draft there is a published file.
    return { post: toDraft(live as Post), status: "published", draftUpdatedAt: null, ...placed };
  }

  /**
   * Saves the editor's copy; `expectedUpdatedAt` is the draft timestamp the editor last saw. With
   * one, the draft exists and the save is a single guarded update. Without one, this is the first
   * edit of a published post, and the draft remembers which version of the file it started from.
   */
  async saveDraft(id: string, post: PostDraft, expectedUpdatedAt: number | null): Promise<number> {
    if (post.id !== id) throw new ValidationError("文章 id 不一致");
    const key = draftKey(id);
    const data = stored({ ...post, tags: normalizeTags(post.tags) });
    if (expectedUpdatedAt !== null) {
      return this.deps.drafts.save(key, data, { expectedUpdatedAt, baseSha: null });
    }
    const file = await this.deps.store.read(postFile(id));
    // Never published and no draft: no such post. With a draft (made by `create`), the insert
    // below reports the conflict.
    if (!file && !(await this.deps.drafts.exists(key))) {
      throw new NotFoundError("文章不存在", ErrorCode.POST_NOT_FOUND);
    }
    return this.deps.drafts.save(key, data, {
      expectedUpdatedAt: null,
      baseSha: file?.sha ?? null,
    });
  }

  /**
   * Changes some fields of the post's draft, starting a draft from the published post when there
   * is none. `expectedUpdatedAt` is the draft timestamp the caller read (null: no draft yet).
   */
  async update(id: string, fields: PostFields, expectedUpdatedAt: number | null): Promise<number> {
    const { post } = await this.get(id);
    return this.saveDraft(id, this.parseDraft({ ...post, ...given(fields) }), expectedUpdatedAt);
  }

  async discardDraft(id: string): Promise<void> {
    if (!(await this.deps.store.read(postFile(id)))) {
      throw new ValidationError("从未发布的文章不能丢弃草稿，请直接删除");
    }
    await this.deps.drafts.delete(draftKey(id));
  }

  /**
   * Validates the draft and commits it; returns the commit id. When the slug changed, the old
   * one is kept in `aliases`, so links to it keep working. The post keeps the category it is in;
   * in a private one, it is committed but stays off the site.
   */
  async publish(id: string, message?: string): Promise<string> {
    const record = await this.deps.drafts.get(draftKey(id));
    if (!record) throw new ValidationError("没有需要发布的修改");
    const draft = postDraftSchema.parse(record.data);
    const now = this.deps.now().toISOString();
    const parsed = postSchema.safeParse({
      ...draft,
      publishedAt: draft.publishedAt ?? now,
      updatedAt: now,
    });
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    const path = postFile(id);
    // Everything publishing checks against, read at once.
    const [published, draftCategory, series, site, current] = await Promise.all([
      this.deps.catalog.posts(),
      this.deps.postCategories.get(id),
      parsed.data.series ? this.deps.series.list() : null,
      parsed.data.encryption ? this.deps.settings.site() : null,
      record.baseSha !== null ? this.deps.store.read(path) : null,
    ]);
    const live = published.find((p) => p.id === id);
    const category = live ? live.category : draftCategory;
    // Needed to know whether the post is private, or which posts it references are.
    const references = postRefs(parsed.data.doc).some((ref) => ref !== id);
    const categories = await this.categories(category !== null || references);
    checkReferences(parsed.data.doc, published, categories, {
      selfId: id,
      fromPrivate: isPrivateCategory(categories, category),
    });
    const post = { ...parsed.data, aliases: aliasesFor(live, parsed.data.slug), category };
    for (const other of published.filter((p) => p.id !== id)) {
      if (other.slug === post.slug) {
        throw new ValidationError(`链接名“${post.slug}”已被其他文章使用`);
      }
      if (other.aliases.includes(post.slug)) {
        throw new ValidationError(
          `链接名“${post.slug}”是《${other.title}》以前的链接，还在跳转到那篇文章`,
        );
      }
    }
    if (series && !series.data.some((s) => s.id === post.series)) {
      throw new ValidationError("文章所属的系列不存在，请重新选择");
    }
    if (site && post.encryption) {
      const group = post.encryption.group;
      if (!site.data.encryptionGroups.some((g) => g.id === group)) {
        throw new ValidationError(`加密分组“${group}”不存在，请先在设置里添加`);
      }
    }
    let editHistory: readonly string[] = [];
    if (record.baseSha !== null) {
      if (current?.sha !== record.baseSha) throw new ContentConflictError([path]);
      editHistory = [...postEditHistory(postSchema.parse(JSON.parse(current.content))), now];
    }
    const commit = await this.deps.store.commit(
      `content: ${message?.trim() || `publish ${post.slug}`}`,
      jsonChange(path, { ...post, editHistory }),
      record.baseSha,
    );
    await this.deps.drafts.delete(draftKey(id));
    // From now on the file holds the category.
    if (!live) await this.deps.postCategories.set([id], null);
    return commit;
  }

  /** Removes the published file but keeps the post as a draft. */
  async unpublish(id: string): Promise<void> {
    const path = postFile(id);
    const [file, record] = await Promise.all([
      this.deps.store.read(path),
      this.deps.drafts.get(draftKey(id)),
    ]);
    if (!file) throw new ValidationError("文章还没有发布");
    const live = postSchema.parse(JSON.parse(file.content));
    const post = record ? postDraftSchema.parse(record.data) : toDraft(live);
    await this.deps.store.commit(
      `content: unpublish ${post.slug}`,
      { path, content: null },
      file.sha,
    );
    await this.deps.drafts.put(draftKey(id), stored(post), { baseSha: null });
    // Without the file, the post's category is kept with its draft.
    await this.deps.postCategories.set([id], live.category);
  }

  /** Deletes the published file (one commit) and the draft. */
  async remove(id: string): Promise<void> {
    const path = postFile(id);
    const file = await this.deps.store.read(path);
    if (file) {
      await this.deps.store.commit(`content: delete post ${id}`, { path, content: null }, file.sha);
    }
    await this.deps.drafts.delete(draftKey(id));
    await this.deps.postCategories.set([id], null);
  }

  revisions(id: string): Promise<Revision[]> {
    return this.deps.store.history(postFile(id));
  }

  /** Puts an old published version into the draft; history itself is never rewritten. */
  async restore(id: string, commit: string): Promise<void> {
    const path = postFile(id);
    const key = draftKey(id);
    const [content, hasDraft, file] = await Promise.all([
      this.deps.store.readAt(path, commit),
      this.deps.drafts.exists(key),
      this.deps.store.read(path),
    ]);
    if (!content) throw new NotFoundError("找不到这个版本", ErrorCode.REVISION_NOT_FOUND);
    const post = toDraft(postSchema.parse(JSON.parse(content)));
    // A new draft starts from the current file; an existing one keeps the version it started from.
    if (hasDraft) await this.deps.drafts.put(key, stored(post));
    else await this.deps.drafts.put(key, stored(post), { baseSha: file?.sha ?? null });
  }

  /** The categories, read only when `needed` (one GitHub request less otherwise). */
  private async categories(needed = true): Promise<Category[]> {
    return needed ? (await this.deps.categories.list()).data : [];
  }

  private parseDraft(value: unknown): PostDraft {
    const parsed = postDraftSchema.safeParse(value);
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    return parsed.data;
  }

  /**
   * Published posts, each replaced by its draft when it has one, most recently edited first.
   * Drafts are read by their stored summaries, without their documents.
   */
  private async summaries(): Promise<SummaryRow[]> {
    const [published, drafts, unpublished] = await Promise.all([
      this.published(),
      this.deps.drafts.summaries(DRAFT_PREFIX),
      this.deps.postCategories.all(),
    ]);
    const live = new Map(published.map((p) => [p.id, p]));
    const summaries = new Map(live);
    for (const row of drafts) {
      const draft = draftSummarySchema.parse(row.summary);
      const post = live.get(draft.id);
      summaries.set(draft.id, {
        id: draft.id,
        slug: draft.slug,
        title: draft.title,
        status: post ? "changed" : "draft",
        publishedAt: post?.publishedAt ?? draft.publishedAt,
        editedAt: new Date(row.updatedAt).toISOString(),
        pinned: draft.pinned,
        encrypted: draft.encryption !== null,
        tags: draft.tags,
        category: post ? post.category : (unpublished.get(draft.id) ?? null),
      });
    }
    return [...summaries.values()].sort((a, b) => Date.parse(b.editedAt) - Date.parse(a.editedAt));
  }

  /** Summaries of all published posts. */
  private async published(): Promise<SummaryRow[]> {
    return (await this.deps.catalog.posts()).map((post) => ({
      id: post.id,
      slug: post.slug,
      title: post.title,
      status: "published",
      publishedAt: post.publishedAt,
      editedAt: post.updatedAt,
      pinned: post.pinned,
      encrypted: post.encrypted,
      tags: post.tags,
      category: post.category,
    }));
  }
}

/** A summary before the categories say whether it is private. */
type SummaryRow = Omit<PostSummary, "private">;

/** Whether a post in a category passes the `category` filter of a listing. */
function categoryFilter(
  categories: readonly Category[],
  filter: string | undefined,
): (category: string | null) => boolean {
  if (filter === undefined) return () => true;
  if (filter === UNCATEGORIZED) return (category) => category === null;
  const ids = categoryWithDescendants(categories, filter);
  return (category) => category !== null && ids.has(category);
}
