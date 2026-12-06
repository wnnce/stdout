/** Hides notices outside their time window (the build only knows the build time). */
export function setupNotices(): void {
  const now = Date.now();
  for (const notice of document.querySelectorAll<HTMLElement>("[data-notice]")) {
    const starts = notice.dataset.starts ? Date.parse(notice.dataset.starts) : null;
    const ends = notice.dataset.ends ? Date.parse(notice.dataset.ends) : null;
    if ((starts !== null && starts > now) || (ends !== null && ends <= now)) notice.hidden = true;
  }
}
