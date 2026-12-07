/**
 * Renderer: Tiptap JSON to HTML. Used by the site at build time and by the studio preview, so
 * both show the same markup (classes and data attributes styled by `@blog/styles/content.css`).
 * Unknown nodes render their children; unknown marks are dropped; every string is escaped and
 * every URL checked. Interactive parts (copy buttons, zoom) are plain markup that a page script
 * enhances; without the script the content still reads correctly.
 */
import { renderMermaidSVG } from "beautiful-mermaid";
import katex from "katex";
import { LruCache } from "./cache";
import {
  type CodeLanguage,
  DEFAULT_CALLOUT,
  isBlockColor,
  isCodeLanguage,
  parseImageRatio,
  parseImageSize,
} from "./constants";
import { highlightCode } from "./highlight";
import { escapeHtml } from "./html";
import { POST_REF } from "./refs";
import { countWords, headingSlug, type PostTitle, plainText, readingMinutes } from "./text";
import { parseThumbHash, thumbHashDataUrl } from "./thumbhash";
import type { Doc, DocNode, TocEntry } from "./types";

export interface RenderedDocument {
  html: string;
  toc: TocEntry[];
  text: string;
  wordCount: number;
  readingMinutes: number;
}

/** Text the renderer puts into the markup; pages pass their own locale's strings. */
export interface RenderLabels {
  copy: string;
  diagramSource: string;
  /** Shown instead of a reference to a post that is missing or not published. */
  unavailablePost: string;
}

/** Where a referenced post is and what it is called; null when it is not available. */
export type ResolvePost = (id: string) => { title: string; href: string } | null;

export interface RenderOptions {
  labels?: RenderLabels;
  /** Resolves post references; without it every reference renders as unavailable. */
  resolvePost?: ResolvePost;
}

const DEFAULT_LABELS: RenderLabels = {
  copy: "Copy",
  diagramSource: "Source",
  unavailablePost: "Unavailable post",
};

/**
 * Diagram colors are token references (the `--tk-*` values of `@blog/styles/theme.css`), so one
 * SVG follows every theme, including one scoped to a preview box.
 */
const MERMAID_COLORS = {
  bg: "var(--tk-canvas)",
  fg: "var(--tk-fg)",
  line: "var(--tk-fg-faint)",
  accent: "var(--tk-accent)",
  muted: "var(--tk-fg-muted)",
  surface: "var(--tk-surface)",
  border: "var(--tk-border-strong)",
};

/**
 * The expensive parts of a render, which do not depend on the locale or the labels: typeset math
 * and diagram SVGs (highlighted code is cached in `highlight.ts`). A post is rendered once per
 * locale and once for the feed, and the studio previews the same blocks again and again.
 * Bounded, as the studio runs for long.
 */
const CACHED_BLOCKS = 2000;
const typeset = new LruCache<string>(CACHED_BLOCKS);
const diagrams = new LruCache<string | null>(CACHED_BLOCKS);
const thumbHashes = new LruCache<string | null>(CACHED_BLOCKS);

function renderThumbHash(value: unknown): string | null {
  const hash = parseThumbHash(value);
  if (!hash) return null;
  return thumbHashes.get(hash, () => thumbHashDataUrl(hash));
}

// --- escaping and URLs -------------------------------------------------------------------------

/** Links may point to http(s), mail, the same site, or an anchor. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (/^(https?:|mailto:)/i.test(href)) return href;
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  if (href.startsWith("#")) return href;
  return null;
}

/** Images come from object storage over http(s). */
export function safeImageSrc(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const src = value.trim();
  return /^https?:\/\//i.test(src) ? src : null;
}

/** Saved Mermaid output was produced in the author's browser; drop anything that could run script. */
export function sanitizeSvg(svg: unknown): string | null {
  if (typeof svg !== "string" || !svg.trimStart().startsWith("<svg")) return null;
  return svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, "$1#");
}

