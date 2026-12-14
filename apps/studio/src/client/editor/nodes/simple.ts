/**
 * Node views written as plain DOM (no React: a React node view renders React on every edit
 * inside it, and React walks the whole editor on each render). Interactive pieces that need a
 * menu ask the controller to open one (`ui/NodeMenus.tsx`).
 */
import { DEFAULT_CALLOUT, isBlockColor, isCodeLanguage } from "@blog/document/constants";
import katex from "katex";
import type { Node as PmNode } from "prosemirror-model";
import type { EditorView, NodeView, ViewMutationRecord } from "prosemirror-view";
import { resolveReference } from "@/lib/references";
import type { EditorController } from "../controller";

/** How long the copy button shows its check mark. */
const COPIED_MS = 1500;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}

const CHEVRON =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

type GetPos = () => number | undefined;

/**
 * A code block: the site's markup (`figure.code-block` with a header), a language button that
 * opens the language menu, and a copy button.
 */
export class CodeBlockView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly label: HTMLElement;

  constructor(
    private node: PmNode,
    view: EditorView,
    getPos: GetPos,
    controller: EditorController,
  ) {
    this.label = element("span");
    const language = element("button", {
      type: "button",
      class: "code-language-button",
      "aria-label": "代码语言",
      "aria-haspopup": "menu",
    });
    language.append(this.label);
    language.insertAdjacentHTML("beforeend", CHEVRON);
    language.addEventListener("mousedown", (event) => event.preventDefault());
    language.addEventListener("click", () => {
      const pos = getPos();
      if (pos !== undefined && view.editable) {
        controller.openNodeMenu({ kind: "codeLanguage", pos, anchor: language });
      }
    });
    const copy = element("button", {
      type: "button",
      class: "code-copy",
      "aria-label": "复制代码",
      title: "复制代码",
    });
    copy.addEventListener("mousedown", (event) => event.preventDefault());
    copy.addEventListener("click", () => {
      void navigator.clipboard.writeText(this.node.textContent).then(() => {
        copy.dataset.copied = "";
        setTimeout(() => delete copy.dataset.copied, COPIED_MS);
      });
    });
    this.contentDOM = element("code");
    this.dom = element(
      "figure",
      { class: "code-block" },
      element("div", { class: "code-header", contenteditable: "false" }, language, copy),
      element("pre", {}, this.contentDOM),
    );
    this.render();
  }

  private render(): void {
    const language = isCodeLanguage(this.node.attrs.language)
      ? this.node.attrs.language
      : "plaintext";
    this.dom.dataset.language = language;
    this.label.textContent = language;
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return !this.contentDOM.contains(mutation.target);
  }

  stopEvent(event: Event): boolean {
    return (
      event.target instanceof Node &&
      !this.contentDOM.contains(event.target) &&
      event.type !== "dragstart"
    );
  }
}

/** A callout: the emoji button opens the icon and color menu; the body holds blocks. */
export class CalloutView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly emoji: HTMLButtonElement;

  constructor(
    private node: PmNode,
    view: EditorView,
    getPos: GetPos,
    controller: EditorController,
  ) {
    this.emoji = element("button", {
      type: "button",
      class: "callout-emoji",
      contenteditable: "false",
      "aria-label": "更改图标和颜色",
    });
    this.emoji.addEventListener("mousedown", (event) => event.preventDefault());
    this.emoji.addEventListener("click", () => {
      const pos = getPos();
      if (pos !== undefined && view.editable) {
        controller.openNodeMenu({ kind: "callout", pos, anchor: this.emoji });
      }
    });
    this.contentDOM = element("div", { class: "callout-body" });
    this.dom = element("div", { class: "callout" }, this.emoji, this.contentDOM);
    this.render();
  }

  private render(): void {
    const color = isBlockColor(this.node.attrs.color)
      ? this.node.attrs.color
      : DEFAULT_CALLOUT.color;
    this.dom.dataset.color = color;
    this.emoji.textContent = String(this.node.attrs.emoji ?? "") || "·";
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return !this.contentDOM.contains(mutation.target);
  }

  stopEvent(event: Event): boolean {
    return event.target === this.emoji;
  }
}

/** A task item: a checkbox-like element (not a native input) and the item's blocks. */
export class TaskItemView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly box: HTMLElement;

  constructor(
    private node: PmNode,
    view: EditorView,
    getPos: GetPos,
  ) {
    this.box = element("span", { class: "task-check", role: "checkbox", contenteditable: "false" });
    this.box.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const pos = getPos();
      if (pos === undefined || !view.editable) return;
      view.dispatch(
        view.state.tr.setNodeMarkup(pos, undefined, {
          ...this.node.attrs,
          checked: !this.node.attrs.checked,
        }),
      );
    });
    this.contentDOM = element("div");
    this.dom = element("li", { class: "task-item" }, this.box, this.contentDOM);
    this.render();
  }

  private render(): void {
    const checked = this.node.attrs.checked === true;
    this.dom.dataset.checked = String(checked);
    this.box.setAttribute("aria-checked", String(checked));
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return !this.contentDOM.contains(mutation.target);
  }

  stopEvent(event: Event): boolean {
    return event.target === this.box;
  }
}

function askLatex(current: string): string | null {
  const value = window.prompt("编辑 LaTeX 公式", current);
  return value === null ? null : value.trim();
}

/** A formula, typeset with KaTeX (HTML only, as the site does); clicking it edits the LaTeX. */
export class MathView implements NodeView {
  readonly dom: HTMLElement;

  constructor(
    private node: PmNode,
    view: EditorView,
    getPos: GetPos,
    private readonly display: boolean,
  ) {
    this.dom = element(display ? "div" : "span", {
      class: `${display ? "math-block" : "math-inline"} math-editable`,
    });
    this.dom.addEventListener("click", () => {
      const pos = getPos();
      if (pos === undefined || !view.editable) return;
      const latex = askLatex(String(this.node.attrs.latex ?? ""));
      if (latex === null) return;
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { latex }));
      view.focus();
    });
    this.render();
  }

  private render(): void {
    katex.render(String(this.node.attrs.latex ?? ""), this.dom, {
      displayMode: this.display,
      throwOnError: false,
      output: "html",
    });
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs.latex !== this.node.attrs.latex;
    this.node = node;
    if (changed) this.render();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

/** A post reference: shows the referenced post's current title, looked up through the API. */
export class PostRefView implements NodeView {
  readonly dom: HTMLElement;
  private shownId: string | null = null;

  constructor(private node: PmNode) {
    this.dom = element("span", { class: "post-ref" });
    this.render();
  }

  private render(): void {
    const id = String(this.node.attrs.id ?? "");
    if (id === this.shownId) return;
    this.shownId = id;
    this.dom.dataset.postRef = id;
    this.dom.textContent = "…";
    void resolveReference(id).then((reference) => {
      if (this.shownId !== id) return;
      const missing = reference.title === null;
      this.dom.textContent = reference.title ?? "文章不可用";
      this.dom.classList.toggle("post-ref-missing", missing);
      if (missing) this.dom.title = `文章 ${id} 未发布或不存在，发布时会被拒绝`;
      else this.dom.removeAttribute("title");
    });
  }

  update(node: PmNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}
