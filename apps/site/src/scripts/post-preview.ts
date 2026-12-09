/**
 * Narrow-desktop post summary bubble: when the viewport is too narrow for the right-margin
 * sidenote (`< 76rem`) on pointer devices, shows a compact speech bubble anchored above the
 * hovered or keyboard-focused title—automatically flipping below when there is not enough room
 * beneath the sticky header. Inactive on touch devices and wide desktops.
 */

/** Media query matching desktop pointer viewports narrower than the right-margin sidenote breakpoint. */
const NARROW_POINTER_QUERY = "(hover: hover) and (pointer: fine) and (width < 76rem)";
/** Delay (ms) before first revealing the bubble so fast cursor sweeps across the list do not flash. */
const SHOW_DELAY_MS = 140;
/** Brief grace period (ms) before hiding so moving between adjacent rows keeps transitions smooth. */
const HIDE_DELAY_MS = 90;
/** Vertical gap (px) between the title row and the bubble, leaving space for the pointer arrow. */
const BUBBLE_GAP_PX = 10;
/** Minimum margin (px) between the bubble and the viewport edges or sticky header. */
const VIEWPORT_PAD_PX = 12;
/** Minimum distance (px) from the bubble's left/right edges to the center of the pointer arrow. */
const ARROW_INSET_PX = 16;
/** Preferred horizontal offset (px) of the arrow from the start of the title. */
const ARROW_OFFSET_PX = 24;

export interface BubbleGeometry {
  readonly anchorTop: number;
  readonly anchorBottom: number;
  readonly anchorLeft: number;
  readonly bubbleWidth: number;
  readonly bubbleHeight: number;
  readonly headerBottom: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface BubbleLayout {
  readonly top: number;
  readonly left: number;
  readonly arrowLeft: number;
  readonly placement: "top" | "bottom";
}

/**
 * Places the summary bubble above the title by default, flipping below when the space beneath the
 * sticky header is too tight (and picking the roomier side if both are tight). Clamps horizontally
 * within the viewport and keeps the arrow pointed at the title.
 */
export function placeSummaryBubble(g: BubbleGeometry): BubbleLayout {
  const topLimit = Math.max(VIEWPORT_PAD_PX, g.headerBottom + VIEWPORT_PAD_PX);
  const spaceAbove = g.anchorTop - BUBBLE_GAP_PX - topLimit;
  const spaceBelow = g.viewportHeight - VIEWPORT_PAD_PX - (g.anchorBottom + BUBBLE_GAP_PX);

  const placement: "top" | "bottom" =
    spaceAbove >= g.bubbleHeight
      ? "top"
      : spaceBelow >= g.bubbleHeight || spaceBelow > spaceAbove
        ? "bottom"
        : "top";

  const rawTop =
    placement === "top"
      ? g.anchorTop - BUBBLE_GAP_PX - g.bubbleHeight
      : g.anchorBottom + BUBBLE_GAP_PX;
  const maxTop = Math.max(topLimit, g.viewportHeight - VIEWPORT_PAD_PX - g.bubbleHeight);
  const top = Math.round(Math.min(maxTop, Math.max(topLimit, rawTop)));

  const maxLeft = Math.max(VIEWPORT_PAD_PX, g.viewportWidth - VIEWPORT_PAD_PX - g.bubbleWidth);
  const left = Math.round(Math.min(maxLeft, Math.max(VIEWPORT_PAD_PX, g.anchorLeft)));

  const rawArrow = g.anchorLeft + ARROW_OFFSET_PX - left;
  const maxArrow = Math.max(ARROW_INSET_PX, g.bubbleWidth - ARROW_INSET_PX);
  const arrowLeft = Math.round(Math.min(maxArrow, Math.max(ARROW_INSET_PX, rawArrow)));

  return { top, left, arrowLeft, placement };
}

export function setupPostPreview(): void {
  if (!document.querySelector("[data-post-preview]")) return;

  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const mq = matchMedia(NARROW_POINTER_QUERY);

  const bubble = document.createElement("div");
  bubble.className = "post-summary-bubble";
  bubble.dataset.visible = "false";
  bubble.dataset.placement = "top";
  bubble.setAttribute("aria-hidden", "true");
  const textEl = document.createElement("p");
  textEl.className = "post-summary-bubble-text";
  const arrowEl = document.createElement("span");
  arrowEl.className = "post-summary-bubble-arrow";
  bubble.append(textEl, arrowEl);
  document.body.append(bubble);

  let activeRow: HTMLElement | null = null;
  let visible = false;
  let showTimer = 0;
  let hideTimer = 0;

  function clearTimers(): void {
    if (showTimer) {
      window.clearTimeout(showTimer);
      showTimer = 0;
    }
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
    }
  }

