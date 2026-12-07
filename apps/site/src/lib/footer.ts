/** Default destination when an ICP record number is configured without a custom link. */
export const DEFAULT_ICP_URL = "https://beian.miit.gov.cn/";

export type FooterSegment =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "link"; readonly label: string; readonly href: string };

const INLINE_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

/**
 * Splits a footer line into plain text and `http(s)` links written as `[label](https://...)`.
 * Non-http(s) URLs and malformed syntax stay plain text so rendering needs no raw HTML.
 */
export function parseFooterLinks(input: string): FooterSegment[] {
  const segments: FooterSegment[] = [];
  let cursor = 0;

  for (const match of input.matchAll(INLINE_LINK)) {
    const start = match.index;
    const label = match[1];
    const href = match[2];
    if (start === undefined || !label || !href) continue;
    if (start > cursor) segments.push({ type: "text", text: input.slice(cursor, start) });
    segments.push({ type: "link", label, href });
    cursor = start + match[0].length;
  }

  if (cursor < input.length) {
    segments.push({ type: "text", text: input.slice(cursor) });
  }
  return segments;
}
