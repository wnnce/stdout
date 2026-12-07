import { IMAGE_SIZE_MAX, IMAGE_SIZE_MIN, parseImageSize } from "@blog/document/constants";
import ImageBase from "@tiptap/extension-image";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

const SNAP_FULL_PERCENT = 98;

type ResizeSide = "left" | "right";

interface DragState {
  pointerId: number;
  side: ResizeSide;
  startX: number;
  startWidth: number;
  containerWidth: number;
  currentPercent: number;
  pendingPercent: number | null;
  rafId: number | null;
}

function clampPercent(value: number): number {
  return Math.max(IMAGE_SIZE_MIN, Math.min(IMAGE_SIZE_MAX, value));
}

function parseSizeFromElement(element: HTMLElement): number | null {
  const raw = element.closest("figure")?.style.getPropertyValue("--img-width").trim();
  if (raw?.endsWith("%")) return parseImageSize(raw.slice(0, -1));
  return parseImageSize(element.getAttribute("data-size"));
}

function ImageView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const { src, alt, width, height, caption, size } = node.attrs as {
    src: string;
    alt: string | null;
    width: number | null;
    height: number | null;
    caption: string | null;
    size: number | null;
  };
  const validSize = parseImageSize(size);
  const [captionDraft, setCaptionDraft] = useState(caption ?? "");
  const frameRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const captionFocusedRef = useRef(false);
  const captionComposingRef = useRef(false);

  useEffect(() => {
    if (!captionFocusedRef.current) setCaptionDraft(caption ?? "");
  }, [caption]);

  useEffect(() => {
    return () => {
      const active = dragRef.current;
      if (active?.rafId !== null && active?.rafId !== undefined) {
        cancelAnimationFrame(active.rafId);
      }
      dragRef.current = null;
    };
  }, []);

  function startResize(side: ResizeSide, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!editor.isEditable || event.button !== 0) return;
    const frame = frameRef.current;
    const figure = frame?.closest("figure");
    if (!frame || !figure) return;

    const containerWidth = figure.getBoundingClientRect().width;
    const startWidth = frame.getBoundingClientRect().width;
    if (containerWidth <= 0 || startWidth <= 0) return;

    event.preventDefault();
    event.stopPropagation();

    const initialPercent = clampPercent(Math.round((startWidth / containerWidth) * 100));
    dragRef.current = {
      pointerId: event.pointerId,
      side,
      startX: event.clientX,
      startWidth,
      containerWidth,
      currentPercent: initialPercent,
      pendingPercent: null,
      rafId: null,
    };

    frame.dataset.resizing = "true";
    frame.style.width = `${initialPercent}%`;
    if (badgeRef.current) badgeRef.current.textContent = `${initialPercent}%`;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveResize(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const delta = (event.clientX - drag.startX) * (drag.side === "right" ? 1 : -1);
    const rawPercent = Math.round(((drag.startWidth + delta * 2) / drag.containerWidth) * 100);
    const nextPercent = clampPercent(rawPercent);
    const shown = drag.pendingPercent ?? drag.currentPercent;
    if (nextPercent === shown) return;

    drag.pendingPercent = nextPercent;
    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(() => {
        const active = dragRef.current;
        if (!active || active.pendingPercent === null) return;
        const pct = active.pendingPercent;
        active.currentPercent = pct;
        active.pendingPercent = null;
        active.rafId = null;
        if (frameRef.current) frameRef.current.style.width = `${pct}%`;
        if (badgeRef.current) badgeRef.current.textContent = `${pct}%`;
      });
    }
  }

  function finishResize(event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (drag.rafId !== null) cancelAnimationFrame(drag.rafId);
    const finalPercent = drag.pendingPercent ?? drag.currentPercent;
    dragRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const frame = frameRef.current;
    if (frame) delete frame.dataset.resizing;

    if (cancelled) {
      if (frame) frame.style.width = validSize !== null ? `${validSize}%` : "";
      return;
    }

    const committed = finalPercent >= SNAP_FULL_PERCENT ? null : finalPercent;
    if (frame) frame.style.width = committed !== null ? `${committed}%` : "";
    if (committed !== validSize) updateAttributes({ size: committed });
  }

  function resetSize() {
    if (!editor.isEditable || validSize === null) return;
    if (frameRef.current) frameRef.current.style.width = "";
    updateAttributes({ size: null });
  }

  const handleProps = (side: ResizeSide) => ({
    type: "button" as const,
    tabIndex: -1,
    draggable: false,
    "data-side": side,
    className: "image-resize-handle",
    "aria-label": "拖拽调整图片宽度，双击恢复默认",
    title: "拖拽调整宽度，双击恢复 100%",
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => startResize(side, event),
    onPointerMove: moveResize,
    onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => finishResize(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => finishResize(event, true),
    onDoubleClick: resetSize,
  });

  return (
    <NodeViewWrapper as="figure" className="image" data-selected={selected ? "" : undefined}>
      <div
        ref={frameRef}
        className="image-frame"
        data-selected={selected ? "" : undefined}
        data-sized={validSize !== null ? "" : undefined}
        style={validSize !== null ? { width: `${validSize}%` } : undefined}
      >
        <img
          src={src}
          alt={alt ?? caption ?? ""}
          width={width ?? undefined}
          height={height ?? undefined}
          draggable={false}
        />
        {editor.isEditable && (
          <>
            <button {...handleProps("left")} />
            <button {...handleProps("right")} />
            <span ref={badgeRef} aria-hidden="true" className="image-size-badge" />
          </>
        )}
      </div>
      <input
        type="text"
        value={captionDraft}
        readOnly={!editor.isEditable}
        draggable={false}
        onFocus={() => {
          captionFocusedRef.current = true;
        }}
        onBlur={(event) => {
          captionFocusedRef.current = false;
          captionComposingRef.current = false;
          const next = event.currentTarget.value;
          if (next !== (caption ?? "")) updateAttributes({ caption: next });
        }}
        onChange={(event) => {
          const next = event.target.value;
          setCaptionDraft(next);
          if (!captionComposingRef.current) updateAttributes({ caption: next });
        }}
        onCompositionStart={() => {
          captionComposingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          captionComposingRef.current = false;
          updateAttributes({ caption: event.currentTarget.value });
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onDragStart={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        placeholder="添加图片说明"
        className="image-caption"
      />
    </NodeViewWrapper>
  );
}

/** Block image with width/height (to avoid layout shift), optional display width, and caption. */
export const Image = ImageBase.extend({
  // BlockHandle handles block dragging; native draggable on the outer wrapper breaks caption input focus/selection.
  draggable: false,

  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null },
      height: { default: null },
      size: {
        default: null,
        parseHTML: parseSizeFromElement,
        renderHTML: () => ({}),
      },
      caption: {
        default: null,
        parseHTML: (element) =>
          element.closest("figure")?.querySelector("figcaption")?.textContent ?? null,
        renderHTML: () => ({}),
      },
    };
  },
  addNodeView() {
    const render = ReactNodeViewRenderer(ImageView);
    return (props) => {
      const view = render(props);
      // Leaf ReactNodeView ignores DOM mutations except "selection" by default in Tiptap, which
      // causes ProseMirror to steal focus back when clicking the caption <input>.
      view.ignoreMutation = () => true;
      return view;
    };
  },
}).configure({ inline: false, allowBase64: false, resize: false });