  function hideNow(): void {
    clearTimers();
    activeRow = null;
    if (!visible) return;
    visible = false;
    bubble.dataset.visible = "false";
  }

  function scheduleHide(): void {
    if (showTimer) {
      window.clearTimeout(showTimer);
      showTimer = 0;
    }
    if (!visible) {
      activeRow = null;
      return;
    }
    if (hideTimer) return;
    hideTimer = window.setTimeout(() => {
      hideTimer = 0;
      activeRow = null;
      visible = false;
      bubble.dataset.visible = "false";
    }, HIDE_DELAY_MS);
  }

  function positionBubble(row: HTMLElement, text: string): void {
    textEl.textContent = text;
    // Measure at CSS's left: 0 baseline so a previous right-edge position never squeezes wrapping.
    bubble.style.left = "";
    const anchor = row.querySelector<HTMLElement>("[data-post-title]") ?? row;
    const rect = anchor.getBoundingClientRect();
    const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
    const layout = placeSummaryBubble({
      anchorTop: rect.top,
      anchorBottom: rect.bottom,
      anchorLeft: rect.left,
      bubbleWidth: bubble.offsetWidth,
      bubbleHeight: bubble.offsetHeight,
      headerBottom,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    bubble.dataset.placement = layout.placement;
    bubble.style.top = `${layout.top}px`;
    bubble.style.left = `${layout.left}px`;
    bubble.style.setProperty("--arrow-left", `${layout.arrowLeft}px`);
  }

  function showRow(row: HTMLElement): void {
    const text = row.querySelector<HTMLElement>("[data-post-summary]")?.textContent?.trim();
    if (!text) {
      scheduleHide();
      return;
    }
    clearTimers();
    activeRow = row;
    if (visible) {
      positionBubble(row, text);
      return;
    }
    showTimer = window.setTimeout(() => {
      showTimer = 0;
      if (!mq.matches || activeRow !== row) return;
      positionBubble(row, text);
      visible = true;
      bubble.dataset.visible = "true";
    }, SHOW_DELAY_MS);
  }

  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch" || !mq.matches) return;
    const row = (event.target as Element | null)?.closest<HTMLElement>("[data-post-preview]");
    if (!row) {
      if (activeRow) scheduleHide();
      return;
    }
    if (row === activeRow) {
      if (hideTimer) {
        window.clearTimeout(hideTimer);
        hideTimer = 0;
      }
      return;
    }
    showRow(row);
  });

  document.addEventListener("pointerout", (event) => {
    if (!activeRow || event.pointerType === "touch") return;
    const next = (event.relatedTarget as Element | null)?.closest<HTMLElement>(
      "[data-post-preview]",
    );
    if (next === activeRow) return;
    scheduleHide();
  });

  document.addEventListener("focusin", (event) => {
    if (!mq.matches) return;
    const link = (event.target as Element | null)?.closest<HTMLElement>(
      "[data-post-preview] [data-post-title]",
    );
    if (!link?.matches(":focus-visible")) return;
    const row = link.closest<HTMLElement>("[data-post-preview]");
    if (row) showRow(row);
  });

  document.addEventListener("focusout", (event) => {
    if (!activeRow) return;
    const next = (event.relatedTarget as Element | null)?.closest<HTMLElement>(
      "[data-post-preview]",
    );
    if (next !== activeRow) scheduleHide();
  });

  mq.addEventListener("change", (event) => {
    if (!event.matches) hideNow();
  });
  window.addEventListener("scroll", hideNow, { passive: true });
  document.addEventListener("pointerleave", hideNow);
  window.addEventListener("blur", hideNow);
}
