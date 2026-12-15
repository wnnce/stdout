/**
 * What agents do (Design 06 §3.3): the use cases behind the MCP tools. Agents read and write
 * Markdown; this turns it into documents and back (`@blog/document/markdown`) and leaves the
 * rules to the post, note and settings services, so an agent can do nothing the editor could not.
 */
import { type Category, isPrivateCategory, type Series } from "@blog/content";
import { docToMarkdown, markdownToDoc } from "@blog/document/markdown";
import { postRefs } from "@blog/document/refs";
import type { Doc } from "@blog/document/types";
import type { PostStatus } from "../domain/post";
import type { ContentCatalog } from "./catalog";
import type { ExportService, MarkdownFile } from "./export";
import type { NotePage, NoteService } from "./notes";
import type { OrganizeResult, OrganizeService } from "./organize";
import type { PostPage, PostQuery, PostService, TagCount } from "./posts";
import type { SeriesService } from "./series";
import type { SettingsService } from "./settings";

/** Tags listed for context: the ones in use most. */
const TOP_TAGS = 50;

export interface AgentSite {
  readonly title: string;
  readonly description: string;
  readonly author: string;
  readonly timezone: string;
  /** The live site's origin: posts are at `<url>/posts/<slug>`. */
  readonly url: string;
  /** Tags on posts and drafts, most used first, so new posts reuse them. */
  readonly tags: readonly TagCount[];
  /** The series a post can join, by id. */
  readonly series: readonly Series[];
  /** The category tree (by `parent`), with `private` as it applies (inherited from above). */
  readonly categories: readonly (Category & { readonly effectivelyPrivate: boolean })[];
}

/** A post another one references (`[[id]]` in its Markdown); null title: not published. */
export interface AgentReference {
  readonly id: string;
  readonly title: string | null;
}

export interface AgentPost {
  readonly id: string;
  readonly title: string;
  readonly slug: string;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly series: string | null;
  readonly category: string | null;
  /** In a private category: committed, never on the site. */
  readonly private: boolean;
  readonly status: PostStatus;
  readonly publishedAt: string | null;
  /** The draft's timestamp, to pass back when updating; null when there is no draft yet. */
  readonly updatedAt: number | null;
  readonly markdown: string;
  /** What the Markdown could not keep; rewriting the body loses it. */
  readonly losses: readonly string[];
  readonly references: readonly AgentReference[];
}

export interface AgentNote {
  readonly id: string;
  readonly createdAt: string;
  readonly tags: readonly string[];
  readonly markdown: string;
  readonly losses: readonly string[];
  readonly references: readonly AgentReference[];
}

/** Post fields as agents send them; the body is Markdown. Left out: unchanged. */
export interface AgentPostInput {
  readonly title?: string | undefined;
  readonly slug?: string | undefined;
  readonly summary?: string | undefined;
  readonly tags?: readonly string[] | undefined;
  /** A series id; null takes the post out of its series. */
  readonly series?: string | null | undefined;
  readonly markdown?: string | undefined;
}

export interface AgentServiceDeps {
  readonly posts: Pick<PostService, "list" | "get" | "create" | "update" | "publish" | "tags">;
  readonly notes: Pick<NoteService, "list" | "get" | "create">;
  readonly exporter: Pick<ExportService, "post">;
  readonly settings: Pick<SettingsService, "site">;
  readonly series: Pick<SeriesService, "list">;
  readonly organize: Pick<OrganizeService, "overview" | "apply">;
  readonly catalog: Pick<ContentCatalog, "posts">;
  /** The live site's origin (`SITE_URL`). */
  readonly siteUrl: string;
}

export class AgentService {
  constructor(private readonly deps: AgentServiceDeps) {}

