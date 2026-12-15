/**
 * Markdown in and out of documents, for agents (Design 06 §3.4). Standard Markdown (CommonMark)
 * with GFM (tables, task lists, strikethrough, autolinks), plus a few things easy to write:
 * GitHub's `> [!NOTE]` alerts become callouts, ```` ```mermaid ```` blocks become diagrams, and
 * `$…$` / `$$…$$` become math, and `[[id]]` is a reference to the post with that id. Everything
 * else in a document (colors, highlights, image sizes, …) has no Markdown; writing a document out
 * reports what it could not keep.
 *
 * `exportMarkdown` writes the same Markdown as a file to keep elsewhere: styling and structure
 * Markdown cannot say are written the closest way (inline HTML, or just their content), and
 * references become links.
 *
 * Pure functions on the mdast syntax tree: no DOM, so they run in Bun and on Workers alike.
 */
import type * as Md from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm";
import { type InlineMath, mathFromMarkdown, mathToMarkdown } from "mdast-util-math";
import { toMarkdown } from "mdast-util-to-markdown";
import { gfm } from "micromark-extension-gfm";
import { math } from "micromark-extension-math";
import {
  type BlockColor,
  CODE_LANGUAGES,
  type CodeLanguage,
  isBlockColor,
  parseImageSize,
} from "./constants";
import { escapeHtml } from "./html";
import { POST_REF } from "./refs";
import type { Doc, DocNode } from "./types";
import { safeHref, safeImageSrc } from "./urls";

type Mark = NonNullable<DocNode["marks"]>[number];

/** GitHub's alert types and the callouts they stand for. */
const ALERT_NAMES = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"] as const;
type Alert = (typeof ALERT_NAMES)[number];
const ALERTS: Readonly<Record<Alert, { readonly color: BlockColor; readonly emoji: string }>> = {
  NOTE: { color: "blue", emoji: "ℹ️" },
  TIP: { color: "green", emoji: "💡" },
  IMPORTANT: { color: "purple", emoji: "❗" },
  WARNING: { color: "yellow", emoji: "⚠️" },
  CAUTION: { color: "red", emoji: "🚫" },
};

/** The alert a callout of this color is written as. */
const ALERT_OF_COLOR: Readonly<Record<BlockColor, Alert>> = {
  gray: "NOTE",
  blue: "NOTE",
  green: "TIP",
  purple: "IMPORTANT",
  yellow: "WARNING",
  orange: "WARNING",
  red: "CAUTION",
};

const ALERT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n|$)/i;

/** Names fences use for the languages the editor knows. */
const LANGUAGE_ALIASES: Readonly<Record<string, CodeLanguage>> = {
  ts: "typescript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  yml: "yaml",
  rs: "rust",
  kt: "kotlin",
  golang: "go",
  "c++": "cpp",
  cc: "cpp",
  hpp: "cpp",
  h: "c",
  md: "markdown",
  htm: "html",
  jsonc: "json",
  patch: "diff",
  text: "plaintext",
  txt: "plaintext",
};

/** Headings deeper than the editor offers become its deepest. */
const MAX_HEADING = 3;

function codeLanguage(lang: string | null | undefined): CodeLanguage {
  const name = (lang ?? "").trim().toLowerCase();
  return CODE_LANGUAGES.find((known) => known === name) ?? LANGUAGE_ALIASES[name] ?? "plaintext";
}

function isAlert(name: string): name is Alert {
  return ALERT_NAMES.some((alert) => alert === name);
}

// --- Markdown → document --------------------------------------------------------------------

interface ReadContext {
  /** Link and image definitions (`[id]: url`), by their normalized label. */
  readonly definitions: ReadonlyMap<string, Md.Definition>;
  readonly source: string;
}

/** A document from Markdown; empty Markdown is an empty document. */
export function markdownToDoc(markdown: string): Doc {
  const tree = fromMarkdown(markdown, {
    extensions: [gfm(), math()],
    mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()],
  });
  const definitions = new Map<string, Md.Definition>();
  for (const node of tree.children) {
    if (node.type === "definition") definitions.set(node.identifier, node);
  }
  const content = blocks(tree.children, { definitions, source: markdown });
  return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}

function blocks(nodes: readonly Md.RootContent[], ctx: ReadContext): DocNode[] {
  return nodes.flatMap((node) => block(node, ctx));
}

/** Block content that must not be empty: an empty paragraph stands in. */
function nonEmpty(content: DocNode[]): DocNode[] {
  return content.length > 0 ? content : [{ type: "paragraph" }];
}