function attr(name: string, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  return ` ${name}="${escapeHtml(String(value))}"`;
}

function positiveInt(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// --- rendering -----------------------------------------------------------------------------------

interface Context {
  /** Highlighted code blocks by language and source (`codeKey`). */
  code: ReadonlyMap<string, string>;
  labels: RenderLabels;
  toc: TocEntry[];
  usedIds: Map<string, number>;
  resolvePost: ResolvePost;
  postTitle: PostTitle;
}

function renderMarks(node: DocNode, inner: string): string {
  let html = inner;
  for (const mark of node.marks ?? []) {
    const attrs = mark.attrs ?? {};
    switch (mark.type) {
      case "bold":
        html = `<strong>${html}</strong>`;
        break;
      case "italic":
        html = `<em>${html}</em>`;
        break;
      case "strike":
        html = `<s>${html}</s>`;
        break;
      case "underline":
        html = `<u>${html}</u>`;
        break;
      case "code":
        html = `<code>${html}</code>`;
        break;
      case "link": {
        const href = safeHref(attrs.href);
        if (!href) break;
        const external = /^https?:/i.test(href);
        html = `<a${attr("href", href)}${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${html}</a>`;
        break;
      }
      case "highlight":
        if (isBlockColor(attrs.color))
          html = `<mark${attr("data-color", attrs.color)}>${html}</mark>`;
        break;
      case "textColor":
        if (isBlockColor(attrs.color)) {
          html = `<span${attr("data-text-color", attrs.color)}>${html}</span>`;
        }
        break;
    }
  }
  return html;
}

function renderChildren(node: DocNode, ctx: Context): string {
  return (node.content ?? []).map((child) => renderNode(child, ctx)).join("");
}

function codeKey(language: CodeLanguage, code: string): string {
  return `${language}\u0000${code}`;
}

/** A `<pre>` of code highlighted before the walk (see `renderDocument`), or escaped plain text. */
function highlight(code: string, language: CodeLanguage, ctx: Context): string {
  const html = ctx.code.get(codeKey(language, code)) ?? escapeHtml(code);
  return `<pre><code>${html}</code></pre>`;
}

function renderCode(code: string, language: unknown, ctx: Context): string {
  const name = codeLanguage(language);
  const header = `<div class="code-header"><span class="code-language">${name}</span><button type="button" class="code-copy" data-copy${attr("aria-label", ctx.labels.copy)}${attr("title", ctx.labels.copy)}></button></div>`;
  return `<figure class="code-block"${attr("data-language", name)}>${header}${highlight(code, name, ctx)}</figure>`;
}

function renderMath(latex: unknown, displayMode: boolean): string {
  const source = typeof latex === "string" ? latex : "";
  const html = typeset.get(`${displayMode ? "block" : "inline"}\u0000${source}`, () =>
    katex.renderToString(source, { displayMode, throwOnError: false, output: "html" }),
  );
  return displayMode
    ? `<div class="math-block">${html}</div>`
    : `<span class="math-inline">${html}</span>`;
}

/** Renders with beautiful-mermaid; returns null for diagram types or syntax it cannot handle. */
export function renderMermaid(code: string): string | null {
  if (!code.trim()) return null;
  return diagrams.get(code.trim(), () => drawMermaid(code));
}

function drawMermaid(code: string): string | null {
  try {
    const svg = renderMermaidSVG(code.trim(), {
      ...MERMAID_COLORS,
      font: "inherit",
      transparent: true,
    });
    return sanitizeSvg(svg);
  } catch {
    return null;
  }
}

function renderDiagram(attrs: Record<string, unknown>, ctx: Context): string {
  const code = typeof attrs.code === "string" ? attrs.code : "";
  const source = `<details class="mermaid-source"><summary>${escapeHtml(ctx.labels.diagramSource)}</summary>${highlight(code, "plaintext", ctx)}</details>`;
  const svg = renderMermaid(code);
  if (svg) {
    return `<figure class="mermaid"><div class="zoomable" data-zoom>${svg}</div>${source}</figure>`;
  }
  // Fallback: the SVGs the editor saved with official Mermaid (light and dark).
  const light = sanitizeSvg(attrs.svgLight);
  const dark = sanitizeSvg(attrs.svgDark);
  if (light) {
    return `<figure class="mermaid" data-saved><div class="zoomable" data-zoom><div class="mermaid-light">${light}</div><div class="mermaid-dark">${dark ?? light}</div></div>${source}</figure>`;
  }
  return renderCode(code, "plaintext", ctx);
}

function renderNode(node: DocNode, ctx: Context): string {
  const attrs = node.attrs ?? {};
  switch (node.type) {
    case "doc":
      return renderChildren(node, ctx);
    case "text":
      return renderMarks(node, escapeHtml(node.text ?? ""));
    case "paragraph":
      return `<p>${renderChildren(node, ctx)}</p>`;
    case "hardBreak":
      return "<br>";
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(attrs.level) || 2));
      const text = plainText(node, ctx.postTitle).trim();
      // An empty heading gets no anchor and stays out of the table of contents.
      if (!text) return `<h${level}>${renderChildren(node, ctx)}</h${level}>`;
      const base = headingSlug(text);
      const seen = ctx.usedIds.get(base) ?? 0;
      ctx.usedIds.set(base, seen + 1);
      const id = seen === 0 ? base : `${base}-${seen + 1}`;
      ctx.toc.push({ id, level, text });
      return `<h${level}${attr("id", id)}>${renderChildren(node, ctx)}</h${level}>`;
    }
    case "blockquote":
      return `<blockquote>${renderChildren(node, ctx)}</blockquote>`;
    case "bulletList":
      return `<ul>${renderChildren(node, ctx)}</ul>`;
    case "orderedList": {
      const start = positiveInt(attrs.start);
      return `<ol${start && start !== 1 ? attr("start", start) : ""}>${renderChildren(node, ctx)}</ol>`;
    }
    case "listItem":
      return `<li>${renderChildren(node, ctx)}</li>`;
    case "taskList":
      return `<ul class="task-list">${renderChildren(node, ctx)}</ul>`;
    case "taskItem": {
      const checked = attrs.checked === true;
      return `<li class="task-item"${attr("data-checked", String(checked))}><input type="checkbox" disabled${checked ? " checked" : ""}><div>${renderChildren(node, ctx)}</div></li>`;
    }
    case "horizontalRule":
      return "<hr>";
    case "codeBlock":
      return renderCode(plainText(node).replace(/\n$/, ""), attrs.language, ctx);
    case "image": {
      const src = safeImageSrc(attrs.src);
      if (!src) return "";
      const caption = typeof attrs.caption === "string" ? attrs.caption.trim() : "";
      const size = parseImageSize(attrs.size);
      const ratio = parseImageRatio(attrs.ratio);
      const placeholder = renderThumbHash(attrs.blur);
      const figureVars = [
        size ? `--img-width: ${size}%` : "",
        ratio ? `--img-ratio: ${ratio}` : "",
      ].filter(Boolean);
      const figureStyle = figureVars.length > 0 ? attr("style", figureVars.join("; ")) : "";
      const img = `<img${attr("src", src)}${attr("alt", String(attrs.alt ?? caption))}${attr("width", positiveInt(attrs.width))}${attr("height", positiveInt(attrs.height))} loading="lazy" decoding="async">`;
      const zoomableStyle = placeholder ? attr("style", `--img-lqip: url(${placeholder})`) : "";
      return `<figure class="image"${figureStyle}><div class="zoomable"${zoomableStyle} data-zoom>${img}</div>${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ""}</figure>`;
    }
    case "callout": {
      const color = isBlockColor(attrs.color) ? attrs.color : DEFAULT_CALLOUT.color;
      const emoji = typeof attrs.emoji === "string" && attrs.emoji ? attrs.emoji : "";
      return `<div class="callout"${attr("data-color", color)}>${emoji ? `<span class="callout-emoji" aria-hidden="true">${escapeHtml(emoji)}</span>` : ""}<div class="callout-body">${renderChildren(node, ctx)}</div></div>`;
    }
    case "mermaid":
      return renderDiagram(attrs, ctx);
    case "blockMath":
      return renderMath(attrs.latex, true);
    case "inlineMath":
      return renderMath(attrs.latex, false);
    case POST_REF:
      return renderPostRef(attrs.id, ctx);
    case "table":
      return `<div class="table-wrap"><table><tbody>${renderChildren(node, ctx)}</tbody></table></div>`;
    case "tableRow":
      return `<tr>${renderChildren(node, ctx)}</tr>`;
    case "tableHeader":
    case "tableCell": {
      const tag = node.type === "tableHeader" ? "th" : "td";
      const colspan = positiveInt(attrs.colspan);
      const rowspan = positiveInt(attrs.rowspan);
      return `<${tag}${colspan && colspan > 1 ? attr("colspan", colspan) : ""}${rowspan && rowspan > 1 ? attr("rowspan", rowspan) : ""}>${renderChildren(node, ctx)}</${tag}>`;
    }
    default:
      return renderChildren(node, ctx);
  }
}

