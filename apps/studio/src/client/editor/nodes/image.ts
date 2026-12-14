/**
 * A block image: drag one of eight handles to resize it (edges change the width or the height,
 * which crops to a ratio; corners scale), double-click a handle to reset, and click the caption
 * to edit it. The caption becomes an input only while edited: a native form control left in the
 * page makes Chrome lay out every chunk skipped by `content-visibility` when the DOM changes.
 */
import {
  IMAGE_RATIO_MAX,
  IMAGE_RATIO_MIN,
  IMAGE_SIZE_MAX,
  IMAGE_SIZE_MIN,
  parseImageRatio,
  parseImageSize,
} from "@blog/document/constants";
import type { Node as PmNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";

const SNAP_FULL_PERCENT = 98;
const SNAP_NATURAL_RATIO_TOLERANCE = 0.02;

type Handle = "left" | "right" | "top" | "bottom" | "nw" | "ne" | "sw" | "se";
const HANDLES: readonly Handle[] = ["left", "right", "top", "bottom", "nw", "ne", "sw", "se"];

const COMMON_RATIOS: readonly { value: number; label: string }[] = [
  { value: 16 / 9, label: "16:9" },
  { value: 3 / 2, label: "3:2" },
  { value: 4 / 3, label: "4:3" },
  { value: 1, label: "1:1" },
  { value: 3 / 4, label: "3:4" },
  { value: 9 / 16, label: "9:16" },
];

function clampPercent(value: number): number {
  return Math.max(IMAGE_SIZE_MIN, Math.min(IMAGE_SIZE_MAX, value));
}

function clampRatio(value: number): number {
  return Math.round(Math.max(IMAGE_RATIO_MIN, Math.min(IMAGE_RATIO_MAX, value)) * 1000) / 1000;
}

function formatBadge(percent: number, ratio: number | null): string {
  if (ratio === null) return `${percent}%`;
  const preset = COMMON_RATIOS.find((item) => Math.abs(ratio / item.value - 1) < 0.015);
  return `${percent}% · ${preset?.label ?? `${ratio.toFixed(2)}:1`}`;
}

interface Drag {
  pointerId: number;
  handle: Handle;
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
  containerWidth: number;
  initialPercent: number;
  naturalRatio: number;
  startRatio: number;
  baseRatio: number | null;
  percent: number;
  ratio: number | null;
  frame: number | null;
}

export class ImageView implements NodeView {
  readonly dom: HTMLElement;
  private readonly frame: HTMLDivElement;
  private readonly img: HTMLImageElement;
  private readonly badge: HTMLSpanElement;
  private readonly caption: HTMLElement;
  private drag: Drag | null = null;
  private editingCaption = false;

  constructor(
    private node: PmNode,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.img = document.createElement("img");
    this.img.draggable = false;
    this.badge = document.createElement("span");
    this.badge.className = "image-size-badge";
    this.badge.setAttribute("aria-hidden", "true");
    this.frame = document.createElement("div");
    this.frame.className = "image-frame";
    this.frame.append(this.img);
    if (view.editable) {
      for (const handle of HANDLES) this.frame.append(this.createHandle(handle));
      this.frame.append(this.badge);
    }
    this.caption = document.createElement("div");
    this.caption.className = "image-caption";
    this.caption.dataset.placeholder = "添加图片说明";
    this.caption.addEventListener("mousedown", (event) => {
      if (!view.editable) return;
      event.preventDefault();
      this.editCaption();
    });
    this.dom = document.createElement("figure");
    this.dom.className = "image";
    this.dom.append(this.frame, this.caption);
    this.render();
  }

  private get size(): number | null {
    return parseImageSize(this.node.attrs.size);
  }

  private get ratio(): number | null {
    return parseImageRatio(this.node.attrs.ratio);
  }

  private render(): void {
    const { src, alt, caption, width, height } = this.node.attrs;
    if (this.img.getAttribute("src") !== src) this.img.src = String(src ?? "");
    this.img.alt = String(alt ?? caption ?? "");
    if (width) this.img.width = Number(width);
    if (height) this.img.height = Number(height);
    this.applyFrame(this.size, this.ratio);
    if (this.size !== null || this.ratio !== null) this.frame.dataset.sized = "";
    else delete this.frame.dataset.sized;
    if (!this.editingCaption) {
      this.caption.textContent = String(caption ?? "");
      this.caption.toggleAttribute("data-empty", !caption);
    }
  }

  private applyFrame(size: number | null, ratio: number | null): void {
    this.frame.style.width = size !== null ? `${size}%` : ratio !== null ? "100%" : "";
    if (ratio !== null) {
      this.frame.dataset.cropped = "";
      this.frame.style.aspectRatio = String(ratio);
    } else {
      delete this.frame.dataset.cropped;
      this.frame.style.aspectRatio = "";
    }
  }

  private setAttrs(attrs: Record<string, unknown>): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs }),
    );
  }

  private editCaption(): void {
    if (this.editingCaption) return;
    this.editingCaption = true;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "image-caption";
    input.placeholder = "添加图片说明";
    input.value = String(this.node.attrs.caption ?? "");
    const finish = (save: boolean) => {
      if (!this.editingCaption) return;
      this.editingCaption = false;
      const next = input.value.trim();
      input.replaceWith(this.caption);
      if (save && next !== (this.node.attrs.caption ?? ""))
        this.setAttrs({ caption: next || null });
      else this.render();
    };
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
        this.view.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
        this.view.focus();
      }
    });
    input.addEventListener("blur", () => finish(true));
    this.caption.replaceWith(input);
    input.focus();
  }

  private createHandle(handle: Handle): HTMLElement {
    const el = document.createElement("span");
    el.className = "image-resize-handle";
    el.dataset.handle = handle;
    el.title = handle.length === 2 ? "等比缩放，双击恢复默认" : "拖拽调整大小，双击恢复默认";
    el.addEventListener("pointerdown", (event) => this.startResize(handle, event));
    el.addEventListener("pointermove", (event) => this.moveResize(event));
    el.addEventListener("pointerup", (event) => this.finishResize(event, false));
    el.addEventListener("pointercancel", (event) => this.finishResize(event, true));
    el.addEventListener("dblclick", () => {
      if (this.size === null && this.ratio === null) return;
      this.setAttrs({ size: null, ratio: null });
    });
    return el;
  }

  private startResize(handle: Handle, event: PointerEvent): void {
    if (!this.view.editable || event.button !== 0) return;
    const containerWidth = this.dom.getBoundingClientRect().width;
    const rect = this.frame.getBoundingClientRect();
    if (containerWidth <= 0 || rect.width <= 0 || rect.height <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    const { width, height } = this.node.attrs as { width: number | null; height: number | null };
    const naturalRatio =
      this.img.naturalWidth > 0 && this.img.naturalHeight > 0
        ? this.img.naturalWidth / this.img.naturalHeight
        : width && height
          ? width / height
          : rect.width / rect.height;
    const initialPercent = clampPercent(Math.round((rect.width / containerWidth) * 100));
    this.drag = {
      pointerId: event.pointerId,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: rect.width,
      startHeight: rect.height,
      containerWidth,
      initialPercent,
      naturalRatio,
      startRatio: this.ratio ?? naturalRatio,
      baseRatio: this.ratio,
      percent: initialPercent,
      ratio: this.ratio,
      frame: null,
    };
    this.frame.dataset.resizing = "true";
    this.frame.dataset.activeHandle = handle;
    this.applyFrame(initialPercent, this.ratio);
    this.badge.textContent = formatBadge(initialPercent, this.ratio);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  private moveResize(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    let percent = drag.initialPercent;
    let ratio = drag.baseRatio;
    if (drag.handle === "left" || drag.handle === "right") {
      const sx = drag.handle === "right" ? 1 : -1;
      percent = clampPercent(
        Math.round(((drag.startWidth + dx * sx * 2) / drag.containerWidth) * 100),
      );
      ratio = clampRatio((drag.containerWidth * percent) / 100 / drag.startHeight);
    } else if (drag.handle === "top" || drag.handle === "bottom") {
      const sy = drag.handle === "bottom" ? 1 : -1;
      const minHeight = drag.startWidth / IMAGE_RATIO_MAX;
      const maxHeight = drag.startWidth / IMAGE_RATIO_MIN;
      const height = Math.max(minHeight, Math.min(maxHeight, drag.startHeight + dy * sy));
      ratio = clampRatio(drag.startWidth / height);
    } else {
      const sx = drag.handle.includes("e") ? 1 : -1;
      const sy = drag.handle.includes("s") ? 1 : -1;
      const fromX = drag.startWidth + dx * sx * 2;
      const fromY = (drag.startHeight + dy * sy) * drag.startRatio;
      const target = Math.abs(dx * 2) >= Math.abs(dy * drag.startRatio) ? fromX : fromY;
      percent = clampPercent(Math.round((target / drag.containerWidth) * 100));
    }
    if (percent === drag.percent && ratio === drag.ratio) return;
    drag.percent = percent;
    drag.ratio = ratio;
    drag.frame ??= requestAnimationFrame(() => {
      if (!this.drag) return;
      this.drag.frame = null;
      this.applyFrame(this.drag.percent, this.drag.ratio);
      this.badge.textContent = formatBadge(this.drag.percent, this.drag.ratio);
    });
  }

  private finishResize(event: PointerEvent, cancelled: boolean): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.frame !== null) cancelAnimationFrame(drag.frame);
    this.drag = null;
    delete this.frame.dataset.resizing;
    delete this.frame.dataset.activeHandle;
    if (cancelled) {
      this.applyFrame(this.size, this.ratio);
      return;
    }
    const size = drag.percent >= SNAP_FULL_PERCENT ? null : drag.percent;
    const ratio =
      drag.ratio !== null &&
      Math.abs(drag.ratio / drag.naturalRatio - 1) < SNAP_NATURAL_RATIO_TOLERANCE
        ? null
        : drag.ratio;
    this.applyFrame(size, ratio);
    if (size !== this.size || ratio !== this.ratio) this.setAttrs({ size, ratio });
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (!this.drag) this.render();
    return true;
  }

  selectNode(): void {
    this.dom.dataset.selected = "";
    this.frame.dataset.selected = "";
  }

  deselectNode(): void {
    delete this.dom.dataset.selected;
    delete this.frame.dataset.selected;
  }

  stopEvent(event: Event): boolean {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return false;
    return target.classList.contains("image-resize-handle") || target.tagName === "INPUT";
  }

  ignoreMutation(): boolean {
    return true;
  }
}
