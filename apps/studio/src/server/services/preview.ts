/** Rendering a document the way the site does, with both light and dark theme tokens. */
import type { Doc } from "@blog/document";
import { renderDocument } from "@blog/document/render";
import { DARK_THEME, LIGHT_THEME, themeCss } from "@blog/document/themes";
import type { ContentCatalog } from "./catalog";

export interface Preview {
  readonly html: string;
  /** Light and dark theme tokens scoped to `.site-preview`. */
  readonly css: string;
  readonly lightTheme: string;
  readonly darkTheme: string;
  readonly wordCount: number;
}

/** The scope the preview's theme CSS applies to; the client renders into this class. */
export const PREVIEW_SCOPE = ".site-preview";

export interface PreviewServiceDeps {
  readonly catalog: Pick<ContentCatalog, "posts">;
  /** The live site's origin (`SITE_URL`): references in the preview link there. */
  readonly siteUrl: string;
}

export class PreviewService {
  constructor(private readonly deps: PreviewServiceDeps) {}

  async render(doc: Doc): Promise<Preview> {
    // References point to the live site: the preview has no pages of its own.
    const posts = new Map((await this.deps.catalog.posts()).map((post) => [post.id, post]));
    const rendered = await renderDocument(doc, {
      resolvePost: (id) => {
        const post = posts.get(id);
        return post
          ? { title: post.title, href: new URL(`/posts/${post.slug}`, this.deps.siteUrl).href }
          : null;
      },
      labels: { copy: "复制", diagramSource: "查看源码", unavailablePost: "文章不可用" },
    });
    return {
      html: rendered.html,
      css: themeCss(PREVIEW_SCOPE),
      lightTheme: LIGHT_THEME.id,
      darkTheme: DARK_THEME.id,
      wordCount: rendered.wordCount,
    };
  }
}