function block(node: Md.RootContent, ctx: ReadContext): DocNode[] {
  switch (node.type) {
    case "paragraph":
      return paragraphs(node.children, ctx);
    case "heading": {
      const level = Math.min(MAX_HEADING, node.depth);
      const content = inline(node.children, [], ctx);
      return [{ type: "heading", attrs: { level }, ...(content.length ? { content } : {}) }];
    }
    case "blockquote":
      return [blockquote(node, ctx)];
    case "list":
      return [list(node, ctx)];
    case "code":
      if (node.lang?.toLowerCase() === "mermaid") {
        return [{ type: "mermaid", attrs: { code: node.value, svgLight: null, svgDark: null } }];
      }
      return [
        {
          type: "codeBlock",
          attrs: { language: codeLanguage(node.lang) },
          ...(node.value ? { content: [{ type: "text", text: node.value }] } : {}),
        },
      ];
    case "math":
      return [{ type: "blockMath", attrs: { latex: node.value } }];
    case "thematicBreak":
      return [{ type: "horizontalRule" }];
    case "table":
      return [table(node, ctx)];
    case "html":
      // Raw HTML is never run: it stays as the text it was written as.
      return node.value.trim() ? [textParagraph(node.value)] : [];
    case "footnoteDefinition":
      return [textParagraph(`[^${node.label ?? node.identifier}]:`), ...blocks(node.children, ctx)];
    default:
      // Definitions were collected up front; nothing else is a block.
      return [];
  }
}

