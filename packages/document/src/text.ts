import { POST_REF } from "./refs";
import type { DocNode } from "./types";

const BLOCK_SEPARATED = new Set([
  "paragraph",
  "heading",
  "codeBlock",
  "blockquote",
  "listItem",
  "taskItem",
  "tableCell",
  "tableHeader",
  "callout",
  "blockMath",
  "image",
]);

/** The title of a referenced post, or null when it is not available. */
export type PostTitle = (id: string) => string | null;

/**
 * Plain text of a node: text runs joined, blocks separated by newlines. A post reference reads
 * as the post's title when `postTitle` knows it, and as nothing otherwise.
 */
export function plainText(node: DocNode, postTitle?: PostTitle): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === POST_REF) return postTitle?.(String(node.attrs?.id ?? "")) ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "image") return String(node.attrs?.caption ?? node.attrs?.alt ?? "");
  if (node.type === "inlineMath" || node.type === "blockMath")
    return String(node.attrs?.latex ?? "");
  const joined = (node.content ?? []).map((child) => plainText(child, postTitle)).join("");
  return BLOCK_SEPARATED.has(node.type) && !joined.endsWith("\n") ? `${joined}\n` : joined;
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

/** CJK characters count one each; runs of other letters and digits count as words. */
export function countWords(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0;
  const words = text.replace(CJK, " ").match(WORD)?.length ?? 0;
  return cjk + words;
}

/** Minutes to read: about 400 CJK characters or 220 words a minute, at least one. */
export function readingMinutes(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0;
  const words = text.replace(CJK, " ").match(WORD)?.length ?? 0;
  return Math.max(1, Math.round(cjk / 400 + words / 220));
}

/**
 * URL fragment for a heading. Keeps letters of any script (so Chinese headings stay readable),
 * turns everything else into single dashes.
 */
export function headingSlug(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}
