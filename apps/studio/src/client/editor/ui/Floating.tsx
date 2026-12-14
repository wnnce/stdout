import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  type Placement,
  shift,
  type VirtualElement,
} from "@floating-ui/dom";
import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/** Gap between the anchor and the floating element, in pixels. */
const GAP_PX = 8;
const EDGE_PX = 8;

/**
 * Something floating next to an anchor (an element or a rectangle), kept in place while the page
 * scrolls. Rendered into `document.body`; Escape and a press outside call `onDismiss`. Marked
 * `data-editor-overlay` so the editor treats focus inside it as its own.
 */
export function Floating({
  anchor,
  placement = "bottom-start",
  onDismiss,
  className,
  children,
}: {
  anchor: Element | VirtualElement;
  placement?: Placement;
  onDismiss?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(() => onDismiss?.());

  useEffect(() => {
    const floating = ref.current;
    if (!floating) return;
    const place = () => {
      void computePosition(anchor, floating, {
        strategy: "fixed",
        placement,
        middleware: [offset(GAP_PX), flip(), shift({ padding: EDGE_PX })],
      }).then(({ x, y }) => {
        floating.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        floating.style.opacity = "1";
      });
    };
    return autoUpdate(anchor, floating, place);
  }, [anchor, placement]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (ref.current?.contains(target)) return;
      // Menus opened from inside (Radix portals) count as inside.
      if (target instanceof Element && target.closest("[data-radix-popper-content-wrapper]"))
        return;
      if (anchor instanceof Element && anchor.contains(target)) return;
      dismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={ref}
      data-editor-overlay=""
      // Transparent until placed, not hidden: what opens in it can take focus at once.
      style={{ position: "fixed", top: 0, left: 0, opacity: 0 }}
      className={cn("z-50", className)}
    >
      {children}
    </div>,
    document.body,
  );
}

/** A virtual anchor at a rectangle read when needed (the selection moves with the page). */
export function virtualAnchor(rect: () => DOMRect | null): VirtualElement {
  return {
    getBoundingClientRect: () => rect() ?? new DOMRect(-9999, -9999, 0, 0),
  };
}