function textParagraph(text: string): DocNode {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

/**
 * A paragraph, split around its images: images are blocks in the editor, so text before and
 * after an image becomes paragraphs of its own.
 */
function paragraphs(children: readonly Md.PhrasingContent[], ctx: ReadContext): DocNode[] {
  const result: DocNode[] = [];
  let run: Md.PhrasingContent[] = [];
  const flush = () => {
    const content = trimBreaks(inline(run, [], ctx));
    if (content.length > 0) result.push({ type: "paragraph", content });
    run = [];
  };
  for (const child of children) {
    const image = imageBlock(child, ctx);
    if (image) {
      flush();
      result.push(image);
    } else {
      run.push(child);
    }
  }
  flush();
  return result;
}

/** Line breaks left at the edges where a paragraph was split around an image. */
function trimBreaks(content: DocNode[]): DocNode[] {
  let start = 0;
  let end = content.length;
  while (start < end && content[start]?.type === "hardBreak") start++;
  while (end > start && content[end - 1]?.type === "hardBreak") end--;
  return content.slice(start, end);
}

function imageBlock(node: Md.PhrasingContent, ctx: ReadContext): DocNode | null {
  let url: string | null = null;
  let alt = "";
  let title: string | null | undefined = null;
  if (node.type === "image") {
    url = node.url;
    alt = node.alt ?? "";
    title = node.title;
  } else if (node.type === "imageReference") {
    const definition = ctx.definitions.get(node.identifier);
    if (!definition) return null;
    url = definition.url;
    alt = node.alt ?? "";
    title = definition.title;
  } else {
    return null;
  }
  const src = safeImageSrc(url);
  if (!src) return null;
  const caption = title?.trim() ?? "";
  return { type: "image", attrs: { src, alt: alt || null, ...(caption ? { caption } : {}) } };
}

function blockquote(node: Md.Blockquote, ctx: ReadContext): DocNode {
  const [first, ...rest] = node.children;
  const lead = first?.type === "paragraph" ? first.children[0] : undefined;
  const marker = lead?.type === "text" ? ALERT_MARKER.exec(lead.value) : null;
  if (!first || first.type !== "paragraph" || !lead || lead.type !== "text" || !marker) {
    return { type: "blockquote", content: nonEmpty(blocks(node.children, ctx)) };
  }
  const name = (marker[1] ?? "").toUpperCase();
  const alert: Alert = isAlert(name) ? name : "NOTE";
  // The marker's own line goes; the rest of that paragraph stays.
  const remainder: Md.PhrasingContent[] = [
    { ...lead, value: lead.value.slice(marker[0].length) },
    ...first.children.slice(1),
  ];
  const content = [...paragraphs(remainder, ctx), ...blocks(rest, ctx)];
  return { type: "callout", attrs: { ...ALERTS[alert] }, content: nonEmpty(content) };
}

function list(node: Md.List, ctx: ReadContext): DocNode {
  const tasks =
    node.children.length > 0 && node.children.every((item) => typeof item.checked === "boolean");
  const items = node.children.map((item) => {
    const content = blocks(item.children, ctx);
    // A list item starts with a paragraph in the editor.
    if (content[0]?.type !== "paragraph") content.unshift({ type: "paragraph" });
    return tasks
      ? { type: "taskItem", attrs: { checked: item.checked === true }, content }
      : { type: "listItem", content };
  });
  if (tasks) return { type: "taskList", content: items };
  if (!node.ordered) return { type: "bulletList", content: items };
  const start = node.start ?? 1;
  return { type: "orderedList", ...(start !== 1 ? { attrs: { start } } : {}), content: items };
}

function table(node: Md.Table, ctx: ReadContext): DocNode {
  return {
    type: "table",
    content: node.children.map((row, index) => ({
      type: "tableRow",
      content: row.children.map((cell) => {
        const content = inline(cell.children, [], ctx);
        return {
          type: index === 0 ? "tableHeader" : "tableCell",
          content: [{ type: "paragraph", ...(content.length ? { content } : {}) }],
        };
      }),
    })),
  };
}

/** Inline content under `marks` (outermost first). */
function inline(nodes: readonly Md.PhrasingContent[], marks: Mark[], ctx: ReadContext): DocNode[] {
  return nodes.flatMap((node) => inlineNode(node, marks, ctx));
}

function text(value: string, marks: Mark[]): DocNode[] {
  if (!value) return [];
  return [{ type: "text", text: value, ...(marks.length ? { marks } : {}) }];
}

/**
 * A post reference written as `[[id]]` (the id pattern of `@blog/content`, which this package
 * cannot import). References take no marks in the editor.
 */
const POST_REF_TEXT = /\[\[([a-z0-9]{6,32})\]\]/g;

/** Text with its `[[id]]` references as reference nodes. */
function textWithRefs(value: string, marks: Mark[]): DocNode[] {
  const out: DocNode[] = [];
  let last = 0;
  for (const match of value.matchAll(POST_REF_TEXT)) {
    out.push(...text(value.slice(last, match.index), marks));
    out.push({ type: POST_REF, attrs: { id: match[1] } });
    last = match.index + match[0].length;
  }
  out.push(...text(value.slice(last), marks));
  return out;
}

function withMark(marks: Mark[], mark: Mark): Mark[] {
  return marks.some((m) => m.type === mark.type) ? marks : [...marks, mark];
}

function inlineNode(node: Md.PhrasingContent, marks: Mark[], ctx: ReadContext): DocNode[] {
  switch (node.type) {
    case "text":
      return textWithRefs(node.value, marks);
    case "strong":
      return inline(node.children, withMark(marks, { type: "bold" }), ctx);
    case "emphasis":
      return inline(node.children, withMark(marks, { type: "italic" }), ctx);
    case "delete":
      return inline(node.children, withMark(marks, { type: "strike" }), ctx);
    case "inlineCode":
      // Code takes no other marks in the editor.
      return text(node.value, [{ type: "code" }]);
    case "link":
      return link(node.url, node.children, marks, ctx);
    case "linkReference": {
      const definition = ctx.definitions.get(node.identifier);
      if (definition) return link(definition.url, node.children, marks, ctx);
      return text(`[${plain(node.children)}]`, marks);
    }
    case "image":
    case "imageReference":
      // Inside a link or emphasis an image cannot be a block: its description stays.
      return text(node.alt ?? "", marks);
    case "break":
      return [{ type: "hardBreak" }];
    case "inlineMath":
      return isInlineMath(node, ctx.source)
        ? [{ type: "inlineMath", attrs: { latex: node.value } }]
        : text(sourceOf(node, ctx.source), marks);
    case "html":
      return text(node.value, marks);
    case "footnoteReference":
      return text(`[^${node.label ?? node.identifier}]`, marks);
    default:
      return [];
  }
}

function link(
  url: string,
  children: readonly Md.PhrasingContent[],
  marks: Mark[],
  ctx: ReadContext,
): DocNode[] {
  const href = safeHref(url);
  const inner = href ? withMark(marks, { type: "link", attrs: { href } }) : marks;
  return inline(children, inner, ctx);
}

/**
 * Whether `$…$` is really math. micromark takes any two dollars, so prose about prices ("costs $5
 * and $6") would turn into math; the rule pandoc uses tells them apart: no space just inside the
 * dollars, and no digit right after the closing one.
 */
function isInlineMath(node: InlineMath, source: string): boolean {
  if (/^\s|\s$/.test(node.value)) return false;
  const after = source.charAt(node.position?.end.offset ?? -1);
  return !/[0-9]/.test(after);
}

/** The Markdown a node was written as. */
function sourceOf(node: Md.Node, source: string): string {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  return start === undefined || end === undefined ? "" : source.slice(start, end);
}

/** The text of phrasing content, for things kept as text. */
function plain(nodes: readonly Md.PhrasingContent[]): string {
  return nodes
    .map((node) => {
      if ("value" in node) return node.value;
      if ("children" in node) return plain(node.children);
      return "";
    })
    .join("");
}

// --- document → Markdown --------------------------------------------------------------------

export interface MarkdownResult {
  readonly markdown: string;
  /** What the Markdown could not keep, for the author or agent: "文字颜色 3 处". */
  readonly losses: readonly string[];
}

/** What Markdown has no way to say, counted while writing it. */
class Losses {
  private readonly counts = new Map<string, number>();

  add(what: string): void {
    this.counts.set(what, (this.counts.get(what) ?? 0) + 1);
  }

  list(): string[] {
    return [...this.counts].map(([what, count]) => `${what} ${count} 处`);
  }
}

/** A referenced post as an exported file shows it; `href` null: not on the site. */
export interface ExportedReference {
  readonly title: string;
  readonly href: string | null;
}

/**
 * How a document is written as a file that leaves the studio (`exportMarkdown`). Unlike the
 * agents' Markdown it is not read back: what Markdown cannot say is written the closest way
 * instead of being left out, and references become links.
 */
export interface ExportOptions {
  /**
   * Inline HTML for what Markdown has no syntax for: underline, highlight, image width, tables
   * with merged cells or more than one paragraph in a cell. False: plain Markdown, which keeps
   * their content without the styling.
   */
  readonly html: boolean;
  /** A referenced post; null when there is no such post. */
  readonly resolvePost: (id: string) => ExportedReference | null;
  /** The site's origin: links to its own pages (`/posts/…`) become absolute. */
  readonly siteUrl: string;
}

/** What the site shows for a reference to a post that does not exist. */
const UNAVAILABLE_POST = "文章不可用";

interface WriteContext {
  readonly losses: Losses;
  /** Writing a file to export; null: writing for agents, to be read back. */
  readonly exporting: ExportOptions | null;
}

/** The document as Markdown for agents: reading it back gives the same document, less `losses`. */
export function docToMarkdown(doc: Doc): MarkdownResult {
  const ctx: WriteContext = { losses: new Losses(), exporting: null };
  return { markdown: write(doc, ctx), losses: ctx.losses.list() };
}

/** The document as a Markdown file to keep or use elsewhere (see `ExportOptions`). */
export function exportMarkdown(doc: Doc, options: ExportOptions): string {
  return write(doc, { losses: new Losses(), exporting: options });
}

function write(doc: Doc, ctx: WriteContext): string {
  const root: Md.Root = { type: "root", children: toBlocks(doc.content ?? [], ctx) };
  return toMarkdown(root, {
    extensions: [gfmToMarkdown({ stringLength: displayWidth }), mathToMarkdown()],
    bullet: "-",
    emphasis: "*",
    strong: "*",
    rule: "-",
    fence: "`",
    listItemIndent: "one",
  });
}

/**
 * Columns text takes in a monospace font, so table columns line up: East Asian wide characters
 * and emoji take two, combining marks and joiners none.
 */
function displayWidth(value: string): number {
  let width = 0;
  for (const char of value) {
    if (ZERO_WIDTH.test(char)) continue;
    width += WIDE.test(char) ? 2 : 1;
  }
  return width;
}

const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}/u;
const ZERO_WIDTH = /\p{Mn}|\u200d|\ufe0f/u;

