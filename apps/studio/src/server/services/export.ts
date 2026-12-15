/**
 * Posts as Markdown files, for the editor's export and the `export_post` tool: the latest version
 * (the draft if there is one, else the published post), with front matter, and references as
 * links to the site.
 */
import { isPrivateCategory, SLUG_PATTERN } from "@blog/content";
import type { Doc } from "@blog/document";
import { type ExportedReference, exportMarkdown } from "@blog/document/markdown";
import { postRefs } from "@blog/document/refs";
import { NotFoundError } from "../domain/errors";
import type { PostDraft } from "../domain/post";
import type { ContentCatalog } from "./catalog";
import type { CategoryService } from "./categories";
import type { PostService } from "./posts";
import type { SeriesService } from "./series";

export interface MarkdownFile {
  /** `<slug>.md`, or `<id>.md` while the slug is not a valid one. */
  readonly filename: string;
  readonly markdown: string;
}

export interface ExportOptions {
  /** Inline HTML for what Markdown cannot say; false: plain Markdown (`ExportOptions` there). */
  readonly html: boolean;
}

export interface ExportServiceDeps {
  readonly posts: Pick<PostService, "get">;
  readonly catalog: Pick<ContentCatalog, "posts">;
  readonly categories: Pick<CategoryService, "list">;
  readonly series: Pick<SeriesService, "list">;
  /** The live site's origin (`SITE_URL`): references link there. */
  readonly siteUrl: string;
}

/** Shown for a post that has no title yet. */
const UNTITLED = "无标题";

export class ExportService {
  constructor(private readonly deps: ExportServiceDeps) {}

  async post(id: string, options: ExportOptions): Promise<MarkdownFile> {
    const { post } = await this.deps.posts.get(id);
    const [references, series] = await Promise.all([
      this.references(post.doc),
      this.seriesTitle(post.series),
    ]);
    const body = exportMarkdown(post.doc, {
      html: options.html,
      resolvePost: (ref) => references.get(ref) ?? null,
      siteUrl: this.deps.siteUrl,
    });
    return {
      filename: `${SLUG_PATTERN.test(post.slug) ? post.slug : post.id}.md`,
      markdown: `${frontMatter(post, series)}\n${body}`,
    };
  }

  /**
   * The posts the document references: published ones link to the site, unless they are in a
   * private category (never on the site); a post only in drafts is its title alone.
   */
  private async references(doc: Doc): Promise<Map<string, ExportedReference>> {
    const ids = postRefs(doc);
    const result = new Map<string, ExportedReference>();
    if (ids.length === 0) return result;
    const [posts, { data: categories }] = await Promise.all([
      this.deps.catalog.posts(),
      this.deps.categories.list(),
    ]);
    const published = new Map(posts.map((post) => [post.id, post]));
    const drafts: string[] = [];
    for (const id of ids) {
      const post = published.get(id);
      if (!post) drafts.push(id);
      else {
        const onSite = !isPrivateCategory(categories, post.category);
        const href = onSite ? new URL(`/posts/${post.slug}`, this.deps.siteUrl).href : null;
        result.set(id, { title: post.title, href });
      }
    }
    await Promise.all(
      drafts.map(async (id) => {
        const title = await this.draftTitle(id);
        if (title !== null) result.set(id, { title, href: null });
      }),
    );
    return result;
  }

  /** The title of a post never published; null when there is no such post. */
  private async draftTitle(id: string): Promise<string | null> {
    try {
      const { post } = await this.deps.posts.get(id);
      return post.title || UNTITLED;
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  private async seriesTitle(id: string | null): Promise<string | null> {
    if (id === null) return null;
    const { data: series } = await this.deps.series.list();
    return series.find((entry) => entry.id === id)?.title ?? null;
  }
}

/**
 * YAML front matter with the fields most Markdown tools read; empty ones are left out. Values
 * are written as JSON, which YAML reads as it is, so no title or summary needs escaping rules.
 */
function frontMatter(post: PostDraft, series: string | null): string {
  const fields: [string, string | readonly string[] | null][] = [
    ["title", post.title],
    ["slug", post.slug],
    ["date", post.publishedAt],
    ["tags", post.tags],
    ["series", series],
    ["summary", post.summary],
  ];
  const lines = fields
    .filter(([, value]) => value !== null && value.length > 0)
    .map(([name, value]) => `${name}: ${JSON.stringify(value)}`);
  return ["---", ...lines, "---", ""].join("\n");
}
