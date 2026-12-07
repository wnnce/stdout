const MIN_SCALE = 1;
const MAX_SCALE = 4;
const CLICK_ZOOM_SCALE = 2;
const DRAG_THRESHOLD_PX = 4;
const FLIP_MS = 260;
const FADE_MS = 220;
const ZOOM_MS = 200;
const SETTLE_DELAY_MS = 120;
const FLIP_EASE = "cubic-bezier(0.2, 0.9, 0.2, 1)";
const PINCH_SENSITIVITY = 0.01;
const DIAGRAM_PADDING_REM = 1.5;

interface Transform {
  scale: number;
  tx: number;
  ty: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startTx: number;
  startTy: number;
  moved: boolean;
}

interface DiagramScale {
  readonly box: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly baseWidth: number;
  readonly baseHeight: number;
  committedScale: number;
}

let state: Transform = { scale: 1, tx: 0, ty: 0 };
let baseSize = { width: 0, height: 0 };
let diagram: DiagramScale | null = null;
let drag: DragState | null = null;
let sourceImg: HTMLImageElement | null = null;
let closing = false;
let suppressClick = false;
let rafId: number | null = null;
let closeTimer: number | null = null;
let settleTimer: number | null = null;

function dialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("[data-zoom-dialog]");
}

function stage(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-zoom-stage]");
}

function target(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-zoom-target]");
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function committedScale(): number {
  return diagram?.committedScale ?? 1;
}

function liveScale(): number {
  return state.scale / committedScale();
}

function clampPan(next: Transform): Transform {
  if (next.scale <= MIN_SCALE + 0.01) return { scale: MIN_SCALE, tx: 0, ty: 0 };
  const maxX = Math.max(0, (baseSize.width * next.scale - window.innerWidth) / 2 + 48);
  const maxY = Math.max(0, (baseSize.height * next.scale - window.innerHeight) / 2 + 48);
  return {
    scale: next.scale,
    tx: clamp(next.tx, -maxX, maxX),
    ty: clamp(next.ty, -maxY, maxY),
  };
}

function clearSettleTimer(): void {
  if (settleTimer !== null) {
    window.clearTimeout(settleTimer);
    settleTimer = null;
  }
}

/**
 * Re-rasterizes vector Mermaid SVGs at their real zoomed dimensions once a zoom gesture or
 * transition settles, so text and paths stay razor-sharp in both Chrome and Safari.
 */
function commitZoom(): void {
  clearSettleTimer();
  const el = target();
  if (!el || closing) return;
  delete el.dataset.animating;

  if (diagram && Math.abs(state.scale - diagram.committedScale) > 0.005) {
    const next = state.scale;
    const zoomed = next > MIN_SCALE + 0.005;
    diagram.committedScale = next;
    diagram.box.style.maxWidth = zoomed ? "none" : "";
    diagram.box.style.maxHeight = zoomed ? "none" : "";
    diagram.box.style.padding = zoomed ? `${DIAGRAM_PADDING_REM * next}rem` : "";
    diagram.svg.style.maxWidth = zoomed ? "none" : "";
    diagram.svg.style.maxHeight = zoomed ? "none" : "";
    diagram.svg.style.width = zoomed ? `${diagram.baseWidth * next}px` : "";
    diagram.svg.style.height = zoomed ? `${diagram.baseHeight * next}px` : "";
    el.style.transition = "none";
    el.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(1)`;
  }
}

function scheduleCommit(delayMs: number): void {
  clearSettleTimer();
  settleTimer = window.setTimeout(() => {
    settleTimer = null;
    commitZoom();
  }, delayMs);
}

function applyTransform(animated: boolean): void {
  const el = target();
  if (!el) return;
  const smooth = animated && !reducedMotion();
  el.dataset.animating = "true";
  el.style.transition = smooth ? `transform ${ZOOM_MS}ms ${FLIP_EASE}` : "none";
  el.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${liveScale()})`;
  el.dataset.zoomed = state.scale > MIN_SCALE + 0.01 ? "true" : "false";
  scheduleCommit(smooth ? ZOOM_MS + 20 : SETTLE_DELAY_MS);
}

function scheduleTransform(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    applyTransform(false);
  });
}

