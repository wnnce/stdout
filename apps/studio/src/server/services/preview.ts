/** Rendering a document the way the site does, with the site's default theme. */
import type { Doc } from "@blog/document";
import { renderDocument } from "@blog/document/render";
import { codeThemes, resolveTheme, themeCss } from "@blog/document/themes";
import type { ContentCatalog } from "./catalog";
import type { SettingsService } from "./settings";

export interface Preview {
  readonly html: string;
  /** Theme tokens scoped to `.site-preview`. */
  readonly css: string;
  readonly theme: string;
  readonly dark: boolean;
  readonly wordCount: number;
}

/** The scope the preview's theme CSS applies to; the client renders into this class. */
export const PREVIEW_SCOPE = ".site-preview";

export interface PreviewServiceDeps {
  readonly settings: Pick<SettingsService, "site">;
  readonly catalog: Pick<ContentCatalog, "posts">;
}

export class PreviewService {
  constructor(private readonly deps: PreviewServiceDeps) {}

  async render(doc: Doc): Promise<Preview> {
    const { data: site } = await this.deps.settings.site();
    const theme = await resolveTheme(site.themes.default);
    // References point to the live site: the preview has no pages of its own.
    const posts = new Map((await this.deps.catalog.posts()).map((post) => [post.id, post]));
    const rendered = await renderDocument(doc, {
      codeThemes: codeThemes([theme]),
      resolvePost: (id) => {
        const post = posts.get(id);
        return post
          ? { title: post.title, href: new URL(`/posts/${post.slug}`, site.url).href }
          : null;
      },
      labels: { copy: "复制", diagramSource: "查看源码", unavailablePost: "文章不可用" },
    });
    return {
      html: rendered.html,
      css: themeCss([theme], PREVIEW_SCOPE),
      theme: theme.id,
      dark: theme.type === "dark",
      wordCount: rendered.wordCount,
    };
  }
}
