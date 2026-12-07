const CLEAR_PLACEHOLDER_MS = 280;

function clearPlaceholder(img: HTMLImageElement): void {
  const box = img.closest<HTMLElement>(".zoomable");
  if (!box?.style.getPropertyValue("--img-lqip")) return;
  box.style.removeProperty("--img-lqip");
}

/**
 * Progressive fade-in for article images: reveals inline ThumbHash placeholders (or a muted
 * surface fallback) while lazy-loaded images download, without hiding already-cached images.
 */
export function enhanceImages(root: ParentNode): void {
  for (const img of root.querySelectorAll<HTMLImageElement>(".content figure.image img")) {
    if (img.dataset.imgReady !== undefined) continue;
    img.dataset.imgReady = "";
    if (img.complete && img.naturalWidth > 0) {
      clearPlaceholder(img);
      continue;
    }
    img.dataset.loading = "";
    const finish = () => {
      delete img.dataset.loading;
      window.setTimeout(() => clearPlaceholder(img), CLEAR_PLACEHOLDER_MS);
    };
    img.addEventListener("load", finish, { once: true });
    img.addEventListener("error", finish, { once: true });
  }
}