function zoomAt(nextScale: number, clientX: number, clientY: number, animated: boolean): void {
  const clamped = clamp(nextScale, MIN_SCALE, MAX_SCALE);
  if (clamped <= MIN_SCALE + 0.01) {
    state = { scale: MIN_SCALE, tx: 0, ty: 0 };
    applyTransform(animated);
    return;
  }
  const ox = clientX - window.innerWidth / 2;
  const oy = clientY - window.innerHeight / 2;
  const ratio = clamped / state.scale;
  state = clampPan({
    scale: clamped,
    tx: ox - (ox - state.tx) * ratio,
    ty: oy - (oy - state.ty) * ratio,
  });
  if (animated) applyTransform(true);
  else scheduleTransform();
}

function sourceRectInViewport(img: HTMLImageElement | null): DOMRect | null {
  if (!img || !img.isConnected) return null;
  const rect = img.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (rect.bottom < 0 || rect.top > window.innerHeight) return null;
  if (rect.right < 0 || rect.left > window.innerWidth) return null;
  return rect;
}

function flipTransform(from: DOMRect, contentWidth: number, contentHeight: number): string {
  const dx = from.left + from.width / 2 - window.innerWidth / 2;
  const dy = from.top + from.height / 2 - window.innerHeight / 2;
  const scale = Math.min(from.width / contentWidth, from.height / contentHeight);
  return `translate(${dx}px, ${dy}px) scale(${scale})`;
}

function visibleSvg(container: HTMLElement): SVGSVGElement | null {
  for (const svg of container.querySelectorAll<SVGSVGElement>("svg")) {
    const rect = svg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return svg;
  }
  return null;
}

function finalizeClose(): void {
  clearSettleTimer();
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (sourceImg) {
    sourceImg.style.visibility = "";
    sourceImg = null;
  }
  const el = target();
  if (el) {
    el.style.transition = "";
    el.style.transform = "";
    el.style.opacity = "";
    delete el.dataset.zoomed;
    delete el.dataset.dragging;
    delete el.dataset.animating;
    el.replaceChildren();
  }
  const view = dialog();
  if (view) {
    delete view.dataset.state;
    if (view.open) view.close();
  }
  state = { scale: 1, tx: 0, ty: 0 };
  baseSize = { width: 0, height: 0 };
  diagram = null;
  drag = null;
  closing = false;
  suppressClick = false;
}

