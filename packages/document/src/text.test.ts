import { describe, expect, test } from "bun:test";
import { countWords, headingSlug, plainText, readingMinutes } from "./text";
import type { Doc } from "./types";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("plainText", () => {
  test("separates blocks with newlines and keeps inline runs together", () => {
    const doc: Doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "标题" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello " },
            { type: "text", text: "world", marks: [{ type: "bold" }] },
          ],
        },
        { type: "bulletList", content: [{ type: "listItem", content: [p("one")] }] },
      ],
    };
    expect(plainText(doc).trim()).toBe("标题\nHello world\none");
  });
});

describe("countWords and readingMinutes", () => {
  test("counts CJK characters one each and other words by whitespace", () => {
    expect(countWords("你好世界")).toBe(4);
    expect(countWords("hello brave new world")).toBe(4);
    expect(countWords("用 Next.js 写博客")).toBe(1 + 2 + 3);
  });

  test("reads at least one minute", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes("字".repeat(1200))).toBe(3);
  });
});

describe("headingSlug", () => {
  test("keeps letters of any script and collapses the rest", () => {
    expect(headingSlug("Hello, World!")).toBe("hello-world");
    expect(headingSlug("二、为什么 用 SQLite？")).toBe("二-为什么-用-sqlite");
    expect(headingSlug("!!!")).toBe("section");
  });
});
