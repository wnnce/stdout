/** Scroll threshold (px) after which the sticky header shows its border. */
const HEADER_SCROLL_PX = 12;
/** Scroll threshold (px) below which the back-to-top button stays hidden. */
const BACK_TO_TOP_PX = 320;
/** Upward travel (px) required to reveal the button (filters tiny bounce/jitter). */
const REVEAL_UP_PX = 24;
/** Downward travel (px) required to hide the button (filters minor downward nudges). */
const HIDE_DOWN_PX = 48;
/** Distance from the bottom edge (px) where the button reveals automatically. */
const BOTTOM_REVEAL_PX = 64;

/** Reading progress from 0 to 1 for the current scroll geometry. */
export function scrollProgress(
  scrollY: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const max = scrollHeight - clientHeight;
  if (max <= 0) return 0;
  return Math.min(1, Math.max(0, scrollY / max));
}

export interface BackToTopState {
  readonly visible: boolean;
  readonly lastY: number;
  /** Signed travel accumulated in the current direction (negative = up, positive = down). */
  readonly travel: number;
}

/**
 * Pure scroll-direction state machine for the back-to-top button:
 * hides while reading downward, reveals on deliberate upward scroll (or at the very bottom),
 * and always hides near the top. Hysteresis thresholds prevent jitter.
 */
export function nextBackToTopState(
  state: BackToTopState,
  y: number,
  scrollHeight: number,
  clientHeight: number,
  hovered = false,
): BackToTopState {
  if (y <= BACK_TO_TOP_PX) {
    return { visible: false, lastY: y, travel: 0 };
  }
  const atBottom = scrollHeight - (y + clientHeight) <= BOTTOM_REVEAL_PX;
  if (atBottom) {
    return { visible: true, lastY: y, travel: 0 };
  }
  const delta = y - state.lastY;
  if (delta === 0) return state;
  // Reset accumulated travel whenever scroll direction flips.
  const sameDirection = (delta > 0 && state.travel > 0) || (delta < 0 && state.travel < 0);
  const travel = sameDirection ? state.travel + delta : delta;
  if (!state.visible && travel <= -REVEAL_UP_PX) {
    return { visible: true, lastY: y, travel: 0 };
  }
  if (state.visible && !hovered && travel >= HIDE_DOWN_PX) {
    return { visible: false, lastY: y, travel: 0 };
  }
  return { visible: state.visible, lastY: y, travel };
}

/**
 * Unified passive scroll loop: drives the sticky header border, article reading progress line,
 * and the back-to-top button (hidden while reading down, smoothly revealed on upward scroll).
 */
export function setupScrollChrome(): void {
  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const progressBar = document.querySelector<HTMLElement>("[data-reading-progress]");
  const backToTop = document.querySelector<HTMLButtonElement>("[data-back-to-top]");

  let frame = 0;
  let hovered = false;
  let scrolled = false;
  let state: BackToTopState = { visible: false, lastY: window.scrollY, travel: 0 };

  function applyVisible(next: boolean): void {
    if (backToTop) backToTop.dataset.visible = next ? "true" : "false";
  }

  function updateHeaderAndProgress(y: number): void {
    const progress = scrollProgress(y, document.documentElement.scrollHeight, window.innerHeight);
    if (header && y > HEADER_SCROLL_PX !== scrolled) {
      scrolled = !scrolled;
      if (scrolled) header.dataset.scrolled = "";
      else delete header.dataset.scrolled;
    }
    if (progressBar) {
      progressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
    }
  }

  function onScrollFrame(): void {
    frame = 0;
    const y = window.scrollY;
    updateHeaderAndProgress(y);
    if (!backToTop) return;
    const next = nextBackToTopState(
      state,
      y,
      document.documentElement.scrollHeight,
      window.innerHeight,
      hovered,
    );
    if (next.visible !== state.visible) applyVisible(next.visible);
    state = next;
  }

  function schedule(): void {
    if (!frame) frame = requestAnimationFrame(onScrollFrame);
  }

  if (backToTop) {
    backToTop.addEventListener("pointerenter", () => {
      hovered = true;
    });
    backToTop.addEventListener("pointerleave", () => {
      hovered = false;
    });
    backToTop.addEventListener("click", () => {
      state = { visible: false, lastY: window.scrollY, travel: 0 };
      applyVisible(false);
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    });
  }

  updateHeaderAndProgress(window.scrollY);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
}