/**
 * Phrasing without whitespace at its edges: Markdown drops it there, so it would be written as
 * character references (`&#x20;`).
 */
function trimmed(nodes: Md.PhrasingContent[]): Md.PhrasingContent[] {
  const result = [...nodes];
  const first = result[0];
  if (first?.type === "text") result[0] = { ...first, value: first.value.trimStart() };
  const last = result.at(-1);
  if (last?.type === "text") result[result.length - 1] = { ...last, value: last.value.trimEnd() };
  return result.filter((node) => node.type !== "text" || node.value !== "");
}

/** A link target as written: in an exported file, the site's own paths become absolute. */
function linkTarget(href: string, ctx: WriteContext): string {
  return ctx.exporting && href.startsWith("/") ? new URL(href, ctx.exporting.siteUrl).href : href;
}

function toBlocks(nodes: readonly DocNode[], ctx: WriteContext): Md.BlockContent[] {
  return nodes.flatMap((node) => toBlock(node, ctx));
}

function attr(node: DocNode, name: string): unknown {
  return node.attrs?.[name];
}

function stringAttr(node: DocNode, name: string): string {
  const value = attr(node, name);
  return typeof value === "string" ? value : "";
}

function textOf(node: DocNode): string {
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(textOf).join("");
}

function toBlock(node: DocNode, ctx: WriteContext): Md.BlockContent[] {
  const children = node.content ?? [];
  switch (node.type) {
    case "paragraph": {
      const phrasing = trimmed(toPhrasing(children, ctx));
      return phrasing.length > 0 ? [{ type: "paragraph", children: phrasing }] : [];
    }
    case "heading": {
      const level = Number(attr(node, "level"));
      const depth: Md.Heading["depth"] = level === 1 ? 1 : level === 3 ? 3 : 2;
      return [{ type: "heading", depth, children: trimmed(toPhrasing(children, ctx)) }];
    }
    case "blockquote":
      return [{ type: "blockquote", children: toBlocks(children, ctx) }];
    case "callout":
      return [callout(node, ctx)];
    case "bulletList":
    case "orderedList":
    case "taskList": {
      const start = Number(attr(node, "start"));
      return [
        {
          type: "list",
          ordered: node.type === "orderedList",
          start: node.type === "orderedList" && start > 0 ? start : null,
          spread: false,
          children: children.map((item) => ({
            type: "listItem",
            spread: false,
            checked: node.type === "taskList" ? attr(item, "checked") === true : null,
            children: toBlocks(item.content ?? [], ctx),
          })),
        },
      ];
    }
    case "codeBlock": {
      const language = stringAttr(node, "language");
      return [
        {
          type: "code",
          lang: language && language !== "plaintext" ? language : null,
          value: textOf(node),
        },
      ];
    }
    case "mermaid":
      return [{ type: "code", lang: "mermaid", value: stringAttr(node, "code") }];
    case "blockMath":
      return [{ type: "math", value: stringAttr(node, "latex") }];
    case "horizontalRule":
      return [{ type: "thematicBreak" }];
    case "image":
      return image(node, ctx);
    case "table":
      return [toTable(node, ctx)];
    default:
      // A block Markdown has no name for: its content still says something.
      ctx.losses.add("不支持的块");
      return toBlocks(children, ctx);
  }
}

