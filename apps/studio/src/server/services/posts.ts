/**
 * Posts: drafts live in the draft table, published posts are `content/posts/<id>.json`.
 * Publishing validates the draft against the published schema and commits it in one commit.
 */
import {
  normalizeTags,
  newId,
  type Post,
  postEditHistory,
  postFile,
  postSchema,
  tagSlug,
} from "@blog/content";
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
import type { Drafts } from "../platform/drafts";
import type { ContentCatalog } from "./catalog";
import type { PublishedPost } from "./catalog";
import type { ReferenceService } from "./references";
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

export interface PostQuery {
  readonly q?: string | undefined;
  readonly status?: PostStatus | "all" | undefined;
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
  readonly references: Pick<ReferenceService, "assertPublished">;
  readonly settings: Pick<SettingsService, "site">;
  readonly series: Pick<SeriesService, "list">;
  readonly now: Clock;
}

const draftKey = (id: string) => `post:${id}`;

/** The draft of a published post: the fields publishing sets are not part of it. */
function toDraft(post: Post): PostDraft {
  const { updatedAt: _updated, editHistory: _history, aliases: _aliases, ...rest } = post;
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
    const matches = (await this.summaries())
      .filter((post) => status === "all" || post.status === status)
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

  /** A new draft, empty but for `fields`; returns its id and timestamp. */
  async create(fields: PostFields = {}): Promise<{ id: string; updatedAt: number }> {
    const id = newId();
    const draft = this.parseDraft({ ...emptyPostDraft(id), ...given(fields) });
    const updatedAt = await this.deps.drafts.save(draftKey(id), draft, {
      expectedUpdatedAt: null,
      baseSha: null,
    });
    return { id, updatedAt };
  }

  async get(id: string): Promise<PostDetail> {
    const record = await this.deps.drafts.get(draftKey(id));
    const file = await this.deps.store.read(postFile(id));
    const live = file ? postSchema.parse(JSON.parse(file.content)) : null;
    const aliases = live?.aliases ?? [];
    if (record) {
      return {
        post: postDraftSchema.parse(record.data),
        status: live ? "changed" : "draft",
        draftUpdatedAt: record.updatedAt,
        aliases,
      };
    }
    if (!live) throw new NotFoundError("文章不存在", ErrorCode.POST_NOT_FOUND);
    return { post: toDraft(live), status: "published", draftUpdatedAt: null, aliases };
  }

  /** Saves the editor's copy; `expectedUpdatedAt` is the draft timestamp the editor last saw. */
  async saveDraft(id: string, post: PostDraft, expectedUpdatedAt: number | null): Promise<number> {
    if (post.id !== id) throw new ValidationError("文章 id 不一致");
    const key = draftKey(id);
    let baseSha: string | null = null;
    if (!(await this.deps.drafts.get(key))) {
      // The first edit of a published post: remember which version it started from.
      const file = await this.deps.store.read(postFile(id));
      if (!file) throw new NotFoundError("文章不存在", ErrorCode.POST_NOT_FOUND);
      baseSha = file.sha;
    }
    return this.deps.drafts.save(
      key,
      { ...post, tags: normalizeTags(post.tags) },
      { expectedUpdatedAt, baseSha },
    );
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
   * one is kept in `aliases`, so links to it keep working.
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
    await this.deps.references.assertPublished(parsed.data.doc, id);
    const published = await this.deps.catalog.posts();
    const post = {
      ...parsed.data,
      aliases: aliasesFor(
        published.find((p) => p.id === id),
        parsed.data.slug,
      ),
    };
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
    if (post.series) {
      const { data: series } = await this.deps.series.list();
      if (!series.some((s) => s.id === post.series)) {
        throw new ValidationError("文章所属的系列不存在，请重新选择");
      }
    }
    if (post.encryption) {
      const { data: site } = await this.deps.settings.site();
      const group = post.encryption.group;
      if (!site.encryptionGroups.some((g) => g.id === group)) {
        throw new ValidationError(`加密分组“${group}”不存在，请先在设置里添加`);
      }
    }
    const path = postFile(id);
    let editHistory: readonly string[] = [];
    if (record.baseSha !== null) {
      const current = await this.deps.store.read(path);
      if (current?.sha !== record.baseSha) throw new ContentConflictError([path]);
      editHistory = [...postEditHistory(postSchema.parse(JSON.parse(current.content))), now];
    }
    const commit = await this.deps.store.commit(
      `content: ${message?.trim() || `publish ${post.slug}`}`,
      jsonChange(path, { ...post, editHistory }),
      record.baseSha,
    );
    await this.deps.drafts.delete(draftKey(id));
    return commit;
  }

  /** Removes the published file but keeps the post as a draft. */
  async unpublish(id: string): Promise<void> {
    const path = postFile(id);
    const file = await this.deps.store.read(path);
    if (!file) throw new ValidationError("文章还没有发布");
    const record = await this.deps.drafts.get(draftKey(id));
    const post = record
      ? postDraftSchema.parse(record.data)
      : toDraft(postSchema.parse(JSON.parse(file.content)));
    await this.deps.store.commit(
      `content: unpublish ${post.slug}`,
      { path, content: null },
      file.sha,
    );
    await this.deps.drafts.put(draftKey(id), post, { baseSha: null });
  }

  /** Deletes the published file (one commit) and the draft. */
  async remove(id: string): Promise<void> {
    const path = postFile(id);
    const file = await this.deps.store.read(path);
    if (file) {
      await this.deps.store.commit(`content: delete post ${id}`, { path, content: null }, file.sha);
    }
    await this.deps.drafts.delete(draftKey(id));
  }

  revisions(id: string): Promise<Revision[]> {
    return this.deps.store.history(postFile(id));
  }

  /** Puts an old published version into the draft; history itself is never rewritten. */
  async restore(id: string, commit: string): Promise<void> {
    const path = postFile(id);
    const content = await this.deps.store.readAt(path, commit);
    if (!content) throw new NotFoundError("找不到这个版本", ErrorCode.REVISION_NOT_FOUND);
    const post = toDraft(postSchema.parse(JSON.parse(content)));
    const key = draftKey(id);
    if (await this.deps.drafts.get(key)) {
      await this.deps.drafts.put(key, post);
    } else {
      const file = await this.deps.store.read(path);
      await this.deps.drafts.put(key, post, { baseSha: file?.sha ?? null });
    }
  }

  private parseDraft(value: unknown): PostDraft {
    const parsed = postDraftSchema.safeParse(value);
    if (!parsed.success) throw new ValidationError(describeIssues(parsed.error));
    return parsed.data;
  }

  /** Published posts, each replaced by its draft when it has one, most recently edited first. */
  private async summaries(): Promise<PostSummary[]> {
    const published = new Map((await this.published()).map((p) => [p.id, p]));
    const summaries = new Map(published);
    for (const record of await this.deps.drafts.list("post:")) {
      const draft = postDraftSchema.parse(record.data);
      const live = published.get(draft.id);
      summaries.set(draft.id, {
        id: draft.id,
        slug: draft.slug,
        title: draft.title,
        status: live ? "changed" : "draft",
        publishedAt: live?.publishedAt ?? draft.publishedAt,
        editedAt: new Date(record.updatedAt).toISOString(),
        pinned: draft.pinned,
        encrypted: draft.encryption !== null,
        tags: draft.tags,
      });
    }
    return [...summaries.values()].sort((a, b) => Date.parse(b.editedAt) - Date.parse(a.editedAt));
  }

  /** Summaries of all published posts. */
  private async published(): Promise<PostSummary[]> {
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
    }));
  }
}
