/** Stale-post notices: built hidden, shown once a post has gone long without an update. */

/** How long after its last update a post counts as possibly out of date. */
export const STALE_AFTER_DAYS = 365;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isStale(updatedAt: string, afterDays: number, now: number): boolean {
  const updated = Date.parse(updatedAt);
  return Number.isFinite(updated) && now - updated > afterDays * DAY_MS;
}

export function setupStaleNotices(now: number = Date.now()): void {
  for (const notice of document.querySelectorAll<HTMLElement>("[data-stale-notice]")) {
    const afterDays = Number(notice.dataset.staleAfterDays);
    if (isStale(notice.dataset.updatedAt ?? "", afterDays, now)) notice.hidden = false;
  }
}