function callout(node: DocNode, ctx: WriteContext): Md.Blockquote {
  const color = stringAttr(node, "color");
  const alert = isBlockColor(color) ? ALERT_OF_COLOR[color] : "NOTE";
  const canonical = ALERTS[alert];
  const emoji = stringAttr(node, "emoji");
  if (color !== canonical.color || emoji !== canonical.emoji) {
    ctx.losses.add("提示块的颜色或图标");
  }
  // The marker is raw text: escaped, as plain text would be, GitHub would not see an alert.
  const marker: Md.Html = { type: "html", value: `[!${alert}]` };
  // An exported file keeps an icon of its own as text; the color goes with the alert.
  const icon: Md.PhrasingContent[] =
    ctx.exporting && emoji && emoji !== canonical.emoji
      ? [{ type: "text", value: `${emoji} ` }]
      : [];
  const [first, ...rest] = toBlocks(node.content ?? [], ctx);
  if (first?.type === "paragraph") {
    const lead: Md.Paragraph = {
      type: "paragraph",
      children: [marker, { type: "text", value: "\n" }, ...icon, ...first.children],
    };
    return { type: "blockquote", children: [lead, ...rest] };
  }
  const markerLine: Md.Paragraph = {
    type: "paragraph",
    children: icon.length > 0 ? [marker, { type: "text", value: "\n" }, ...icon] : [marker],
  };
  return { type: "blockquote", children: [markerLine, ...(first ? [first] : []), ...rest] };
}

