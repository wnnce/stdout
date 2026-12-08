/** Which URLs content may link to or load: shared by the renderer and the Markdown converter. */

/** Links may point to http(s), mail, the same site, or an anchor. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (/^(https?:|mailto:)/i.test(href)) return href;
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  if (href.startsWith("#")) return href;
  return null;
}

/** Images come from object storage over http(s). */
export function safeImageSrc(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const src = value.trim();
  return /^https?:\/\//i.test(src) ? src : null;
}