  async site(): Promise<AgentSite> {
    const [{ data: site }, tags, { data: series }, { categories }] = await Promise.all([
      this.deps.settings.site(),
      this.deps.posts.tags(),
      this.deps.series.list(),
      this.deps.organize.overview(),
    ]);
    return {
      title: site.title,
      description: site.description,
      author: site.author,
      timezone: site.timezone,
      url: this.deps.siteUrl,
      tags: tags.slice(0, TOP_TAGS),
      series,
      categories: categories.map((c) => ({
        ...c,
        effectivelyPrivate: isPrivateCategory(categories, c.id),
      })),
    };
  }

  listPosts(query: PostQuery): Promise<PostPage> {
    return this.deps.posts.list(query);
  }

  /** The post as a Markdown file to keep elsewhere, as the editor exports it. */
  exportPost(id: string, html: boolean): Promise<MarkdownFile> {
    return this.deps.exporter.post(id, { html });
  }

  async getPost(id: string): Promise<AgentPost> {
    const detail = await this.deps.posts.get(id);
    const { post, status, draftUpdatedAt } = detail;
    return {
      id: post.id,
      title: post.title,
      slug: post.slug,
      summary: post.summary,
      tags: post.tags,
      series: post.series,
      category: detail.category,
      private: detail.private,
      status,
      publishedAt: post.publishedAt,
      updatedAt: draftUpdatedAt,
      ...(await this.markdownOf(post.doc)),
    };
  }

  /** A new draft in `category`; nothing is published. */
  createPost(
    input: AgentPostInput,
    category: string | null = null,
  ): Promise<{ id: string; updatedAt: number }> {
    return this.deps.posts.create(fieldsOf(input), category);
  }

  /** Moves posts into a category (null: none) at once, published ones in one commit. */
  movePosts(
    ids: readonly string[],
    category: string | null,
    confirmVisibility: boolean,
  ): Promise<OrganizeResult> {
    return this.deps.organize.apply([{ type: "movePosts", ids, category }], { confirmVisibility });
  }

  /** Changes the draft; `updatedAt` is the one `getPost` returned. */
  async updatePost(
    id: string,
    input: AgentPostInput,
    updatedAt: number | null,
  ): Promise<{ updatedAt: number }> {
    return { updatedAt: await this.deps.posts.update(id, fieldsOf(input), updatedAt) };
  }

  async publishPost(id: string, message?: string): Promise<{ commit: string }> {
    return { commit: await this.deps.posts.publish(id, message) };
  }

  listNotes(query: { cursor?: string | undefined; limit?: number | undefined }): Promise<NotePage> {
    return this.deps.notes.list(query);
  }

  async getNote(id: string): Promise<AgentNote> {
    const note = await this.deps.notes.get(id);
    return {
      id: note.id,
      createdAt: note.createdAt,
      tags: note.tags,
      ...(await this.markdownOf(note.doc)),
    };
  }

  /** A note is published as it is created: notes have no drafts. */
  async createNote(
    markdown: string,
    tags: readonly string[],
  ): Promise<{ id: string; createdAt: string }> {
    const note = await this.deps.notes.create({ doc: markdownToDoc(markdown), tags });
    return { id: note.id, createdAt: note.createdAt };
  }

  /** The document as Markdown, with the titles of the posts it references as `[[id]]`. */
  private async markdownOf(
    doc: Doc,
  ): Promise<Pick<AgentPost, "markdown" | "losses" | "references">> {
    const ids = postRefs(doc);
    const posts = ids.length > 0 ? await this.deps.catalog.posts() : [];
    const titles = new Map(posts.map((post) => [post.id, post.title]));
    return {
      ...docToMarkdown(doc),
      references: ids.map((id) => ({ id, title: titles.get(id) ?? null })),
    };
  }
}

function fieldsOf(input: AgentPostInput) {
  return {
    title: input.title,
    slug: input.slug,
    summary: input.summary,
    tags: input.tags === undefined ? undefined : [...input.tags],
    series: input.series,
    doc: input.markdown === undefined ? undefined : markdownToDoc(input.markdown),
  };
}
