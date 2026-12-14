/**
 * Formulas. A block formula is edited in place: a live preview above its LaTeX source, open while
 * editing only (as Mermaid's source is). An inline formula opens a small editor under it
 * (`ui/MathEditor.tsx`, through the controller). Both open on a click, or on Enter when selected;
 * a new one opens right away. Typeset with KaTeX, HTML only, as the site does.
 */
import katex from "katex";
import type { Node as PmNode } from "prosemirror-model";
import { NodeSelection, TextSelection, type Command } from "prosemirror-state";
import type { EditorView, NodeView } from "prosemirror-view";
import type { EditorController } from "../controller";
import { collapseAndRemove, expand } from "../motion";

const PLACEHOLDER = "输入 LaTeX，如 \\frac{a}{b}";
/** Height of the block formula's source, in lines, until it grows. */
const SOURCE_ROWS = 3;

/** KaTeX's HTML for `latex`, and its complaint when the LaTeX is wrong (shown instead of a blank). */
export function typeset(latex: string, display: boolean): { html: string; error: string | null } {
  if (!latex.trim()) return { html: "", error: null };
  const options = { displayMode: display, output: "html" as const };
  try {
    return { html: katex.renderToString(latex, { ...options, throwOnError: true }), error: null };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.replace(/^KaTeX parse error: /, "") : String(error);
    return {
      html: katex.renderToString(latex, { ...options, throwOnError: false }),
      error: message,
    };
  }
}

/** A formula inserted next opens its editor at once. */
let openNext = false;
export function openNextMath(): void {
  openNext = true;
}

interface Openable {
  open(): void;
}

const views = new WeakMap<Node, Openable>();

/** Enter on a selected formula opens its editor. */
export const editSelectedMath: Command = (state, _dispatch, view) => {
  const { selection } = state;
  if (!view || !(selection instanceof NodeSelection)) return false;
  const editor = views.get(view.nodeDOM(selection.from) as Node);
  if (!editor) return false;
  editor.open();
  return true;
};

/** Replaces the formula at `pos` with `latex`, or removes it when `latex` is empty. */
export function saveLatex(view: EditorView, pos: number, latex: string): void {
  const node = view.state.doc.nodeAt(pos);
  if (!node) return;
  const trimmed = latex.trim();
  if (trimmed && trimmed === node.attrs.latex) return;
  const tr = trimmed
    ? view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, latex: trimmed })
    : view.state.tr.delete(pos, pos + node.nodeSize);
  view.dispatch(tr);
}

/** Focuses a field with the caret after its text, to go on writing. */
export function focusAtEnd(field: HTMLTextAreaElement): void {
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

function render(target: HTMLElement, latex: string, display: boolean): string | null {
  const { html, error } = typeset(latex, display);
  target.innerHTML = html;
  return error;
}

export class BlockMathView implements NodeView, Openable {
  readonly dom: HTMLElement;
  private readonly preview: HTMLElement;
  private editor: { box: HTMLElement; source: HTMLTextAreaElement; error: HTMLElement } | null =
    null;
  private readonly onOutside = (event: PointerEvent) => {
    if (event.target instanceof Node && !this.dom.contains(event.target)) this.close(false);
  };

  constructor(
    private node: PmNode,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.preview = document.createElement("div");
    this.preview.className = "math-block";
    this.preview.addEventListener("click", () => this.open());
    this.dom = document.createElement("div");
    this.dom.className = "math-node";
    this.dom.append(this.preview);
    views.set(this.dom, this);
    this.show(this.latex);
    if (openNext && view.editable) {
      openNext = false;
      this.open();
    }
  }

  private get latex(): string {
    return String(this.node.attrs.latex ?? "");
  }

  /** Typesets `latex` into the preview; an empty formula shows a hint. */
  private show(latex: string): string | null {
    const error = render(this.preview, latex, true);
    this.preview.toggleAttribute("data-empty", !latex.trim());
    return error;
  }

  open(): void {
    if (this.editor || !this.view.editable) return;
    const source = document.createElement("textarea");
    source.className = "math-source-input";
    source.spellcheck = false;
    source.rows = SOURCE_ROWS;
    source.placeholder = PLACEHOLDER;
    source.setAttribute("aria-label", "LaTeX 公式");
    source.value = this.latex;
    const error = document.createElement("div");
    error.className = "math-error";
    error.setAttribute("role", "alert");
    const box = document.createElement("div");
    box.className = "math-editor";
    box.append(source, error);
    // A source still closing from before goes at once.
    this.dom.querySelector(":scope > .math-editor")?.remove();
    this.dom.append(box);
    this.dom.dataset.editing = "";
    this.editor = { box, source, error };
    const update = () => {
      error.textContent = this.show(source.value) ?? "";
    };
    source.addEventListener("input", update);
    source.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if ((event.key === "Enter" && (event.metaKey || event.ctrlKey)) || event.key === "Escape") {
        event.preventDefault();
        this.close(true);
      }
    });
    update();
    expand(box);
    document.addEventListener("pointerdown", this.onOutside, true);
    requestAnimationFrame(() => focusAtEnd(source));
  }

  /**
   * Saves the source (an empty one removes the formula) and goes back to the preview. Closed from
   * the keyboard, the cursor goes after the formula to keep writing; closed by a click elsewhere,
   * it stays where that click put it.
   */
  private close(fromKeyboard: boolean): void {
    const editor = this.editor;
    if (!editor) return;
    this.editor = null;
    document.removeEventListener("pointerdown", this.onOutside, true);
    collapseAndRemove(editor.box);
    delete this.dom.dataset.editing;
    const pos = this.getPos();
    this.show(this.latex);
    if (pos === undefined) return;
    saveLatex(this.view, pos, editor.source.value);
    if (!fromKeyboard) return;
    const after = this.view.state.doc.resolve(Math.min(pos + 1, this.view.state.doc.content.size));
    this.view.dispatch(this.view.state.tr.setSelection(TextSelection.near(after)));
    this.view.focus();
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs.latex !== this.node.attrs.latex;
    this.node = node;
    if (changed && !this.editor) this.show(this.latex);
    return true;
  }

  selectNode(): void {
    this.dom.dataset.selected = "";
  }

  deselectNode(): void {
    delete this.dom.dataset.selected;
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Node && this.editor?.box.contains(event.target) === true;
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    document.removeEventListener("pointerdown", this.onOutside, true);
  }
}

export class InlineMathView implements NodeView, Openable {
  readonly dom: HTMLElement;

  constructor(
    private node: PmNode,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
    private readonly controller: EditorController,
  ) {
    this.dom = document.createElement("span");
    this.dom.className = "math-inline math-editable";
    this.dom.addEventListener("click", () => this.open());
    views.set(this.dom, this);
    this.show();
    if (openNext && view.editable) {
      openNext = false;
      // Once the node is in the document, where the editor can anchor to it.
      requestAnimationFrame(() => this.open());
    }
  }

  private show(): void {
    const latex = String(this.node.attrs.latex ?? "");
    render(this.dom, latex, false);
    this.dom.toggleAttribute("data-empty", !latex.trim());
  }

  open(): void {
    const pos = this.getPos();
    if (pos === undefined || !this.view.editable) return;
    this.controller.openNodeMenu({ kind: "math", pos, anchor: this.dom });
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs.latex !== this.node.attrs.latex;
    this.node = node;
    if (changed) this.show();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}
