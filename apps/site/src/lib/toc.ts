import type { TocEntry } from "@blog/document";
import { escapeHtml } from "@blog/document/html";

/**
 * The `<ul class="toc-list">` for a post's headings, or "" with fewer than two headings.
 * Shared by the desktop TOC (`tocHtml`) and the SSR mobile TOC panel in `Header.astro`.
 */
export function tocListHtml(toc: readonly TocEntry[]): string {
  if (toc.length < 2) return "";
  const top = Math.min(...toc.map((entry) => entry.level));
  const items = toc
    .map(
      (entry) =>
        `<li style="padding-left: ${(entry.level - top) * 0.75}rem">` +
        `<a href="#${escapeHtml(entry.id)}" class="toc-link">${escapeHtml(entry.text)}</a>` +
        "</li>",
    )
    .join("");
  return `<ul class="toc-list">${items}</ul>`;
}

/**
 * A post's table of contents as HTML, or "" with fewer than two headings. Rendered at build
 * time for both kinds of post: `Toc.astro` prints it, and a locked post carries it inside its
 * encrypted body so the page can show it after unlocking.
 */
export function tocHtml(toc: readonly TocEntry[], label: string): string {
  const list = tocListHtml(toc);
  if (!list) return "";
  const name = escapeHtml(label);
  return (
    `<nav aria-label="${name}" data-toc class="toc">` +
    `<p class="toc-heading">${name}</p>` +
    '<div class="toc-scroll" data-toc-scroll>' +
    '<span class="toc-indicator" data-toc-indicator aria-hidden="true"></span>' +
    list +
    "</div>" +
    "</nav>"
  );
}
