/**
 * The editor's schema. Node and mark names and attributes are the stored document format, which
 * `@blog/document/render.ts` renders for readers; only `chunk` is the editor's own (see
 * `chunks.ts`): the document is `doc > chunk+ > block+` here and `doc > block+` when stored.
 */
import { DEFAULT_CALLOUT, isBlockColor } from "@blog/document/constants";
import { parseThumbHash } from "@blog/document/thumbhash";
import { type DOMOutputSpec, type MarkSpec, type NodeSpec, Schema } from "prosemirror-model";
import { tableNodes } from "prosemirror-tables";

/** Text alignment of a table cell; absent means the reader's default (left). */
export const CELL_ALIGNS = ["left", "center", "right"] as const;
export type CellAlign = (typeof CELL_ALIGNS)[number];

export function isCellAlign(value: unknown): value is CellAlign {
  return typeof value === "string" && (CELL_ALIGNS as readonly string[]).includes(value);
}

const table = tableNodes({
  tableGroup: "block",
  cellContent: "block+",
  cellAttributes: {
    align: {
      default: null,
      getFromDOM: (dom) => {
        const align = dom.style.textAlign;
        return isCellAlign(align) ? align : null;
      },
      setDOMAttr: (value, attrs) => {
        if (isCellAlign(value)) attrs.style = `${attrs.style ?? ""}text-align: ${value};`;
      },
    },
  },
});

function numberAttr(element: HTMLElement, name: string): number | null {
  const value = Number(element.getAttribute(name));
  return Number.isFinite(value) && value > 0 ? value : null;
}

const nodes = {
  doc: { content: "chunk+" },

  chunk: {
    content: "block+",
    // No parseDOM: pasted HTML never brings chunks along.
    toDOM: () => ["div", { class: "pm-chunk" }, 0],
  },

  paragraph: {
    group: "block",
    content: "inline*",
    parseDOM: [{ tag: "p" }],
    toDOM: () => ["p", 0],
  },

  heading: {
    group: "block",
    content: "inline*",
    attrs: { level: { default: 2 } },
    defining: true,
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      attrs: { level: Math.min(level, 3) },
    })),
    toDOM: (node) => [`h${node.attrs.level}`, 0],
  },

  blockquote: {
    group: "block",
    content: "block+",
    defining: true,
    parseDOM: [{ tag: "blockquote" }],
    toDOM: () => ["blockquote", 0],
  },

  callout: {
    group: "block",
    content: "block+",
    defining: true,
    attrs: { color: { default: DEFAULT_CALLOUT.color }, emoji: { default: DEFAULT_CALLOUT.emoji } },
    parseDOM: [
      {
        tag: "div.callout",
        contentElement: ".callout-body",
        getAttrs: (dom) => {
          const color = dom.getAttribute("data-color");
          return {
            color: isBlockColor(color) ? color : DEFAULT_CALLOUT.color,
            emoji: dom.querySelector(".callout-emoji")?.textContent ?? "",
          };
        },
      },
    ],
    toDOM: (node) => [
      "div",
      { class: "callout", "data-color": node.attrs.color },
      ["span", { class: "callout-emoji", contenteditable: "false" }, String(node.attrs.emoji)],
      ["div", { class: "callout-body" }, 0],
    ],
  },

  bulletList: {
    group: "block",
    content: "listItem+",
    parseDOM: [{ tag: "ul:not(.task-list)" }],
    toDOM: () => ["ul", 0],
  },

  orderedList: {
    group: "block",
    content: "listItem+",
    attrs: { start: { default: 1 } },
    parseDOM: [{ tag: "ol", getAttrs: (dom) => ({ start: numberAttr(dom, "start") ?? 1 }) }],
    toDOM: (node) => ["ol", node.attrs.start === 1 ? {} : { start: node.attrs.start }, 0],
  },

  listItem: {
    content: "paragraph block*",
    defining: true,
    parseDOM: [{ tag: "li:not(.task-item)" }],
    toDOM: () => ["li", 0],
  },

  taskList: {
    group: "block",
    content: "taskItem+",
    parseDOM: [{ tag: "ul.task-list", priority: 60 }],
    toDOM: () => ["ul", { class: "task-list" }, 0],
  },

  taskItem: {
    content: "paragraph block*",
    defining: true,
    attrs: { checked: { default: false } },
    parseDOM: [
      {
        tag: "li.task-item",
        priority: 60,
        contentElement: "div",
        getAttrs: (dom) => ({ checked: dom.getAttribute("data-checked") === "true" }),
      },
    ],
    toDOM: (node) => [
      "li",
      { class: "task-item", "data-checked": String(node.attrs.checked) },
      ["div", 0],
    ],
  },

  codeBlock: {
    group: "block",
    content: "text*",
    marks: "",
    code: true,
    defining: true,
    attrs: { language: { default: null } },
    parseDOM: [
      {
        tag: "figure.code-block",
        contentElement: "pre",
        preserveWhitespace: "full",
        getAttrs: (dom) => ({ language: dom.getAttribute("data-language") }),
      },
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (dom) => {
          const match = /language-(\w+)/.exec(dom.querySelector("code")?.className ?? "");
          return { language: match?.[1] ?? null };
        },
      },
    ],
    toDOM: (): DOMOutputSpec => ["pre", ["code", 0]],
  },

  horizontalRule: {
    group: "block",
    parseDOM: [{ tag: "hr" }],
    toDOM: () => ["hr"],
  },

  image: {
    group: "block",
    atom: true,
    draggable: false,
    attrs: {
      src: { default: "" },
      alt: { default: null },
      title: { default: null },
      width: { default: null },
      height: { default: null },
      size: { default: null },
      ratio: { default: null },
      blur: { default: null },
      caption: { default: null },
    },
    parseDOM: [
      {
        tag: "img[src]",
        getAttrs: (dom) => ({
          src: dom.getAttribute("src"),
          alt: dom.getAttribute("alt"),
          width: numberAttr(dom, "width"),
          height: numberAttr(dom, "height"),
          blur: parseThumbHash(dom.getAttribute("data-blur")),
          caption: dom.closest("figure")?.querySelector("figcaption")?.textContent ?? null,
        }),
      },
    ],
    toDOM: (node) => ["figure", { class: "image" }, ["img", { src: node.attrs.src }]],
  },

  mermaid: {
    group: "block",
    atom: true,
    draggable: false,
    attrs: { code: { default: "" }, svgLight: { default: null }, svgDark: { default: null } },
    parseDOM: [
      {
        tag: "figure.mermaid",
        getAttrs: (dom) => ({ code: dom.querySelector(".mermaid-source pre")?.textContent ?? "" }),
      },
    ],
    toDOM: () => ["figure", { class: "mermaid" }],
  },

  blockMath: {
    group: "block",
    atom: true,
    attrs: { latex: { default: "" } },
    parseDOM: [{ tag: "div[data-latex]", getAttrs: (dom) => ({ latex: dom.dataset.latex }) }],
    toDOM: (node) => ["div", { class: "math-block", "data-latex": node.attrs.latex }],
  },

  ...{
    table: { ...table.table, content: "tableRow+" },
    tableRow: { ...table.table_row, content: "(tableCell | tableHeader)*" },
    tableCell: table.table_cell,
    tableHeader: table.table_header,
  },

  text: { group: "inline" },

  hardBreak: {
    group: "inline",
    inline: true,
    selectable: false,
    parseDOM: [{ tag: "br" }],
    toDOM: () => ["br"],
  },

  inlineMath: {
    group: "inline",
    inline: true,
    atom: true,
    attrs: { latex: { default: "" } },
    parseDOM: [{ tag: "span[data-latex]", getAttrs: (dom) => ({ latex: dom.dataset.latex }) }],
    toDOM: (node) => ["span", { class: "math-inline", "data-latex": node.attrs.latex }],
  },

  postRef: {
    group: "inline",
    inline: true,
    atom: true,
    attrs: { id: { default: null } },
    // Pasting the site's own HTML keeps references (`<a class="post-ref" data-post-ref=…>`).
    parseDOM: [{ tag: "[data-post-ref]", getAttrs: (dom) => ({ id: dom.dataset.postRef }) }],
    toDOM: (node) => ["span", { class: "post-ref", "data-post-ref": node.attrs.id }],
  },
} satisfies Record<string, NodeSpec>;

