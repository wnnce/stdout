import type { TocEntry } from "@blog/document";
import { escapeHtml } from "@blog/document/html";

/**
 * A post's table of contents as HTML, or "" with fewer than two headings. Rendered at build
 * time for both kinds of post: `Toc.astro` prints it, and a locked post carries it inside its
 * encrypted body so the page can show it after unlocking.
 */
export function tocHtml(toc: readonly TocEntry[], label: string): string {
  if (toc.length < 2) return "";
  const top = Math.min(...toc.map((entry) => entry.level));
  const items = toc
    .map(
      (entry) =>
        `<li style="padding-left: ${(entry.level - top) * 0.75 + 0.75}rem">` +
        `<a href="#${escapeHtml(entry.id)}" class="-ml-px block border-l border-transparent py-0.5 pl-3 text-fg-faint transition-colors hover:text-fg aria-[current=true]:border-accent aria-[current=true]:text-accent">${escapeHtml(entry.text)}</a>` +
        "</li>",
    )
    .join("");
  const name = escapeHtml(label);
  return (
    `<nav aria-label="${name}" data-toc class="toc">` +
    `<p class="mb-2 font-mono text-caption text-fg-faint">${name}</p>` +
    `<ul class="flex flex-col gap-1 border-l border-border-subtle text-small">${items}</ul>` +
    "</nav>"
  );
}
