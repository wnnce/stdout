import { expect, test } from "bun:test";
import { tocHtml } from "./toc";

test("tables of contents: indented by level, escaped, none for a single heading", () => {
  const html = tocHtml(
    [
      { id: "a", level: 2, text: "Intro" },
      { id: "b&c", level: 3, text: "<Setup>" },
    ],
    "目录",
  );
  expect(html).toContain('<nav aria-label="目录" data-toc class="toc">');
  expect(html).toContain("data-toc-scroll");
  expect(html).toContain("data-toc-indicator");
  expect(html).toContain('<li style="padding-left: 0rem"><a href="#a" class="toc-link">Intro</a>');
  expect(html).toContain(
    '<li style="padding-left: 0.75rem"><a href="#b&amp;c" class="toc-link">&lt;Setup&gt;</a>',
  );
  expect(tocHtml([{ id: "a", level: 2, text: "Only" }], "目录")).toBe("");
});