function colorAttr(dom: HTMLElement, name: string, fallback: string): { color: string } {
  const color = dom.getAttribute(name);
  return { color: isBlockColor(color) ? color : fallback };
}

const marks = {
  link: {
    // `target`, `rel` and `class` come from documents written by the old editor; kept as they are.
    attrs: {
      href: { default: "" },
      target: { default: null },
      rel: { default: null },
      class: { default: null },
    },
    inclusive: false,
    parseDOM: [
      {
        tag: "a[href]:not([data-post-ref])",
        getAttrs: (dom) => ({ href: dom.getAttribute("href") }),
      },
    ],
    toDOM: (mark) => ["a", { href: mark.attrs.href, rel: "noopener noreferrer nofollow" }, 0],
  },
  bold: {
    parseDOM: [
      { tag: "strong" },
      { tag: "b", getAttrs: (dom) => dom.style.fontWeight !== "normal" && null },
      { style: "font-weight=bold" },
      { style: "font-weight=700" },
    ],
    toDOM: () => ["strong", 0],
  },
  italic: {
    parseDOM: [{ tag: "em" }, { tag: "i" }, { style: "font-style=italic" }],
    toDOM: () => ["em", 0],
  },
  underline: {
    parseDOM: [{ tag: "u" }, { style: "text-decoration=underline" }],
    toDOM: () => ["u", 0],
  },
  strike: {
    parseDOM: [{ tag: "s" }, { tag: "del" }, { style: "text-decoration=line-through" }],
    toDOM: () => ["s", 0],
  },
  code: {
    excludes: "_",
    code: true,
    parseDOM: [{ tag: "code" }],
    toDOM: () => ["code", 0],
  },
  highlight: {
    attrs: { color: { default: "yellow" } },
    parseDOM: [{ tag: "mark", getAttrs: (dom) => colorAttr(dom, "data-color", "yellow") }],
    toDOM: (mark) => ["mark", { "data-color": mark.attrs.color }, 0],
  },
  textColor: {
    attrs: { color: { default: "red" } },
    parseDOM: [
      { tag: "span[data-text-color]", getAttrs: (dom) => colorAttr(dom, "data-text-color", "red") },
    ],
    toDOM: (mark) => ["span", { "data-text-color": mark.attrs.color }, 0],
  },
} satisfies Record<string, MarkSpec>;

export const schema = new Schema({ nodes, marks });

export const nodeTypes = schema.nodes;
export const markTypes = schema.marks;
