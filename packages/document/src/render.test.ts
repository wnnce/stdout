import { describe, expect, test } from "bun:test";
import { renderDocument } from "./render";
import { safeHref, safeImageSrc } from "./urls";
import { encodeThumbHash } from "./thumbhash";
import type { Doc, DocNode } from "./types";

const text = (value: string, marks?: DocNode["marks"]): DocNode => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});
const p = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const doc = (...content: DocNode[]): Doc => ({ type: "doc", content });

async function html(...content: DocNode[]): Promise<string> {
  return (await renderDocument(doc(...content))).html;
}

describe("renderDocument", () => {
  test("escapes text and renders marks", async () => {
    expect(await html(p(text("<b>&"), text("bold", [{ type: "bold" }])))).toBe(
      "<p>&lt;b&gt;&amp;<strong>bold</strong></p>",
    );
    expect(
      await html(
        p(text("x", [{ type: "highlight", attrs: { color: "yellow" } }, { type: "italic" }])),
      ),
    ).toBe('<p><em><mark data-color="yellow">x</mark></em></p>');
  });

  test("drops unsafe links and colors", async () => {
    const out = await html(
      p(
        text("a", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
        text("b", [{ type: "highlight", attrs: { color: "url(x)" } }]),
      ),
    );
    expect(out).toBe("<p>ab</p>");
  });

  test("external links open in a new tab, internal ones do not", async () => {
    expect(await html(p(text("a", [{ type: "link", attrs: { href: "https://x.dev" } }])))).toBe(
      '<p><a href="https://x.dev" target="_blank" rel="noopener noreferrer">a</a></p>',
    );
    expect(await html(p(text("a", [{ type: "link", attrs: { href: "/posts/x" } }])))).toBe(
      '<p><a href="/posts/x">a</a></p>',
    );
  });

  test("headings get unique ids and fill the table of contents", async () => {
    const heading = (level: number, value: string): DocNode => ({
      type: "heading",
      attrs: { level },
      content: [text(value)],
    });
    const result = await renderDocument(
      doc(heading(2, "安装"), heading(3, "Step 1"), heading(2, "安装")),
    );
    expect(result.html).toBe(
      '<h2 id="安装">安装</h2><h3 id="step-1">Step 1</h3><h2 id="安装-2">安装</h2>',
    );
    expect(result.toc).toEqual([
      { id: "安装", level: 2, text: "安装" },
      { id: "step-1", level: 3, text: "Step 1" },
      { id: "安装-2", level: 2, text: "安装" },
    ]);
  });

  test("empty headings get no anchor and no table of contents entry", async () => {
    const result = await renderDocument(doc({ type: "heading", attrs: { level: 2 } }));
    expect(result.html).toBe("<h2></h2>");
    expect(result.toc).toEqual([]);
  });

  test("code blocks are highlighted for both themes", async () => {
    const out = await html({
      type: "codeBlock",
      attrs: { language: "typescript" },
      content: [text("const a = 1;")],
    });
    expect(out).toStartWith(
      '<figure class="code-block" data-language="typescript"><div class="code-header"><span class="code-language">typescript</span><button type="button" class="code-copy" data-copy aria-label="Copy" title="Copy"></button></div><pre><code><span class="shj-syn-kwd">const</span>',
    );
    expect(out).toEndWith("</code></pre></figure>");
  });

  test("code is escaped, inside tokens and out", async () => {
    const out = await html({
      type: "codeBlock",
      attrs: { language: "typescript" },
      content: [text('const s = "<script>&"; // </pre>')],
    });
    expect(out).toContain('<span class="shj-syn-str">"&lt;script&gt;&#38;"</span>');
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("</pre> ");
    expect(out.match(/<\/pre>/g)).toHaveLength(1);
  });

  test("languages without a grammar of their own borrow one or stay plain", async () => {
    const block = (language: string, code: string) =>
      html({ type: "codeBlock", attrs: { language }, content: [text(code)] });
    // TSX reads with the TypeScript grammar.
    expect(await block("tsx", "const a = 1;")).toContain('<span class="shj-syn-kwd">const</span>');
    // Kotlin has none: plain, escaped text under its own label.
    const kotlin = await block("kotlin", 'val s = "<x>"');
    expect(kotlin).toContain('data-language="kotlin"');
    expect(kotlin).toContain("<pre><code>val s = &quot;&lt;x&gt;&quot;</code></pre>");
  });

  test("labels are configurable", async () => {
    const result = await renderDocument(
      doc({ type: "codeBlock", attrs: { language: "go" }, content: [text("x := 1")] }),
      { labels: { copy: "复制", diagramSource: "源码", unavailablePost: "文章不可用" } },
    );
    expect(result.html).toContain('aria-label="复制"');
  });

  test("unknown code languages fall back to plain text", async () => {
    const out = await html({
      type: "codeBlock",
      attrs: { language: "<x>" },
      content: [text("<a>")],
    });
    expect(out).toContain('data-language="plaintext"');
    expect(out).toContain("&lt;a&gt;");
  });

  test("callouts, images, tasks and tables", async () => {
    expect(
      await html({
        type: "callout",
        attrs: { color: "red", emoji: "⚠️" },
        content: [p(text("x"))],
      }),
    ).toBe(
      '<div class="callout" data-color="red"><span class="callout-emoji" aria-hidden="true">⚠️</span><div class="callout-body"><p>x</p></div></div>',
    );
    expect(
      await html({
        type: "image",
        attrs: { src: "https://cdn.test/a.webp", caption: "图", width: 800, height: 600 },
      }),
    ).toBe(
      '<figure class="image"><div class="zoomable" data-zoom><img src="https://cdn.test/a.webp" alt="图" width="800" height="600" loading="lazy" decoding="async"></div><figcaption>图</figcaption></figure>',
    );
    expect(await html({ type: "image", attrs: { src: "data:text/html,x" } })).toBe("");
    expect(
      await html({
        type: "image",
        attrs: { src: "https://cdn.test/a.webp", size: 65 },
      }),
    ).toBe(
      '<figure class="image" style="--img-width: 65%"><div class="zoomable" data-zoom><img src="https://cdn.test/a.webp" loading="lazy" decoding="async"></div></figure>',
    );
    // 100% (default) and out-of-range/non-integer sizes do not emit an inline width.
    for (const ignored of [100, 10, 120, 50.5, "60%;color:red"]) {
      expect(
        await html({ type: "image", attrs: { src: "https://cdn.test/a.webp", size: ignored } }),
      ).not.toContain("--img-width");
    }
    expect(
      await html({
        type: "image",
        attrs: { src: "https://cdn.test/a.webp", size: 70, ratio: 16 / 9 },
      }),
    ).toContain('style="--img-width: 70%; --img-ratio: 1.778"');
    for (const badRatio of [0, -1, 0.1, 10, "1;color:red"]) {
      expect(
        await html({ type: "image", attrs: { src: "https://cdn.test/a.webp", ratio: badRatio } }),
      ).not.toContain("--img-ratio");
    }
    // Valid ThumbHash renders an inline PNG placeholder; invalid hashes are ignored.
    const blur = encodeThumbHash(2, 2, new Uint8Array(16).fill(180));
    const blurred = await html({
      type: "image",
      attrs: { src: "https://cdn.test/a.webp", blur },
    });
    expect(blurred).toContain('style="--img-lqip: url(data:image/png;base64,');
    expect(
      await html({
        type: "image",
        attrs: { src: "https://cdn.test/a.webp", blur: "javascript:alert(1)" },
      }),
    ).not.toContain("--img-lqip");
    expect(
      await html({
        type: "taskList",
        content: [{ type: "taskItem", attrs: { checked: true }, content: [p(text("done"))] }],
      }),
    ).toBe(
      '<ul class="task-list"><li class="task-item" data-checked="true"><input type="checkbox" disabled checked><div><p>done</p></div></li></ul>',
    );
    expect(
      await html({
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", attrs: { colspan: 2 }, content: [p(text("h"))] },
              { type: "tableCell", attrs: { colspan: 1 }, content: [p(text("c"))] },
            ],
          },
        ],
      }),
    ).toBe(
      '<div class="table-wrap"><table><tbody><tr><th colspan="2"><p>h</p></th><td><p>c</p></td></tr></tbody></table></div>',
    );
  });

  test("tables keep resized column widths and cell alignment", async () => {
    expect(
      await html({
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableHeader",
                attrs: { colspan: 2, colwidth: [120, null] },
                content: [p(text("h"))],
              },
              {
                type: "tableCell",
                attrs: { colwidth: [80], align: "center" },
                content: [p(text("c"))],
              },
              { type: "tableCell", attrs: { align: "justify" }, content: [p(text("d"))] },
            ],
          },
        ],
      }),
    ).toBe(
      '<div class="table-wrap"><table><colgroup><col style="width: 120px"><col><col style="width: 80px"><col></colgroup><tbody><tr><th colspan="2"><p>h</p></th><td style="text-align: center"><p>c</p></td><td><p>d</p></td></tr></tbody></table></div>',
    );
  });

  test("a table whose every column was resized is as wide as its columns", async () => {
    const cell = (colwidth: number[], colspan = 1) => ({
      type: "tableCell",
      attrs: { colspan, colwidth },
      content: [p(text("x"))],
    });
    expect(
      await html({
        type: "table",
        content: [{ type: "tableRow", content: [cell([120, 200], 2), cell([80])] }],
      }),
    ).toStartWith('<div class="table-wrap"><table style="width: 400px"><colgroup>');
  });

  test("math renders with KaTeX", async () => {
    expect(await html({ type: "blockMath", attrs: { latex: "x^2" } })).toStartWith(
      '<div class="math-block"><span class="katex-display">',
    );
    expect(await html(p({ type: "inlineMath", attrs: { latex: "\\alpha" } }))).toContain(
      '<span class="math-inline"><span class="katex">',
    );
  });

  test("mermaid renders at build time with token colors", async () => {
    const out = await html({ type: "mermaid", attrs: { code: "graph TD\n  A --> B" } });
    expect(out).toStartWith('<figure class="mermaid"><div class="zoomable" data-zoom><svg');
    expect(out).toContain("var(--tk-fg)");
    expect(out).toContain('<details class="mermaid-source"><summary>Source</summary>');
    expect(out).not.toContain("<script");
  });

  test("mermaid falls back to the saved SVGs, then to the source", async () => {
    const out = await html({
      type: "mermaid",
      attrs: { code: "gantt\n  title x", svgLight: "<svg>L</svg>", svgDark: "<svg>D</svg>" },
    });
    expect(out).toStartWith(
      '<figure class="mermaid" data-saved><div class="zoomable" data-zoom><div class="mermaid-light"><svg>L</svg></div><div class="mermaid-dark"><svg>D</svg></div></div>',
    );
    const plain = await html({ type: "mermaid", attrs: { code: "gantt\n  title x" } });
    expect(plain).toStartWith('<figure class="code-block" data-language="plaintext">');
    expect(plain).toContain("gantt");
  });

  test("counts words and reading time", async () => {
    const result = await renderDocument(doc(p(text("字".repeat(800)))));
    expect(result.wordCount).toBe(800);
    expect(result.readingMinutes).toBe(2);
  });
});

