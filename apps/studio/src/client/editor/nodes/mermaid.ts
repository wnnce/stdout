/**
 * A Mermaid diagram: shown as readers see it, with a button that switches to its source. The
 * source textarea exists only while editing. While typing, a version beautiful-mermaid can draw
 * is saved quietly; leaving the source (the button, Mod-Enter, Escape or a click elsewhere)
 * checks it and saves official Mermaid's SVGs for types the site cannot draw (`lib/diagram.ts`).
 */
import type { Node as PmNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";
import { diagramAttrs, drawDiagram } from "@/lib/diagram";

const PLACEHOLDER = "graph TD\n  A[开始] --> B{判断}\n  B -->|是| C[处理]\n  B -->|否| D[结束]";
/** Quiet saves while typing, once a version the site can draw stops changing. */
const SILENT_SYNC_DELAY_MS = 400;
const DEFAULT_EDITOR_HEIGHT = 200;
const MIN_EDITOR_HEIGHT = 160;
const MAX_EDITOR_HEIGHT = 420;
const INDENT = "  ";

const ICON_CODE =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg>';
const ICON_EYE =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';

/** Newly inserted diagrams open on their (empty) source; existing ones on the drawing. */
let openNext = false;
export function openNextMermaidInSource(): void {
  openNext = true;
}

/** Inserts or removes 2-space indentation on the caret or every selected line. */
function editIndent(value: string, start: number, end: number, outdent: boolean) {
  if (!outdent && start === end) {
    return {
      value: value.slice(0, start) + INDENT + value.slice(end),
      start: start + 2,
      end: start + 2,
    };
  }
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  let first = 0;
  let total = 0;
  const lines = value
    .slice(lineStart, end)
    .split("\n")
    .map((line, index) => {
      const delta = outdent ? -(line.startsWith(INDENT) ? 2 : line.startsWith(" ") ? 1 : 0) : 2;
      if (index === 0) first = delta;
      total += delta;
      return outdent ? line.slice(-delta) : INDENT + line;
    });
  return {
    value: value.slice(0, lineStart) + lines.join("\n") + value.slice(end),
    start: Math.max(lineStart, start + first),
    end: Math.max(lineStart, end + total),
  };
}

function svg(html: string, className = ""): HTMLElement {
  const div = document.createElement("div");
  if (className) div.className = className;
  // Sanitized beautiful-mermaid output, or official Mermaid's in strict mode.
  div.innerHTML = html;
  return div;
}

function note(text: string, error?: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "mermaid-note";
  const title = document.createElement("span");
  title.textContent = text;
  box.append(title);
  if (error) {
    const pre = document.createElement("pre");
    pre.textContent = error;
    box.append(pre);
  }
  return box;
}

export class MermaidView implements NodeView {
  readonly dom: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly body: HTMLElement;
  private editing: boolean;
  private draft: string;
  private error: string | null = null;
  private checking = false;
  private drawn: { code: string; svg: string | null } | null = null;
  private textarea: HTMLTextAreaElement | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | undefined;
  private request = 0;
  private readonly onOutside = (event: PointerEvent) => {
    if (event.target instanceof Node && !this.dom.contains(event.target)) void this.commit(true);
  };

  constructor(
    private node: PmNode,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.draft = this.code;
    this.editing = view.editable && openNext;
    openNext = false;
    this.dom = document.createElement("figure");
    this.dom.className = "mermaid";
    const header = document.createElement("div");
    header.className = "mermaid-header";
    header.contentEditable = "false";
    const label = document.createElement("span");
    label.textContent = "mermaid";
    this.toggle = document.createElement("button");
    this.toggle.type = "button";
    this.toggle.className = "mermaid-toggle";
    this.toggle.addEventListener("mousedown", (event) => event.preventDefault());
    this.toggle.addEventListener("click", () => {
      if (this.editing) void this.commit(false);
      else this.open();
    });
    header.append(label);
    if (view.editable) header.append(this.toggle);
    this.body = document.createElement("div");
    this.dom.append(header, this.body);
    this.draw();
    this.render();
    if (this.editing) this.startEditing();
  }

  private get code(): string {
    return String(this.node.attrs.code ?? "");
  }

  /** Draws the current code in the worker (cached), then shows it. */
  private draw(): void {
    const code = this.code;
    if (!code.trim() || this.drawn?.code === code) return;
    void drawDiagram(code).then((result) => {
      if (code !== this.code) return;
      this.drawn = { code, svg: result };
      if (!this.editing) this.render();
    });
  }

  private picture(): HTMLElement | null {
    if (this.drawn?.code === this.code && this.drawn.svg) return svg(this.drawn.svg);
    const light = this.node.attrs.svgLight;
    const dark = this.node.attrs.svgDark ?? light;
    if (typeof light === "string" && typeof dark === "string") {
      const both = document.createElement("div");
      both.append(svg(light, "mermaid-light"), svg(dark, "mermaid-dark"));
      return both;
    }
    return null;
  }

  private render(): void {
    this.toggle.innerHTML = this.editing
      ? `${ICON_EYE}<span>预览</span>`
      : `${ICON_CODE}<span>源码</span>`;
    this.toggle.disabled = this.checking;
    this.dom.toggleAttribute("data-editing", this.editing);
    if (this.editing) return;
    this.body.className = "mermaid-preview";
    const empty = !this.code.trim();
    const picture = this.picture();
    if (picture) this.body.replaceChildren(picture);
    else if (!empty && this.drawn?.code !== this.code)
      this.body.replaceChildren(note("图表渲染中…"));
    else
      this.body.replaceChildren(
        note(
          empty ? "图表代码为空，点击右上角“源码”编辑" : "图表语法有误，暂无法渲染",
          this.error ?? undefined,
        ),
      );
  }

  private open(): void {
    if (!this.view.editable) return;
    this.draft = this.code;
    this.editing = true;
    this.startEditing();
  }

  private startEditing(): void {
    const height = this.body.getBoundingClientRect().height;
    const textarea = document.createElement("textarea");
    textarea.className = "mermaid-source-input";
    textarea.spellcheck = false;
    textarea.placeholder = PLACEHOLDER;
    textarea.setAttribute("aria-label", "Mermaid 代码");
    textarea.value = this.draft;
    textarea.style.height = `${Math.round(Math.min(MAX_EDITOR_HEIGHT, Math.max(MIN_EDITOR_HEIGHT, height || DEFAULT_EDITOR_HEIGHT)))}px`;
    textarea.addEventListener("input", () => this.changeDraft(textarea.value));
    textarea.addEventListener("keydown", (event) => this.keydown(event, textarea));
    this.textarea = textarea;
    this.body.className = "mermaid-editor";
    this.body.replaceChildren(textarea);
    this.showError();
    this.render();
    document.addEventListener("pointerdown", this.onOutside, true);
    requestAnimationFrame(() => textarea.focus());
  }

  private stopEditing(): void {
    document.removeEventListener("pointerdown", this.onOutside, true);
    clearTimeout(this.syncTimer);
    this.textarea = null;
    this.editing = false;
    this.render();
  }

  private showError(): void {
    this.body.querySelector(".mermaid-error")?.remove();
    if (!this.error || !this.editing) return;
    const box = document.createElement("div");
    box.className = "mermaid-error";
    box.setAttribute("role", "alert");
    const title = document.createElement("p");
    title.textContent = this.draft.trim() ? "图表语法有误，暂无法渲染" : this.error;
    box.append(title);
    if (this.draft.trim()) {
      const pre = document.createElement("pre");
      pre.textContent = this.error;
      box.append(pre);
    }
    this.body.append(box);
  }

  private changeDraft(value: string): void {
    this.draft = value;
    this.request += 1;
    this.checking = false;
    this.error = null;
    this.showError();
    clearTimeout(this.syncTimer);
    if (!value.trim() || value === this.code) return;
    this.syncTimer = setTimeout(() => {
      void drawDiagram(value).then((result) => {
        if (result && this.editing && this.draft === value) {
          this.setAttrs({ code: value, svgLight: null, svgDark: null });
        }
      });
    }, SILENT_SYNC_DELAY_MS);
  }

  private keydown(event: KeyboardEvent, textarea: HTMLTextAreaElement): void {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === "Tab") {
      event.preventDefault();
      const next = editIndent(
        this.draft,
        textarea.selectionStart,
        textarea.selectionEnd,
        event.shiftKey,
      );
      textarea.value = next.value;
      textarea.setSelectionRange(next.start, next.end);
      this.changeDraft(next.value);
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void this.commit(false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      void this.commit(true);
    }
  }

  private setAttrs(attrs: Record<string, unknown>): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs }),
    );
  }

  /** Checks and saves the source; stays in the source on an error unless `close`. */
  private async commit(close: boolean): Promise<void> {
    const id = ++this.request;
    const source = this.draft;
    if (!source.trim()) {
      if (source !== this.code) this.setAttrs({ code: source, svgLight: null, svgDark: null });
      this.error = close ? null : "请输入 Mermaid 图表代码";
      if (close) this.finish();
      else this.showError();
      return;
    }
    if (source === this.code && this.picture()) {
      this.error = null;
      this.finish();
      return;
    }
    this.checking = true;
    this.render();
    const result = await diagramAttrs(source);
    if (id !== this.request) return;
    this.checking = false;
    this.setAttrs({ ...result.attrs });
    this.error = result.error ?? null;
    if (!result.error || close) this.finish();
    else {
      this.render();
      this.showError();
    }
  }

  private finish(): void {
    this.stopEditing();
    this.view.focus();
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs.code !== this.node.attrs.code;
    this.node = node;
    if (changed && !this.editing) {
      // Changed from outside (undo, a restored revision): show the new code.
      this.draft = this.code;
      this.error = null;
    }
    this.draw();
    if (!this.editing) this.render();
    return true;
  }

  selectNode(): void {
    this.dom.dataset.selected = "";
  }

  deselectNode(): void {
    delete this.dom.dataset.selected;
  }

  stopEvent(event: Event): boolean {
    return (
      event.target instanceof Node &&
      (event.target === this.textarea || this.toggle.contains(event.target))
    );
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.request += 1;
    document.removeEventListener("pointerdown", this.onOutside, true);
    clearTimeout(this.syncTimer);
  }
}
