/**
 * What agents do (Design 06 §3.3): the use cases behind the MCP tools. Agents read and write
 * Markdown; this turns it into documents and back (`@blog/document/markdown`) and leaves the
 * rules to the post, note and settings services, so an agent can do nothing the editor could not.
 */
import { docToMarkdown, type MarkdownResult, markdownToDoc } from "@blog/document/markdown";
import type { Doc } from "@blog/document/types";
import type { PostStatus } from "../domain/post";
import type { ContentCatalog } from "./catalog";
import type { NotePage, NoteService } from "./notes";
import type { PostPage, PostQuery, PostService } from "./posts";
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
  /** Tags of published posts, most used first, so new posts reuse them. */
  readonly tags: readonly { readonly name: string; readonly posts: number }[];
}

export interface AgentPost {
  readonly id: string;
  readonly title: string;
  readonly slug: string;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly status: PostStatus;
  readonly publishedAt: string | null;
  /** The draft's timestamp, to pass back when updating; null when there is no draft yet. */
  readonly updatedAt: number | null;
  readonly markdown: string;
  /** What the Markdown could not keep; rewriting the body loses it. */
  readonly losses: readonly string[];
}

export interface AgentNote {
  readonly id: string;
  readonly createdAt: string;
  readonly tags: readonly string[];
  readonly markdown: string;
  readonly losses: readonly string[];
}

/** Post fields as agents send them; the body is Markdown. Left out: unchanged. */
export interface AgentPostInput {
  readonly title?: string | undefined;
  readonly slug?: string | undefined;
  readonly summary?: string | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly markdown?: string | undefined;
}

export interface AgentServiceDeps {
  readonly posts: Pick<PostService, "list" | "get" | "create" | "update" | "publish">;
  readonly notes: Pick<NoteService, "list" | "get" | "create">;
  readonly settings: Pick<SettingsService, "site">;
  readonly catalog: Pick<ContentCatalog, "posts">;
  /** The live site's origin (`SITE_URL`). */
  readonly siteUrl: string;
}

export class AgentService {
  constructor(private readonly deps: AgentServiceDeps) {}

  async site(): Promise<AgentSite> {
    const [{ data: site }, posts] = await Promise.all([
      this.deps.settings.site(),
      this.deps.catalog.posts(),
    ]);
    const counts = new Map<string, number>();
    for (const post of posts) {
      for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const tags = [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, TOP_TAGS)
      .map(([name, count]) => ({ name, posts: count }));
    return {
      title: site.title,
      description: site.description,
      author: site.author,
      timezone: site.timezone,
      url: this.deps.siteUrl,
      tags,
    };
  }

  listPosts(query: PostQuery): Promise<PostPage> {
    return this.deps.posts.list(query);
  }

  async getPost(id: string): Promise<AgentPost> {
    const { post, status, draftUpdatedAt } = await this.deps.posts.get(id);
    const { markdown, losses } = await this.markdownOf(post.doc);
    return {
      id: post.id,
      title: post.title,
      slug: post.slug,
      summary: post.summary,
      tags: post.tags,
      status,
      publishedAt: post.publishedAt,
      updatedAt: draftUpdatedAt,
      markdown,
      losses,
    };
  }

  /** A new draft; nothing is published. */
  createPost(input: AgentPostInput): Promise<{ id: string; updatedAt: number }> {
    return this.deps.posts.create(fieldsOf(input));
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
    const { markdown, losses } = await this.markdownOf(note.doc);
    return { id: note.id, createdAt: note.createdAt, tags: note.tags, markdown, losses };
  }

  /** A note is published as it is created: notes have no drafts. */
  async createNote(
    markdown: string,
    tags: readonly string[],
  ): Promise<{ id: string; createdAt: string }> {
    const note = await this.deps.notes.create({ doc: markdownToDoc(markdown), tags });
    return { id: note.id, createdAt: note.createdAt };
  }

  /** The document as Markdown, its post references as links to the live site. */
  private async markdownOf(doc: Doc): Promise<MarkdownResult> {
    const posts = new Map((await this.deps.catalog.posts()).map((post) => [post.id, post]));
    return docToMarkdown(doc, {
      postRef: (id) => {
        const post = posts.get(id);
        return post
          ? { title: post.title, href: new URL(`/posts/${post.slug}`, this.deps.siteUrl).href }
          : null;
      },
    });
  }
}

function fieldsOf(input: AgentPostInput) {
  return {
    title: input.title,
    slug: input.slug,
    summary: input.summary,
    tags: input.tags === undefined ? undefined : [...input.tags],
    doc: input.markdown === undefined ? undefined : markdownToDoc(input.markdown),
  };
}
