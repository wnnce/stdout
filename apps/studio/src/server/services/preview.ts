/** Rendering a document the way the site does, with the site's default theme. */
import type { Doc } from "@blog/document";
import { renderDocument } from "@blog/document/render";
import { codeThemes, resolveTheme, themeCss } from "@blog/document/themes";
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
}

export class PreviewService {
  constructor(private readonly deps: PreviewServiceDeps) {}

  async render(doc: Doc): Promise<Preview> {
    const { data: site } = await this.deps.settings.site();
    const theme = await resolveTheme(site.themes.default);
    const rendered = await renderDocument(doc, {
      codeThemes: codeThemes([theme]),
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
