import { describe, expect, test } from "bun:test";
import { docToMarkdown, markdownToDoc } from "./markdown";
import type { Doc, DocNode } from "./types";

const blocksOf = (markdown: string): DocNode[] => markdownToDoc(markdown).content ?? [];
const doc = (...content: DocNode[]): Doc => ({ type: "doc", content });
const p = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const t = (text: string, ...marks: string[]): DocNode => ({
  type: "text",
  text,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});

describe("markdown to document", () => {
  test("standard blocks and inline marks", () => {
    expect(
      blocksOf("# Title\n\n#### Deep\n\nSome **bold** and *it* and ~~gone~~ and `x`."),
    ).toEqual([
      { type: "heading", attrs: { level: 1 }, content: [t("Title")] },
      { type: "heading", attrs: { level: 3 }, content: [t("Deep")] },
      p(
        t("Some "),
        t("bold", "bold"),
        t(" and "),
        t("it", "italic"),
        t(" and "),
        t("gone", "strike"),
        t(" and "),
        t("x", "code"),
        t("."),
      ),
    ]);
    expect(blocksOf("***both***")).toEqual([
      p({ type: "text", text: "both", marks: [{ type: "italic" }, { type: "bold" }] }),
    ]);
  });

  test("links are kept only to safe places; definitions resolve", () => {
    expect(
      blocksOf("[a](https://x.test) [b](javascript:alert(1)) [c][ref]\n\n[ref]: /posts/c"),
    ).toEqual([
      p(
        { type: "text", text: "a", marks: [{ type: "link", attrs: { href: "https://x.test" } }] },
        t(" "),
        t("b"),
        t(" "),
        { type: "text", text: "c", marks: [{ type: "link", attrs: { href: "/posts/c" } }] },
      ),
    ]);
  });

  test("lists: bullets, numbers from their start, tasks, nesting", () => {
    expect(blocksOf("3. three\n4. four")).toEqual([
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [
          { type: "listItem", content: [p(t("three"))] },
          { type: "listItem", content: [p(t("four"))] },
        ],
      },
    ]);
    expect(blocksOf("- [x] done\n- [ ] todo")).toEqual([
      {
        type: "taskList",
        content: [
          { type: "taskItem", attrs: { checked: true }, content: [p(t("done"))] },
          { type: "taskItem", attrs: { checked: false }, content: [p(t("todo"))] },
        ],
      },
    ]);
    expect(blocksOf("- a\n  - b")).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              p(t("a")),
              { type: "bulletList", content: [{ type: "listItem", content: [p(t("b"))] }] },
            ],
          },
        ],
      },
    ]);
  });

  test("code: languages by name or alias, Mermaid as a diagram, math", () => {
    expect(
      blocksOf(
        "```ts\nlet a = 1;\n```\n\n```brainfuck\n+\n```\n\n```mermaid\ngraph TD\n  A-->B\n```",
      ),
    ).toEqual([
      { type: "codeBlock", attrs: { language: "typescript" }, content: [t("let a = 1;")] },
      { type: "codeBlock", attrs: { language: "plaintext" }, content: [t("+")] },
      { type: "mermaid", attrs: { code: "graph TD\n  A-->B", svgLight: null, svgDark: null } },
    ]);
    expect(blocksOf("Energy $E=mc^2$ costs $5 and $6.\n\n$$\n\\sum x\n$$")).toEqual([
      p(
        t("Energy "),
        { type: "inlineMath", attrs: { latex: "E=mc^2" } },
        t(" costs "),
        t("$5 and $"),
        t("6."),
      ),
      { type: "blockMath", attrs: { latex: "\\sum x" } },
    ]);
    // A digit right after the closing dollar: money, not math.
    expect(blocksOf("from $1 to $2")).toEqual([p(t("from "), t("$1 to $"), t("2"))]);
  });

  test("GitHub alerts become callouts; other quotes stay quotes", () => {
    const callout = (markdown: string) => blocksOf(markdown)[0];
    expect(callout("> [!TIP]\n> Use the **outline**.")).toEqual({
      type: "callout",
      attrs: { color: "green", emoji: "💡" },
      content: [p(t("Use the "), t("outline", "bold"), t("."))],
    });
    for (const [marker, color] of [
      ["NOTE", "blue"],
      ["important", "purple"],
      ["WARNING", "yellow"],
      ["CAUTION", "red"],
    ]) {
      expect(callout(`> [!${marker}]\n>\n> body`)).toMatchObject({
        type: "callout",
        attrs: { color },
      });
    }
    expect(callout("> [!NOTE]")).toEqual({
      type: "callout",
      attrs: { color: "blue", emoji: "ℹ️" },
      content: [{ type: "paragraph" }],
    });
    expect(callout("> plain [!NOTE] quote")).toEqual({
      type: "blockquote",
      content: [p(t("plain [!NOTE] quote"))],
    });
  });

  test("images are blocks with their title as caption; text around them stays", () => {
    expect(
      blocksOf(
        'before ![a cat](https://img.test/cat.webp "Tom") after\n\n![x](data:image/png;base64,AA)',
      ),
    ).toEqual([
      p(t("before ")),
      { type: "image", attrs: { src: "https://img.test/cat.webp", alt: "a cat", caption: "Tom" } },
      p(t(" after")),
      p(t("x")),
    ]);
  });

  test("tables: the first row is the header", () => {
    expect(blocksOf("| a | b |\n| - | - |\n| 1 | **2** |")).toEqual([
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [p(t("a"))] },
              { type: "tableHeader", content: [p(t("b"))] },
            ],
          },
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [p(t("1"))] },
              { type: "tableCell", content: [p(t("2", "bold"))] },
            ],
          },
        ],
      },
    ]);
  });

  test("raw HTML is text, never markup; empty Markdown is an empty document", () => {
    expect(blocksOf("<script>alert(1)</script>\n\nhi <b>there</b>")).toEqual([
      p(t("<script>alert(1)</script>")),
      p(t("hi "), t("<b>"), t("there"), t("</b>")),
    ]);
    expect(markdownToDoc("")).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });
});

