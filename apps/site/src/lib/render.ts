import type { Post } from "@blog/content";
import { type Doc, postRefs } from "@blog/document";
import { type RenderedDocument, type ResolvePost, renderDocument } from "@blog/document/render";
import type { Locale } from "../i18n/messages";
import { translator } from "../i18n/messages";
import { localePath } from "../i18n/routing";
import { contentVersion, getCodeThemes, getContent } from "./content";
import { absolute } from "./seo";

/** Links in pages are site-relative; feeds need absolute URLs. */
export type LinkStyle = "relative" | "absolute";

const cache = new Map<string, Promise<RenderedDocument>>();

/**
 * Renders a document for a locale (the copy and source labels are localized, post references
 * link to that locale's pages). `key` identifies the version, e.g. `${post.id}:${post.updatedAt}`;
 * the cache key also carries the content version, so a renamed post updates every reference to
 * it on the dev server.
 */
export async function render(
  key: string,
  doc: Doc,
  locale: Locale,
  links: LinkStyle = "relative",
): Promise<RenderedDocument> {
  const codeThemes = await getCodeThemes();
  const themes = Object.keys(codeThemes).join(",");
  const cacheKey = `${key}:${locale}:${links}:${contentVersion()}:${themes}`;
  let rendered = cache.get(cacheKey);
  if (!rendered) {
    const t = translator(locale);
    const { site, posts } = await getContent();
    const byId = new Map(posts.map((post) => [post.id, post]));
    for (const id of postRefs(doc)) {
      // Not fatal: deleting a post in the studio must not break the build.
      if (!byId.has(id)) console.warn(`[refs] ${key} references an unavailable post: ${id}`);
    }
    const href = (post: Post) => {
      const path = localePath(locale, `/posts/${post.slug}`);
      return links === "absolute" ? absolute(site, path) : path;
    };
    const resolvePost: ResolvePost = (id) => {
      const post = byId.get(id);
      return post ? { title: post.title, href: href(post) } : null;
    };
    rendered = renderDocument(doc, {
      codeThemes,
      resolvePost,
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