function image(node: DocNode, ctx: WriteContext): Md.BlockContent[] {
  const url = stringAttr(node, "src");
  if (!url) return [];
  if (attr(node, "size") != null || attr(node, "ratio") != null) ctx.losses.add("图片的尺寸或裁剪");
  const caption = stringAttr(node, "caption").trim();
  const alt = stringAttr(node, "alt");
  if (!ctx.exporting) {
    const picture: Md.Image = { type: "image", url, alt: alt || null, title: caption || null };
    return [{ type: "paragraph", children: [picture] }];
  }
  // Exported: the caption is a line under the image, as the site shows it; a crop is lost.
  const size = parseImageSize(attr(node, "size"));
  const picture: Md.BlockContent =
    ctx.exporting.html && size
      ? {
          type: "html",
          value: `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt || caption)}" width="${size}%">`,
        }
      : { type: "paragraph", children: [{ type: "image", url, alt: alt || caption || null }] };
  const captionLine: Md.Paragraph[] = caption
    ? [
        {
          type: "paragraph",
          children: [{ type: "emphasis", children: [{ type: "text", value: caption }] }],
        },
      ]
    : [];
  return [picture, ...captionLine];
}

function toTable(node: DocNode, ctx: WriteContext): Md.BlockContent {
  if (ctx.exporting && !isSimpleTable(node)) {
    return ctx.exporting.html
      ? { type: "html", value: tableHtml(node, ctx) }
      : gridTable(node, ctx);
  }
  const rows = node.content ?? [];
  if (rows[0]?.content?.some((cell) => cell.type !== "tableHeader")) {
    ctx.losses.add("没有表头的表格");
  }
  return {
    type: "table",
    align: null,
    children: rows.map((row) => ({
      type: "tableRow",
      children: (row.content ?? []).map((cell) => ({
        type: "tableCell",
        children: cellPhrasing(cell, ctx),
      })),
    })),
  };
}

/** A table cell holds one line in GFM: several paragraphs are joined, anything else is lost. */
function cellPhrasing(cell: DocNode, ctx: WriteContext): Md.PhrasingContent[] {
  const content = cell.content ?? [];
  const merged = Number(attr(cell, "colspan") ?? 1) > 1 || Number(attr(cell, "rowspan") ?? 1) > 1;
  if (merged || content.length > 1 || content.some((block) => block.type !== "paragraph")) {
    ctx.losses.add("表格单元格里的多段内容或合并单元格");
  }
  const gap: Md.Text = { type: "text", value: " " };
  return content.flatMap((block, index) => [
    ...(index > 0 ? [gap] : []),
    ...toPhrasing(block.type === "paragraph" ? (block.content ?? []) : [], ctx),
  ]);
}

function span(cell: DocNode, name: "colspan" | "rowspan"): number {
  const value = Number(attr(cell, name) ?? 1);
  return Number.isInteger(value) && value > 1 ? value : 1;
}

/** No merged cells and at most one paragraph in each: GFM can write it as it is. */
function isSimpleTable(table: DocNode): boolean {
  return (table.content ?? []).every((row) =>
    (row.content ?? []).every((cell) => {
      const content = cell.content ?? [];
      return (
        span(cell, "colspan") === 1 &&
        span(cell, "rowspan") === 1 &&
        content.length <= 1 &&
        content.every((block) => block.type === "paragraph")
      );
    }),
  );
}

/**
 * An exported table GFM cannot hold, in plain Markdown: merged cells are spread back over the
 * grid (their content in the first, the rest empty) and each cell's blocks become one line.
 */
function gridTable(table: DocNode, ctx: WriteContext): Md.Table {
  const rows = table.content ?? [];
  const grid: (DocNode | null)[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let column = 0;
    for (const cell of row.content ?? []) {
      while (grid[r]?.[column] !== undefined) column++;
      const width = span(cell, "colspan");
      for (let dr = 0; dr < span(cell, "rowspan"); dr++) {
        const target = grid[r + dr];
        if (!target) break;
        for (let dc = 0; dc < width; dc++) target[column + dc] = dr === 0 && dc === 0 ? cell : null;
      }
      column += width;
    }
  });
  const columns = Math.max(0, ...grid.map((row) => row.length));
  return {
    type: "table",
    align: null,
    children: grid.map((row) => ({
      type: "tableRow",
      children: Array.from({ length: columns }, (_, column) => {
        const cell = row[column];
        return { type: "tableCell", children: cell ? cellLine(cell, ctx) : [] };
      }),
    })),
  };
}

/** A cell's blocks on one line: paragraphs keep their marks, other blocks their text. */
function cellLine(cell: DocNode, ctx: WriteContext): Md.PhrasingContent[] {
  const gap: Md.Text = { type: "text", value: " " };
  return (cell.content ?? []).flatMap((block, index) => [
    ...(index > 0 ? [gap] : []),
    ...(block.type === "paragraph" || block.type === "heading"
      ? toPhrasing(block.content ?? [], ctx)
      : [{ type: "text", value: blockText(block) } satisfies Md.Text]),
  ]);
}