describe("document to markdown", () => {
  test("marks nest and neighbours share them", () => {
    const { markdown, losses } = docToMarkdown(
      doc(
        p(
          t("plain "),
          t("bold ", "bold"),
          { type: "text", text: "both", marks: [{ type: "bold" }, { type: "italic" }] },
          t(" and "),
          {
            type: "text",
            text: "a link",
            marks: [{ type: "link", attrs: { href: "https://x.test" } }],
          },
          t(" "),
          t("code", "code"),
        ),
      ),
    );
    // Emphasis inside strong is written with underscores, so `***` never has to be untangled.
    expect(markdown).toBe("plain **bold _both_** and [a link](https://x.test) `code`\n");
    expect(losses).toEqual([]);
  });

  test("callouts as alerts, diagrams and math as their source, images with captions", () => {
    const { markdown } = docToMarkdown(
      doc(
        { type: "callout", attrs: { color: "green", emoji: "💡" }, content: [p(t("Tip text"))] },
        { type: "mermaid", attrs: { code: "graph TD\n  A-->B", svgLight: "<svg/>" } },
        { type: "blockMath", attrs: { latex: "\\sum x" } },
        p(t("inline "), { type: "inlineMath", attrs: { latex: "x^2" } }),
        { type: "image", attrs: { src: "https://img.test/a.webp", alt: "A", caption: "Cap" } },
        { type: "codeBlock", attrs: { language: "plaintext" }, content: [t("raw")] },
      ),
    );
    expect(markdown).toBe(
      [
        "> [!TIP]",
        "> Tip text",
        "",
        "```mermaid",
        "graph TD",
        "  A-->B",
        "```",
        "",
        "$$",
        "\\sum x",
        "$$",
        "",
        "inline $x^2$",
        "",
        '![A](https://img.test/a.webp "Cap")',
        "",
        "```",
        "raw",
        "```",
        "",
      ].join("\n"),
    );
  });

  test("post references are written as [[id]] and read back as the same references", () => {
    const ref = (id: string): DocNode => ({ type: "postRef", attrs: { id } });
    const original = doc(p(t("see "), ref("aaaaaaaa"), t(" and "), ref("bbbbbbbb")));
    const { markdown, losses } = docToMarkdown(original);
    expect(markdown).toBe("see [[aaaaaaaa]] and [[bbbbbbbb]]\n");
    expect(losses).toEqual([]);
    expect(markdownToDoc(markdown)).toEqual(original);
    // Inside code, or not an id, it stays text.
    expect(markdownToDoc("`[[aaaaaaaa]]` [[no]]")).toEqual(
      doc(p({ type: "text", text: "[[aaaaaaaa]]", marks: [{ type: "code" }] }, t(" [[no]]"))),
    );
  });

  test("what Markdown cannot say is counted", () => {
    const { losses } = docToMarkdown(
      doc(
        p(
          { type: "text", text: "red", marks: [{ type: "textColor", attrs: { color: "red" } }] },
          { type: "text", text: "hi", marks: [{ type: "highlight", attrs: { color: "yellow" } }] },
          { type: "text", text: "u", marks: [{ type: "underline" }] },
          {
            type: "text",
            text: "red again",
            marks: [{ type: "textColor", attrs: { color: "red" } }],
          },
        ),
        {
          type: "callout",
          attrs: { color: "blue", emoji: "💡" },
          content: [p(t("default callout"))],
        },
        { type: "image", attrs: { src: "https://img.test/a.webp", size: 50 } },
      ),
    );
    expect(losses).toEqual([
      "文字颜色 2 处",
      "高亮 1 处",
      "下划线 1 处",
      "提示块的颜色或图标 1 处",
      "图片的尺寸或裁剪 1 处",
    ]);
  });

  test("what it writes reads back the same", () => {
    const source = [
      "# Title",
      "",
      "Text with **bold**, *italic*, ~~strike~~, `code` and [a link](https://x.test).",
      "",
      "> [!WARNING]",
      "> Careful **now**.",
      "",
      "> A plain quote.",
      "",
      "1. one",
      "2. two",
      "   - nested",
      "",
      "- [x] done",
      "- [ ] todo",
      "",
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "",
      "```go",
      "fmt.Println(1)",
      "```",
      "",
      "```mermaid",
      "sequenceDiagram",
      "  A->>B: hi",
      "```",
      "",
      "$$",
      "e^{i\\pi} + 1 = 0",
      "$$",
      "",
      "---",
      "",
      "Line one\\",
      "line two with $x$.",
      "",
    ].join("\n");
    const once = docToMarkdown(markdownToDoc(source));
    expect(once.losses).toEqual([]);
    expect(markdownToDoc(once.markdown)).toEqual(markdownToDoc(source));
    expect(docToMarkdown(markdownToDoc(once.markdown)).markdown).toBe(once.markdown);
  });
});
