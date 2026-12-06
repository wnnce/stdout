/** Notes on each page of the timeline; older ones go to `/notes/page/<n>`. */
export const NOTES_PER_PAGE = 30;

/** How many pages `total` items fill; at least one, so an empty list still has its page. */
export function pageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage));
}

/** The items on page `page` (1-based). */
export function pageItems<T>(items: readonly T[], page: number, perPage: number): T[] {
  return items.slice((page - 1) * perPage, page * perPage);
}

/** The path of a timeline page: the first is `/notes` itself. */
export function notesPagePath(page: number): string {
  return page === 1 ? "/notes" : `/notes/page/${page}`;
}