/** A block's text, its child blocks separated by spaces. */
function blockText(node: DocNode): string {
  const children = node.content ?? [];
  if (node.type === "codeBlock" || children.every((child) => child.type === "text")) {
    return textOf(node).replace(/\s*\n\s*/g, " ");
  }
  return children.map(blockText).filter(Boolean).join(" ");
}

/**
 * An exported table GFM cannot hold, as HTML: merged cells keep their spans and each block in a
 * cell is written as HTML (Markdown inside an HTML block is not read). One line per row: a blank
 * line would end the HTML block.
 */
function tableHtml(table: DocNode, ctx: WriteContext): string {
  const rows = (table.content ?? []).map((row) => {
    const cells = (row.content ?? []).map((cell) => {
      const tag = cell.type === "tableHeader" ? "th" : "td";
      const colspan = span(cell, "colspan");
      const rowspan = span(cell, "rowspan");
      const align = stringAttr(cell, "align");
      const attrs = [
        colspan > 1 ? ` colspan="${colspan}"` : "",
        rowspan > 1 ? ` rowspan="${rowspan}"` : "",
        ["left", "center", "right"].includes(align) ? ` align="${align}"` : "",
      ].join("");
      const content = (cell.content ?? []).map((block) => blockHtml(block, ctx)).join("<br>");
      return `<${tag}${attrs}>${content}</${tag}>`;
    });
    return `<tr>${cells.join("")}</tr>`;
  });
  return ["<table>", ...rows, "</table>"].join("\n");
}

function blockHtml(node: DocNode, ctx: WriteContext): string {
  const children = node.content ?? [];
  switch (node.type) {
    case "paragraph":
    case "heading":
      return inlineHtml(children, ctx);
    case "bulletList":
    case "taskList":
    case "orderedList": {
      const tag = node.type === "orderedList" ? "ol" : "ul";
      const items = children.map((item) => {
        const box = node.type === "taskList" ? (attr(item, "checked") === true ? "☑ " : "☐ ") : "";
        const content = (item.content ?? []).map((block) => blockHtml(block, ctx)).join("<br>");
        return `<li>${box}${content}</li>`;
      });
      return `<${tag}>${items.join("")}</${tag}>`;
    }
    case "codeBlock":
      return `<code>${lines(textOf(node))}</code>`;
    case "mermaid":
      return `<code>${lines(stringAttr(node, "code"))}</code>`;
    case "blockMath":
      return lines(`$$${stringAttr(node, "latex")}$$`);
    case "image": {
      const src = stringAttr(node, "src");
      return src
        ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(stringAttr(node, "alt"))}">`
        : "";
    }
    default:
      return escapeHtml(blockText(node));
  }
}

/** Escaped text with its line breaks as `<br>`. */
function lines(text: string): string {
  return escapeHtml(text).replaceAll("\n", "<br>");
}

/** Inline HTML tags for marks, innermost first; links wrap outside them. */
const HTML_MARKS: readonly (readonly [string, string])[] = [
  ["code", "code"],
  ["strike", "del"],
  ["italic", "em"],
  ["bold", "strong"],
  ["underline", "u"],
  ["highlight", "mark"],
];

function inlineHtml(nodes: readonly DocNode[], ctx: WriteContext): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text": {
          const marks = node.marks ?? [];
          let html = escapeHtml(node.text ?? "");
          for (const [mark, tag] of HTML_MARKS) {
            if (marks.some((m) => m.type === mark)) html = `<${tag}>${html}</${tag}>`;
          }
          const href = safeHref(marks.find((m) => m.type === "link")?.attrs?.href);
          return href ? `<a href="${escapeHtml(linkTarget(href, ctx))}">${html}</a>` : html;
        }
        case "hardBreak":
          return "<br>";
        case "inlineMath":
          return escapeHtml(`$${stringAttr(node, "latex")}$`);
        case POST_REF: {
          const ref = exportedReference(node, ctx);
          const title = escapeHtml(ref.title);
          return ref.href ? `<a href="${escapeHtml(ref.href)}">${title}</a>` : title;
        }
        default:
          return inlineHtml(node.content ?? [], ctx);
      }
    })
    .join("");
}

