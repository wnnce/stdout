/**
 * Small animations for what opens and closes in the editor, with the Web Animations API (nothing
 * to clean up in styles). None when the reader asks for reduced motion.
 */

const DURATION_MS = 150;
const EASING = "cubic-bezier(0.2, 0, 0, 1)";
/** How far a popup drops in as it appears, in pixels. */
const POP_OFFSET_PX = 4;

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const popFrames: Keyframe[] = [
  { opacity: 0, transform: `translateY(-${POP_OFFSET_PX}px) scale(0.98)` },
  { opacity: 1, transform: "none" },
];

/** Fades a popup in, dropping slightly into place. */
export function popIn(element: HTMLElement): void {
  if (reducedMotion()) return;
  element.animate(popFrames, { duration: DURATION_MS, easing: EASING });
}

/**
 * Fades a popup out without waiting for it: a still copy takes its place and fades, so the popup
 * itself can go at once (and the editor take the keyboard back).
 */
export function popOut(element: HTMLElement): void {
  if (reducedMotion() || !element.isConnected) return;
  const rect = element.getBoundingClientRect();
  const copy = element.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return;
  Object.assign(copy.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    margin: "0",
    zIndex: "50",
    pointerEvents: "none",
  });
  copy.setAttribute("aria-hidden", "true");
  document.body.append(copy);
  const animation = copy.animate([...popFrames].reverse(), {
    duration: DURATION_MS,
    easing: EASING,
    fill: "forwards",
  });
  animation.finished.then(
    () => copy.remove(),
    () => copy.remove(),
  );
}

/** Grows a panel just added to the page from no height to its own. */
export function expand(element: HTMLElement): void {
  if (reducedMotion()) return;
  const height = element.offsetHeight;
  element.animate(
    [
      { height: "0px", opacity: 0 },
      { height: `${height}px`, opacity: 1 },
    ],
    { duration: DURATION_MS, easing: EASING },
  );
}

/** Shrinks a panel to no height, then removes it. */
export function collapseAndRemove(element: HTMLElement): void {
  if (reducedMotion()) {
    element.remove();
    return;
  }
  const height = element.offsetHeight;
  const animation = element.animate(
    [
      { height: `${height}px`, opacity: 1 },
      { height: "0px", opacity: 0 },
    ],
    { duration: DURATION_MS, easing: EASING, fill: "forwards" },
  );
  animation.finished.then(
    () => element.remove(),
    () => element.remove(),
  );
}
