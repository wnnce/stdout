import { setupHeaderPanel } from "./panel";

/** Comfort-zone margin fraction: scroll the TOC when the active item leaves the middle 50%. */
const COMFORT_EDGE = 0.25;
/** Preferred vertical position (35% from top) when re-centering the active TOC item. */
const COMFORT_TARGET = 0.35;
/** Inset at each end of the left indicator bar relative to a TOC row. */
const BAR_INSET_PX = 4;
/** Fallback max duration for smooth jump scrolling on browsers without `scrollend`. */
const JUMP_SCROLL_MAX_MS = 1500;
/** Extra breathing room below the sticky header when deciding which heading is active. */
const ACTIVE_OFFSET_PX = 24;
/** Where the post page shows its desktop TOC aside and hides the mobile TOC bar (`lg`). */
const WIDE_LAYOUT = "(width >= 64rem)";

export interface ReadingPosition {
  /** The last heading whose top has passed the reading line; -1 before the first. */
  readonly index: number;
  /** How far the line has moved from that heading toward the next one, from 0 to 1. */
  readonly fraction: number;
}

/** Where the reader is, from the headings' tops on screen (in order) and the reading line. */
export function readingPosition(tops: readonly number[], line: number): ReadingPosition {
  let index = -1;
  for (let i = 0; i < tops.length; i++) {
    const top = tops[i];
    if (top !== undefined && top > line) break;
    index = i;
  }
  const from = tops[index];
  const to = tops[index + 1];
  if (from === undefined || to === undefined || !Number.isFinite(to) || to <= from) {
    return { index, fraction: 0 };
  }
  return { index, fraction: Math.min(1, Math.max(0, (line - from) / (to - from))) };
}

/**
 * Computes a comfortable target `scrollTop` for a TOC container so the active item stays in the
 * upper-middle reading band (showing upcoming headings below it instead of pinning to the bottom
 * edge). Returns `null` when the item is already comfortably in view.
 */
export function comfortScrollTop(
  itemTop: number,
  itemHeight: number,
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
): number | null {
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  if (maxScroll === 0) return null;
  const bandTop = scrollTop + clientHeight * COMFORT_EDGE;
  const bandBottom = scrollTop + clientHeight * (1 - COMFORT_EDGE);
  if (itemTop >= bandTop && itemTop + itemHeight <= bandBottom) return null;
  const target = Math.round(itemTop - clientHeight * COMFORT_TARGET);
  const clamped = Math.min(maxScroll, Math.max(0, target));
  return Math.abs(clamped - scrollTop) < 2 ? null : clamped;
}

let disposePrevious: (() => void) | null = null;

/** Scrolls `item` into the container's upper-middle comfort band without scrolling the outer page. */
function keepInComfortZone(container: HTMLElement, item: HTMLElement, instant = false): void {
  const target = comfortScrollTop(
    item.offsetTop,
    item.offsetHeight,
    container.scrollTop,
    container.clientHeight,
    container.scrollHeight,
  );
  if (target === null) return;
  const reduced = instant || matchMedia("(prefers-reduced-motion: reduce)").matches;
  container.scrollTo({ top: target, behavior: reduced ? "auto" : "smooth" });
}

/** Updates top/bottom gradient fade attributes on a scrollable TOC box. */
function updateFades(container: HTMLElement): void {
  const overflow = container.scrollHeight > container.clientHeight + 2;
  if (!overflow) {
    delete container.dataset.fadeTop;
    delete container.dataset.fadeBottom;
    return;
  }
  if (container.scrollTop > 4) container.dataset.fadeTop = "";
  else delete container.dataset.fadeTop;
  if (container.scrollTop + container.clientHeight < container.scrollHeight - 4) {
    container.dataset.fadeBottom = "";
  } else {
    delete container.dataset.fadeBottom;
  }
}

/**
 * Slides the desktop left bar continuously between the current heading's row and the next row,
 * matching the studio's outline indicator.
 */
function placeBar(
  indicator: HTMLElement | null,
  links: readonly HTMLAnchorElement[],
  { index, fraction }: ReadingPosition,
): void {
  if (!indicator) return;
  const from = index >= 0 ? links[index] : undefined;
  if (!from) {
    indicator.style.opacity = "0";
    return;
  }
  const to = links[index + 1] ?? from;
  const top = from.offsetTop + (to.offsetTop - from.offsetTop) * fraction;
  const height = from.offsetHeight + (to.offsetHeight - from.offsetHeight) * fraction;
  indicator.style.opacity = "1";
  indicator.style.transform = `translateY(${top + BAR_INSET_PX}px)`;
  indicator.style.height = `${Math.max(10, height - 2 * BAR_INSET_PX)}px`;
}

/**
 * Sets up the scrollable desktop TOC (continuous sliding bar + jump scroll lock so clicking a
 * heading never drags the list away and back) and the mobile header TOC bar + dropdown panel.
 * Safe to call again after unlocking an encrypted post.
 */
