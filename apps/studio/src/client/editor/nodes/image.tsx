import {
  IMAGE_RATIO_MAX,
  IMAGE_RATIO_MIN,
  IMAGE_SIZE_MAX,
  IMAGE_SIZE_MIN,
  parseImageRatio,
  parseImageSize,
} from "@blog/document/constants";
import { parseThumbHash } from "@blog/document/thumbhash";
import ImageBase from "@tiptap/extension-image";
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

const SNAP_FULL_PERCENT = 98;
const SNAP_NATURAL_RATIO_TOLERANCE = 0.02;

type ResizeHandle = "left" | "right" | "top" | "bottom" | "nw" | "ne" | "sw" | "se";

const HANDLES: readonly { id: ResizeHandle; label: string }[] = [
  { id: "left", label: "拖拽调整宽度，双击恢复默认" },
  { id: "right", label: "拖拽调整宽度，双击恢复默认" },
  { id: "top", label: "拖拽调整高度，双击恢复默认" },
  { id: "bottom", label: "拖拽调整高度，双击恢复默认" },
  { id: "nw", label: "等比缩放，双击恢复默认" },
  { id: "ne", label: "等比缩放，双击恢复默认" },
  { id: "sw", label: "等比缩放，双击恢复默认" },
  { id: "se", label: "等比缩放，双击恢复默认" },
];

const COMMON_RATIOS: readonly { value: number; label: string }[] = [
  { value: 16 / 9, label: "16:9" },
  { value: 3 / 2, label: "3:2" },
  { value: 4 / 3, label: "4:3" },
  { value: 1, label: "1:1" },
  { value: 3 / 4, label: "3:4" },
  { value: 9 / 16, label: "9:16" },
];

interface DragState {
  pointerId: number;
  handle: ResizeHandle;
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
  containerWidth: number;
  initialPercent: number;
  naturalRatio: number;
  startRatio: number;
  baseRatio: number | null;
  currentPercent: number;
  currentRatio: number | null;
  pendingPercent: number | null;
  pendingRatio: number | null | undefined;
  rafId: number | null;
}

function clampPercent(value: number): number {
  return Math.max(IMAGE_SIZE_MIN, Math.min(IMAGE_SIZE_MAX, value));
}

function clampRatio(value: number): number {
  const clamped = Math.max(IMAGE_RATIO_MIN, Math.min(IMAGE_RATIO_MAX, value));
  return Math.round(clamped * 1000) / 1000;
}

function formatRatio(ratio: number): string {
  for (const preset of COMMON_RATIOS) {
    if (Math.abs(ratio / preset.value - 1) < 0.015) return preset.label;
  }
  return `${ratio.toFixed(2)}:1`;
}

function formatBadge(percent: number, ratio: number | null): string {
  return ratio !== null ? `${percent}% · ${formatRatio(ratio)}` : `${percent}%`;
}

function parseSizeFromElement(element: HTMLElement): number | null {
  const raw = element.closest("figure")?.style.getPropertyValue("--img-width").trim();
  if (raw?.endsWith("%")) return parseImageSize(raw.slice(0, -1));
  return parseImageSize(element.getAttribute("data-size"));
}

function parseRatioFromElement(element: HTMLElement): number | null {
  const raw = element.closest("figure")?.style.getPropertyValue("--img-ratio").trim();
  if (raw) return parseImageRatio(raw);
  return parseImageRatio(element.getAttribute("data-ratio"));
}

function applyFrameStyle(frame: HTMLDivElement, size: number | null, ratio: number | null): void {
  frame.style.width = size !== null ? `${size}%` : ratio !== null ? "100%" : "";
  if (ratio !== null) {
    frame.dataset.cropped = "";
    frame.style.aspectRatio = String(ratio);
  } else {
    delete frame.dataset.cropped;
    frame.style.aspectRatio = "";
  }
}