/** What an exported reference shows and links to. */
function exportedReference(node: DocNode, ctx: WriteContext): ExportedReference {
  return (
    ctx.exporting?.resolvePost(stringAttr(node, "id")) ?? { title: UNAVAILABLE_POST, href: null }
  );
}

// Inline content: marks become nested emphasis, grouped so neighbours share their wrappers
// (`**a *b***`, not `**a*****b***`).

/** Mark order, outermost first. Underline and highlight wrap only in an HTML export. */
const MARK_ORDER = ["link", "bold", "italic", "strike", "underline", "highlight"] as const;
type WrappingMark = (typeof MARK_ORDER)[number];

interface Leaf {
  /** The value of each wrapping mark it has: the href for a link, "" for the others. */
  readonly wrap: ReadonlyMap<WrappingMark, string>;
  readonly node: Md.PhrasingContent;
}

const NO_WRAP: ReadonlyMap<WrappingMark, string> = new Map();

function toPhrasing(nodes: readonly DocNode[], ctx: WriteContext): Md.PhrasingContent[] {
  return group(
    nodes.flatMap((node) => leaves(node, ctx)),
    0,
  );
}

function leaves(node: DocNode, ctx: WriteContext): Leaf[] {
  switch (node.type) {
    case "text": {
      const value = node.text ?? "";
      if (!value) return [];
      const wrap = new Map<WrappingMark, string>();
      let code = false;
      for (const mark of node.marks ?? []) {
        if (mark.type === "code") code = true;
        else if (mark.type === "link") {
          const href = safeHref(mark.attrs?.href);
          if (href) wrap.set("link", linkTarget(href, ctx));
        } else if (mark.type === "bold" || mark.type === "italic" || mark.type === "strike") {
          wrap.set(mark.type, "");
        } else if (mark.type === "textColor") ctx.losses.add("文字颜色");
        else if (mark.type === "highlight" || mark.type === "underline") {
          if (ctx.exporting?.html) wrap.set(mark.type, "");
          else ctx.losses.add(mark.type === "highlight" ? "高亮" : "下划线");
        }
      }
      const leaf: Md.PhrasingContent = code
        ? { type: "inlineCode", value }
        : { type: "text", value };
      return [{ wrap, node: leaf }];
    }
    case "hardBreak":
      return [{ wrap: NO_WRAP, node: { type: "break" } }];
    case "inlineMath":
      return [{ wrap: NO_WRAP, node: { type: "inlineMath", value: stringAttr(node, "latex") } }];
    case POST_REF: {
      if (ctx.exporting) {
        const ref = exportedReference(node, ctx);
        const title: Md.Text = { type: "text", value: ref.title };
        const shown: Md.PhrasingContent = ref.href
          ? { type: "link", url: ref.href, children: [title] }
          : title;
        return [{ wrap: NO_WRAP, node: shown }];
      }
      // Raw, so the brackets are not escaped; reading it back makes the same reference.
      return [{ wrap: NO_WRAP, node: { type: "html", value: `[[${stringAttr(node, "id")}]]` } }];
    }
    default:
      return (node.content ?? []).flatMap((child) => leaves(child, ctx));
  }
}

/** Nests runs of leaves that share the mark at `depth` (and below) into one wrapper each. */
function group(items: readonly Leaf[], depth: number): Md.PhrasingContent[] {
  const mark = MARK_ORDER[depth];
  if (!mark) return items.map((item) => item.node);
  const result: Md.PhrasingContent[] = [];
  let start = 0;
  while (start < items.length) {
    const key = items[start]?.wrap.get(mark);
    let end = start + 1;
    while (end < items.length && items[end]?.wrap.get(mark) === key) end++;
    const inner = group(items.slice(start, end), depth + 1);
    result.push(...(key === undefined ? inner : wrapIn(mark, key, inner)));
    start = end;
  }
  return result;
}

function wrapIn(
  mark: WrappingMark,
  value: string,
  children: Md.PhrasingContent[],
): Md.PhrasingContent[] {
  switch (mark) {
    case "link":
      return [{ type: "link", url: value, title: null, children }];
    case "bold":
      return [{ type: "strong", children }];
    case "italic":
      return [{ type: "emphasis", children }];
    case "strike":
      return [{ type: "delete", children }];
    case "underline":
      return htmlWrap("u", children);
    case "highlight":
      return htmlWrap("mark", children);
  }
}

function htmlWrap(tag: string, children: Md.PhrasingContent[]): Md.PhrasingContent[] {
  return [{ type: "html", value: `<${tag}>` }, ...children, { type: "html", value: `</${tag}>` }];
}