export function setupToc(): void {
  disposePrevious?.();
  disposePrevious = null;

  const nav = document.querySelector<HTMLElement>("[data-toc]");
  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const mobileWrap = document.querySelector<HTMLElement>("[data-mobile-toc]");
  const mobileToggle = document.querySelector<HTMLButtonElement>("[data-toc-toggle]");
  const mobileCurrent = document.querySelector<HTMLElement>("[data-mobile-toc-current]");
  const mobilePanel = document.querySelector<HTMLElement>("[data-mobile-toc-panel]");
  const mobileBody = document.querySelector<HTMLElement>("[data-mobile-toc-body]");

  if (!nav) {
    if (mobileWrap) mobileWrap.hidden = true;
    return;
  }

  const desktopScroll = nav.querySelector<HTMLElement>("[data-toc-scroll]");
  const indicator = nav.querySelector<HTMLElement>("[data-toc-indicator]");
  const desktopLinks = [...nav.querySelectorAll<HTMLAnchorElement>("a[href^='#']")];
  if (desktopLinks.length === 0) {
    if (mobileWrap) mobileWrap.hidden = true;
    return;
  }

  const cleanups: (() => void)[] = [];
  const ids = desktopLinks.map((link) => decodeURIComponent(link.hash.slice(1)));
  const headings = ids.map((id) => document.getElementById(id));

  // While a TOC click smoothly scrolls the page, keep the desktop TOC list where the reader
  // clicked instead of dragging it across intermediate headings (same pattern as studio Outline).
  let jumping = false;
  let clearJump: (() => void) | null = null;

  function startJump(): void {
    clearJump?.();
    jumping = true;
    const landed = () => {
      jumping = false;
      window.clearTimeout(timer);
      window.removeEventListener("scrollend", landed);
      window.removeEventListener("wheel", landed);
      window.removeEventListener("touchstart", landed);
      clearJump = null;
    };
    const timer = window.setTimeout(landed, JUMP_SCROLL_MAX_MS);
    window.addEventListener("scrollend", landed);
    window.addEventListener("wheel", landed, { passive: true });
    window.addEventListener("touchstart", landed, { passive: true });
    clearJump = landed;
  }
  cleanups.push(() => clearJump?.());

  const onDesktopLinkClick = (event: Event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href^='#']");
    if (!link) return;
    startJump();
  };
  nav.addEventListener("click", onDesktopLinkClick);
  cleanups.push(() => nav.removeEventListener("click", onDesktopLinkClick));

  // Mobile header TOC disclosure bar (already SSR-rendered for plain posts; cloned on unlock).
  let mobileLinks: HTMLAnchorElement[] = [];
  if (mobileWrap && mobileToggle && mobilePanel && mobileBody && header) {
    if (!mobileBody.querySelector("ul")) {
      const sourceList = nav.querySelector("ul");
      if (sourceList) mobileBody.appendChild(sourceList.cloneNode(true));
    }
    mobileLinks = [...mobileBody.querySelectorAll<HTMLAnchorElement>("a[href^='#']")];
    mobileWrap.hidden = false;

    const body = mobileBody;
    const panel = setupHeaderPanel({
      header,
      toggle: mobileToggle,
      panel: mobilePanel,
      name: "toc",
      closeAt: WIDE_LAYOUT,
      onOpen: () => {
        const active = body.querySelector<HTMLElement>("[aria-current='true']");
        if (active) keepInComfortZone(body, active, true);
      },
    });
    cleanups.push(() => panel.dispose());

    const onMobileLinkClick = (event: Event) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href^='#']");
      if (!link) return;
      event.preventDefault();
      const targetId = decodeURIComponent(link.hash.slice(1));
      panel.setOpen(false);
      startJump();
      const target = document.getElementById(targetId);
      if (target) {
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        history.replaceState(null, "", `#${encodeURIComponent(targetId)}`);
      }
    };
    body.addEventListener("click", onMobileLinkClick);
    cleanups.push(() => body.removeEventListener("click", onMobileLinkClick));
  }

  // Below the wide layout the desktop TOC is hidden; skip measuring and moving it there.
  const wide = matchMedia(WIDE_LAYOUT);
  let currentIndex = -2;
  let frame = 0;

  function activeLine(): number {
    if (!header) return 96;
    return header.getBoundingClientRect().bottom + ACTIVE_OFFSET_PX;
  }

  function applyPosition(position: ReadingPosition): void {
    const desktop = wide.matches;
    if (desktop) placeBar(indicator, desktopLinks, position);
    const index = position.index;
    if (index === currentIndex) return;
    currentIndex = index;

    const setGroup = (links: readonly HTMLAnchorElement[]) => {
      for (let i = 0; i < links.length; i++) {
        const link = links[i];
        if (!link) continue;
        if (i === index) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
    };
    setGroup(desktopLinks);
    setGroup(mobileLinks);

    if (mobileCurrent) {
      const activeText = index >= 0 ? desktopLinks[index]?.textContent?.trim() : "";
      mobileCurrent.textContent = activeText || mobileCurrent.dataset.fallback || "";
    }

    if (desktop && !jumping && desktopScroll && index >= 0) {
      const activeDesktop = desktopLinks[index];
      if (activeDesktop) {
        keepInComfortZone(desktopScroll, activeDesktop);
        updateFades(desktopScroll);
      }
    }
  }

  function measure(): void {
    frame = 0;
    const tops = headings.map((el) =>
      el ? el.getBoundingClientRect().top : Number.POSITIVE_INFINITY,
    );
    applyPosition(readingPosition(tops, activeLine()));
  }

  function schedule(): void {
    if (!frame) frame = requestAnimationFrame(measure);
  }

  const onDesktopScroll = () => {
    if (desktopScroll) updateFades(desktopScroll);
  };
  if (desktopScroll) {
    desktopScroll.addEventListener("scroll", onDesktopScroll, { passive: true });
    cleanups.push(() => desktopScroll.removeEventListener("scroll", onDesktopScroll));
    updateFades(desktopScroll);
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  cleanups.push(() => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
  });

  measure();
  disposePrevious = () => {
    for (const cleanup of cleanups) cleanup();
  };
}
