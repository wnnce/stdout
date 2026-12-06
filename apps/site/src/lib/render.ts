import type { Doc } from "@blog/document";
import { type RenderedDocument, renderDocument } from "@blog/document/render";
import type { Locale } from "../i18n/messages";
import { translator } from "../i18n/messages";
import { getCodeThemes } from "./content";

const cache = new Map<string, Promise<RenderedDocument>>();

/**
 * Renders a document for a locale (the copy and source labels are localized). `key` identifies
 * the version, e.g. `${post.id}:${post.updatedAt}`, so the dev server re-renders after edits.
 */
export async function render(key: string, doc: Doc, locale: Locale): Promise<RenderedDocument> {
  const codeThemes = await getCodeThemes();
  const cacheKey = `${key}:${locale}:${Object.keys(codeThemes).join(",")}`;
  let rendered = cache.get(cacheKey);
  if (!rendered) {
    const t = translator(locale);
    rendered = renderDocument(doc, {
      codeThemes,
      labels: {
        copy: t("content.copy"),
        diagramSource: t("content.diagramSource"),
        unavailablePost: t("content.unavailablePost"),
      },
    });
    cache.set(cacheKey, rendered);
  }
  return rendered;
}
