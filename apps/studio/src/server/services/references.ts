/**
 * References between content: finding posts to reference, resolving references for the editor
 * and the preview, backlinks, and the rule that published content references only published
 * posts (and public content only public ones, Design 07). A reference is a `postRef` node
 * holding a post id (Design 03).
 */
import type { Doc } from "@blog/document";
import { postRefs } from "@blog/document/refs";
import { type Category, isPrivateCategory } from "@blog/content";
import { ErrorCode, ValidationError } from "../domain/errors";
import type { CategoryService } from "./categories";
import type { ContentCatalog, PublishedPost } from "./catalog";

/** A post that can be referenced, as the editor's search lists it. */
export interface ReferableItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly publishedAt: string;
  /** In a private category: only private posts may reference it. */
  readonly private: boolean;
}

/** What a reference points to; `title` and `slug` are null when the post is not published. */
export interface ResolvedReference {
  readonly id: string;
  readonly title: string | null;
  readonly slug: string | null;
}

/** Published content that references a post. */
export interface Backlink {
  readonly kind: "post" | "note";
  readonly id: string;
  /** The post's title, or the note's text cut short. */
  readonly title: string;
  readonly date: string;
}

export const REFERENCE_SEARCH_DEFAULT = 10;
export const REFERENCE_SEARCH_MAX = 20;
/** Most ids one lookup takes: a long post references far fewer posts. */
export const MAX_REFERENCE_IDS = 100;
const NOTE_TITLE_LENGTH = 40;

export interface ReferenceServiceDeps {
  readonly catalog: Pick<ContentCatalog, "posts" | "notes">;
  readonly categories: Pick<CategoryService, "list">;
}

export class ReferenceService {
  constructor(private readonly deps: ReferenceServiceDeps) {}

  /** Published posts matching `q` (title, slug or tag), newest first. */
  async search(q = "", limit = REFERENCE_SEARCH_DEFAULT): Promise<ReferableItem[]> {
    const query = q.trim().toLowerCase();
    const max = Math.min(REFERENCE_SEARCH_MAX, Math.max(1, limit));
    const [posts, { data: categories }] = await Promise.all([
      this.deps.catalog.posts(),
      this.deps.categories.list(),
    ]);
    return posts
      .filter(
        (post) =>
          !query ||
          post.title.toLowerCase().includes(query) ||
          post.slug.includes(query) ||
          post.tags.some((tag) => tag.toLowerCase().includes(query)),
      )
      .sort(newestFirst)
      .slice(0, max)
      .map(({ id, slug, title, publishedAt, category }) => ({
        id,
        slug,
        title,
        publishedAt,
        private: isPrivateCategory(categories, category),
      }));
  }

  /** Each id with its published post's title and slug, in the order given. */
  async resolve(ids: readonly string[]): Promise<ResolvedReference[]> {
    const posts = await this.publishedById();
    return [...new Set(ids)].map((id) => {
      const post = posts.get(id);
      return { id, title: post?.title ?? null, slug: post?.slug ?? null };
    });
  }

  /** Published posts and notes that reference the post `id`, newest first. */
  async backlinks(id: string): Promise<Backlink[]> {
    const [posts, notes] = await Promise.all([
      this.deps.catalog.posts(),
      this.deps.catalog.notes(),
    ]);
    const links: Backlink[] = [
      ...posts
        .filter((post) => post.id !== id && post.refs.includes(id))
        .map((post) => ({
          kind: "post" as const,
          id: post.id,
          title: post.title,
          date: post.publishedAt,
        })),
      ...notes
        .filter((note) => note.refs.includes(id))
        .map((note) => ({
          kind: "note" as const,
          id: note.id,
          title: noteTitle(note.excerpt),
          date: note.createdAt,
        })),
    ];
    return links.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }

  /**
   * Refuses a document that references a post it may not (see `checkReferences`), reading the
   * published posts and the categories it needs.
   */
  async assertReferable(doc: Doc, options: ReferenceOptions = {}): Promise<void> {
    if (postRefs(doc).length === 0) return;
    const [posts, { data: categories }] = await Promise.all([
      this.deps.catalog.posts(),
      this.deps.categories.list(),
    ]);
    checkReferences(doc, posts, categories, options);
  }

  private async publishedById(): Promise<Map<string, PublishedPost>> {
    return new Map((await this.deps.catalog.posts()).map((post) => [post.id, post]));
  }
}

function newestFirst(a: PublishedPost, b: PublishedPost): number {
  return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
}

/** The first line of a note's text, short enough for a list entry. */
function noteTitle(excerpt: string): string {
  const line = excerpt.split("\n")[0] ?? "";
  return line.length > NOTE_TITLE_LENGTH ? `${line.slice(0, NOTE_TITLE_LENGTH)}…` : line;
}

export interface ReferenceOptions {
  /** The post being published, which may reference itself. */
  readonly selfId?: string;
  /** The document is private itself: it may reference private posts. */
  readonly fromPrivate?: boolean;
}

/**
 * Refuses a document that references a post that is not published (a draft, or an id that does
 * not exist), or, unless the document itself is private, a private post: the site would show
 * "unavailable" where the reference is. For callers that read `posts` and `categories` anyway.
 */
export function checkReferences(
  doc: Doc,
  posts: readonly PublishedPost[],
  categories: readonly Category[],
  options: ReferenceOptions = {},
): void {
  const ids = postRefs(doc).filter((id) => id !== options.selfId);
  if (ids.length === 0) return;
  const byId = new Map(posts.map((post) => [post.id, post]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new ValidationError(
      `引用的文章还没有发布：${missing.join("、")}。请先发布它们，或者删掉这些引用`,
      ErrorCode.UNPUBLISHED_REFERENCE,
    );
  }
  if (options.fromPrivate) return;
  const hidden = ids.flatMap((id) => {
    const post = byId.get(id);
    return post && isPrivateCategory(categories, post.category) ? [`《${post.title}》`] : [];
  });
  if (hidden.length > 0) {
    throw new ValidationError(
      `引用的文章在私密分类里：${hidden.join("")}。公开的内容不能引用私密文章`,
      ErrorCode.UNPUBLISHED_REFERENCE,
    );
  }
}