describe("URL and SVG safety", () => {
  test("safeHref", () => {
    expect(safeHref("https://a.b")).toBe("https://a.b");
    expect(safeHref("mailto:a@b.c")).toBe("mailto:a@b.c");
    expect(safeHref("/x")).toBe("/x");
    expect(safeHref("#h")).toBe("#h");
    expect(safeHref("//evil.test")).toBeNull();
    expect(safeHref(" JavaScript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
  });

  test("safeImageSrc", () => {
    expect(safeImageSrc("https://img.test/a.png")).toBe("https://img.test/a.png");
    expect(safeImageSrc("/media/a.webp")).toBeNull();
    expect(safeImageSrc("/admin")).toBeNull();
    expect(safeImageSrc("javascript:1")).toBeNull();
  });

  test("post references render the current title as a link, or a muted note", async () => {
    const ref = (id: string): DocNode => ({ type: "postRef", attrs: { id } });
    const rendered = await renderDocument(doc(p(text("see "), ref("a"), ref("gone"), ref("bad"))), {
      labels: { copy: "Copy", diagramSource: "Source", unavailablePost: "不可用" },
      resolvePost: (id) =>
        id === "a"
          ? { title: "<Hello> & co", href: "/en/posts/hello" }
          : id === "bad"
            ? { title: "Bad", href: "javascript:alert(1)" }
            : null,
    });
    expect(rendered.html).toBe(
      '<p>see <a class="post-ref" href="/en/posts/hello" data-post-ref="a">&lt;Hello&gt; &amp; co</a>' +
        '<span class="post-ref post-ref-missing" data-post-ref="gone">不可用</span>' +
        '<span class="post-ref post-ref-missing" data-post-ref="bad">不可用</span></p>',
    );
    expect(rendered.text).toBe("see <Hello> & co");
    // Without a resolver every reference is unavailable.
    expect(await html(p(ref("a")))).toContain("post-ref-missing");
  });

  test("cached blocks keep each render's labels apart", async () => {
    const code: DocNode = {
      type: "codeBlock",
      attrs: { language: "ts" },
      content: [text("const answer = 42;")],
    };
    const labels = (copy: string) => ({ copy, diagramSource: "src", unavailablePost: "x" });
    const zh = (await renderDocument(doc(code), { labels: labels("复制") })).html;
    const en = (await renderDocument(doc(code), { labels: labels("Copy") })).html;
    expect(zh).toContain('aria-label="复制"');
    expect(en).toContain('aria-label="Copy"');
    expect(zh.replace("复制", "Copy").replace("复制", "Copy")).toBe(en);
  });
});