function ImageView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const { src, alt, width, height, caption, size, ratio } = node.attrs as {
    src: string;
    alt: string | null;
    width: number | null;
    height: number | null;
    caption: string | null;
    size: number | null;
    ratio: number | null;
  };
  const validSize = parseImageSize(size);
  const validRatio = parseImageRatio(ratio);
  const [captionDraft, setCaptionDraft] = useState(caption ?? "");
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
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

  function startResize(handle: ResizeHandle, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!editor.isEditable || event.button !== 0) return;
    const frame = frameRef.current;
    const figure = frame?.closest("figure");
    if (!frame || !figure) return;

    const containerWidth = figure.getBoundingClientRect().width;
    const frameRect = frame.getBoundingClientRect();
    if (containerWidth <= 0 || frameRect.width <= 0 || frameRect.height <= 0) return;

    event.preventDefault();
    event.stopPropagation();

    const img = imgRef.current;
    const naturalRatio =
      img && img.naturalWidth > 0 && img.naturalHeight > 0
        ? img.naturalWidth / img.naturalHeight
        : width && height && width > 0 && height > 0
          ? width / height
          : frameRect.width / frameRect.height;

    const initialPercent = clampPercent(Math.round((frameRect.width / containerWidth) * 100));
    dragRef.current = {
      pointerId: event.pointerId,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: frameRect.width,
      startHeight: frameRect.height,
      containerWidth,
      initialPercent,
      naturalRatio,
      startRatio: validRatio ?? naturalRatio,
      baseRatio: validRatio,
      currentPercent: initialPercent,
      currentRatio: validRatio,
      pendingPercent: null,
      pendingRatio: undefined,
      rafId: null,
    };

    frame.dataset.resizing = "true";
    frame.dataset.activeHandle = handle;
    applyFrameStyle(frame, initialPercent, validRatio);
    if (badgeRef.current) badgeRef.current.textContent = formatBadge(initialPercent, validRatio);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveResize(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    let nextPercent = drag.initialPercent;
    let nextRatio: number | null = drag.baseRatio;

    if (drag.handle === "left" || drag.handle === "right") {
      const sx = drag.handle === "right" ? 1 : -1;
      const targetWidth = drag.startWidth + dx * sx * 2;
      nextPercent = clampPercent(Math.round((targetWidth / drag.containerWidth) * 100));
      const actualWidth = (drag.containerWidth * nextPercent) / 100;
      nextRatio = clampRatio(actualWidth / drag.startHeight);
    } else if (drag.handle === "top" || drag.handle === "bottom") {
      const sy = drag.handle === "bottom" ? 1 : -1;
      const minHeight = drag.startWidth / IMAGE_RATIO_MAX;
      const maxHeight = drag.startWidth / IMAGE_RATIO_MIN;
      const targetHeight = Math.max(minHeight, Math.min(maxHeight, drag.startHeight + dy * sy));
      nextPercent = drag.initialPercent;
      nextRatio = clampRatio(drag.startWidth / targetHeight);
    } else {
      const sx = drag.handle.includes("e") ? 1 : -1;
      const sy = drag.handle.includes("s") ? 1 : -1;
      const widthFromX = drag.startWidth + dx * sx * 2;
      const widthFromY = (drag.startHeight + dy * sy) * drag.startRatio;
      const targetWidth =
        Math.abs(dx * 2) >= Math.abs(dy * drag.startRatio) ? widthFromX : widthFromY;
      nextPercent = clampPercent(Math.round((targetWidth / drag.containerWidth) * 100));
      nextRatio = drag.baseRatio;
    }

    const shownPercent = drag.pendingPercent ?? drag.currentPercent;
    const shownRatio = drag.pendingRatio !== undefined ? drag.pendingRatio : drag.currentRatio;
    if (nextPercent === shownPercent && nextRatio === shownRatio) return;

    drag.pendingPercent = nextPercent;
    drag.pendingRatio = nextRatio;
    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(() => {
        const active = dragRef.current;
        if (!active || active.pendingPercent === null || active.pendingRatio === undefined) return;
        const pct = active.pendingPercent;
        const nextR = active.pendingRatio;
        active.currentPercent = pct;
        active.currentRatio = nextR;
        active.pendingPercent = null;
        active.pendingRatio = undefined;
        active.rafId = null;
        if (frameRef.current) applyFrameStyle(frameRef.current, pct, nextR);
        if (badgeRef.current) badgeRef.current.textContent = formatBadge(pct, nextR);
      });
    }
  }

  function finishResize(event: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (drag.rafId !== null) cancelAnimationFrame(drag.rafId);
    const finalPercent = drag.pendingPercent ?? drag.currentPercent;
    const finalRatio = drag.pendingRatio !== undefined ? drag.pendingRatio : drag.currentRatio;
    dragRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const frame = frameRef.current;
    if (frame) {
      delete frame.dataset.resizing;
      delete frame.dataset.activeHandle;
    }

    if (cancelled) {
      if (frame) applyFrameStyle(frame, validSize, validRatio);
      return;
    }

    const committedSize = finalPercent >= SNAP_FULL_PERCENT ? null : finalPercent;
    const committedRatio =
      finalRatio !== null &&
      Math.abs(finalRatio / drag.naturalRatio - 1) < SNAP_NATURAL_RATIO_TOLERANCE
        ? null
        : finalRatio;

    if (frame) applyFrameStyle(frame, committedSize, committedRatio);
    if (committedSize !== validSize || committedRatio !== validRatio) {
      updateAttributes({ size: committedSize, ratio: committedRatio });
    }
  }

  function resetSize() {
    if (!editor.isEditable || (validSize === null && validRatio === null)) return;
    if (frameRef.current) applyFrameStyle(frameRef.current, null, null);
    updateAttributes({ size: null, ratio: null });
  }

  const frameStyle =
    validSize !== null || validRatio !== null
      ? {
          width: validSize !== null ? `${validSize}%` : "100%",
          ...(validRatio !== null ? { aspectRatio: String(validRatio) } : {}),
        }
      : undefined;

  return (
    <NodeViewWrapper as="figure" className="image" data-selected={selected ? "" : undefined}>
      <div
        ref={frameRef}
        className="image-frame"
        data-selected={selected ? "" : undefined}
        data-sized={validSize !== null || validRatio !== null ? "" : undefined}
        data-cropped={validRatio !== null ? "" : undefined}
        style={frameStyle}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt ?? caption ?? ""}
          width={width ?? undefined}
          height={height ?? undefined}
          draggable={false}
        />
        {editor.isEditable && (
          <>
            {HANDLES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                tabIndex={-1}
                draggable={false}
                data-handle={id}
                className="image-resize-handle"
                aria-label={label}
                title={label}
                onPointerDown={(event) => startResize(id, event)}
                onPointerMove={moveResize}
                onPointerUp={(event) => finishResize(event, false)}
                onPointerCancel={(event) => finishResize(event, true)}
                onDoubleClick={resetSize}
              />
            ))}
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

/** Block image with width/height, optional display size & crop ratio, ThumbHash, and caption. */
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
      ratio: {
        default: null,
        parseHTML: parseRatioFromElement,
        renderHTML: () => ({}),
      },
      blur: {
        default: null,
        parseHTML: (element) => parseThumbHash(element.getAttribute("data-blur")),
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