/** A referenced post with a safe link, or null: then it renders and reads as unavailable. */
function linkedPost(resolve: ResolvePost, id: string): { title: string; href: string } | null {
  const post = id ? resolve(id) : null;
  const href = post ? safeHref(post.href) : null;
  return post && href ? { title: post.title, href } : null;
}

/** A link titled with the referenced post's current title, or a muted "unavailable" note. */
function renderPostRef(value: unknown, ctx: Context): string {
  const id = typeof value === "string" ? value : "";
  const post = linkedPost(ctx.resolvePost, id);
  if (!post) {
    return `<span class="post-ref post-ref-missing"${attr("data-post-ref", id)}>${escapeHtml(ctx.labels.unavailablePost)}</span>`;
  }
  return `<a class="post-ref"${attr("href", post.href)}${attr("data-post-ref", id)}>${escapeHtml(post.title)}</a>`;
}

function codeLanguage(value: unknown): CodeLanguage {
  return isCodeLanguage(value) ? value : "plaintext";
}

/** Every code block's highlighted HTML, by language and source: highlighting is asynchronous. */
async function highlightBlocks(doc: Doc): Promise<Map<string, string>> {
  const blocks: { language: CodeLanguage; code: string }[] = [];
  const walk = (node: DocNode) => {
    if (node.type === "codeBlock") {
      blocks.push({
        language: codeLanguage(node.attrs?.language),
        code: plainText(node).replace(/\n$/, ""),
      });
      return;
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
  const entries = await Promise.all(
    blocks.map(
      async ({ language, code }) =>
        [codeKey(language, code), await highlightCode(code, language)] as const,
    ),
  );
  return new Map(entries);
}

export async function renderDocument(
  doc: Doc,
  options: RenderOptions = {},
): Promise<RenderedDocument> {
  const resolvePost: ResolvePost = options.resolvePost ?? (() => null);
  const ctx: Context = {
    code: await highlightBlocks(doc),
    resolvePost,
    postTitle: (id) => linkedPost(resolvePost, id)?.title ?? null,
    labels: options.labels ?? DEFAULT_LABELS,
    toc: [],
    usedIds: new Map(),
  };
  const html = renderNode(doc, ctx);
  const text = plainText(doc, ctx.postTitle).trim();
  return {
    html,
    toc: ctx.toc,
    text,
    wordCount: countWords(text),
    readingMinutes: readingMinutes(text),
  };
}