function closeZoom(): void {
  const view = dialog();
  const el = target();
  if (!view || !view.open || closing) return;
  clearSettleTimer();
  closing = true;
  delete view.dataset.state;

  if (!el || reducedMotion()) {
    finalizeClose();
    return;
  }

  el.dataset.animating = "true";
  const from = sourceRectInViewport(sourceImg);
  const { width, height } = baseSize;
  const duration = from && width > 0 && height > 0 ? FLIP_MS : FADE_MS;

  if (from && width > 0 && height > 0) {
    el.style.transition = `transform ${FLIP_MS}ms ${FLIP_EASE}`;
    el.style.transform = flipTransform(from, width, height);
  } else {
    el.style.transition = `transform ${FADE_MS}ms ${FLIP_EASE}, opacity ${FADE_MS}ms ease`;
    el.style.opacity = "0";
    el.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${liveScale() * 0.94})`;
  }

  const done = () => finalizeClose();
  el.addEventListener("transitionend", done, { once: true });
  closeTimer = window.setTimeout(done, duration + 40);
}

function openZoom(box: HTMLElement, img?: HTMLImageElement): void {
  const view = dialog();
  const el = target();
  if (!view || !el) return;
  if (closing || view.open) finalizeClose();

  state = { scale: 1, tx: 0, ty: 0 };
  drag = null;
  diagram = null;
  sourceImg = img ?? null;

  let diagramBox: HTMLElement | null = null;
  if (img) {
    const preview = document.createElement("img");
    preview.src = img.currentSrc || img.src;
    preview.alt = img.alt;
    preview.draggable = false;
    el.replaceChildren(preview);
  } else {
    diagramBox = document.createElement("div");
    diagramBox.className = "content zoom-diagram";
    const copy = box.cloneNode(true) as HTMLElement;
    copy.querySelector(".zoom-open")?.remove();
    diagramBox.append(copy);
    el.replaceChildren(diagramBox);
  }

  el.style.transition = "none";
  el.style.opacity = "1";
  el.style.transform = "translate(0px, 0px) scale(1)";
  el.dataset.zoomed = "false";
  view.showModal();

  baseSize = { width: el.offsetWidth, height: el.offsetHeight };
  if (diagramBox) {
    const svg = visibleSvg(diagramBox);
    if (svg) {
      const rect = svg.getBoundingClientRect();
      diagram = {
        box: diagramBox,
        svg,
        baseWidth: rect.width,
        baseHeight: rect.height,
        committedScale: 1,
      };
    }
  }

  if (reducedMotion()) {
    view.dataset.state = "open";
    return;
  }

  const from = sourceRectInViewport(sourceImg);
  const { width, height } = baseSize;

  el.dataset.animating = "true";
  if (from && width > 0 && height > 0 && sourceImg) {
    sourceImg.style.visibility = "hidden";
    el.style.transform = flipTransform(from, width, height);
    // Commit the starting FLIP frame before animating to the centered resting position.
    void el.offsetWidth;
    view.dataset.state = "open";
    el.style.transition = `transform ${FLIP_MS}ms ${FLIP_EASE}`;
    el.style.transform = "translate(0px, 0px) scale(1)";
    scheduleCommit(FLIP_MS + 20);
  } else {
    el.style.opacity = "0";
    el.style.transform = "scale(0.94)";
    void el.offsetWidth;
    view.dataset.state = "open";
    el.style.transition = `transform ${FADE_MS}ms ${FLIP_EASE}, opacity ${FADE_MS}ms ease`;
    el.style.opacity = "1";
    el.style.transform = "translate(0px, 0px) scale(1)";
    scheduleCommit(FADE_MS + 20);
  }
}

/** Lightbox viewer: FLIP open/close, translucent backdrop, click and trackpad pinch to zoom. */
export function setupZoom(): void {
  const view = dialog();
  const stageEl = stage();
  const el = target();
  if (!view || !stageEl || !el) return;

  view.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeZoom();
  });

  // Safari fires proprietary gesture events on trackpad pinch; block page zoom underneath.
  stageEl.addEventListener("gesturestart", (event) => event.preventDefault());
  stageEl.addEventListener("gesturechange", (event) => event.preventDefault());

  stageEl.addEventListener(
    "wheel",
    (event) => {
      if (closing) return;
      event.preventDefault();
      if (event.ctrlKey) {
        // Trackpad pinch-to-zoom (macOS and precision touchpads).
        const factor = Math.exp(-event.deltaY * PINCH_SENSITIVITY);
        zoomAt(state.scale * factor, event.clientX, event.clientY, false);
      } else if (state.scale > MIN_SCALE + 0.01) {
        // Two-finger trackpad pan while zoomed in; plain scroll at 1x does not zoom.
        state = clampPan({
          scale: state.scale,
          tx: state.tx - event.deltaX,
          ty: state.ty - event.deltaY,
        });
        scheduleTransform();
      }
    },
    { passive: false },
  );

  el.addEventListener("pointerdown", (event) => {
    if (closing || event.button !== 0 || state.scale <= MIN_SCALE + 0.01) return;
    event.preventDefault();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTx: state.tx,
      startTy: state.ty,
      moved: false,
    };
    el.dataset.dragging = "true";
    el.setPointerCapture(event.pointerId);
  });

  el.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) drag.moved = true;
    if (!drag.moved) return;
    state = clampPan({
      scale: state.scale,
      tx: drag.startTx + dx,
      ty: drag.startTy + dy,
    });
    scheduleTransform();
  });

  const endDrag = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) suppressClick = true;
    drag = null;
    delete el.dataset.dragging;
    if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
  };
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);

  stageEl.addEventListener("click", (event) => {
    if (closing) return;
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const content = el.firstElementChild;
    if (content && content.contains(event.target as Node)) {
      const next = state.scale > MIN_SCALE + 0.05 ? MIN_SCALE : CLICK_ZOOM_SCALE;
      zoomAt(next, event.clientX, event.clientY, true);
    } else {
      closeZoom();
    }
  });
}

/** Enhances images (direct click to preview) and diagrams (full-screen button) under `root`. */
export function enhanceZoom(root: ParentNode): void {
  const label = document.querySelector<HTMLTemplateElement>("[data-zoom-label]")?.innerHTML ?? "";
  for (const box of root.querySelectorAll<HTMLElement>(".content [data-zoom]")) {
    if (box.dataset.ready !== undefined) continue;
    box.dataset.ready = "";
    if (box.closest("figure.image")) {
      const img = box.querySelector("img");
      img?.addEventListener("click", () => openZoom(box, img));
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon-button zoom-open";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path></svg>';
    button.addEventListener("click", () => openZoom(box));
    box.append(button);
  }
}
