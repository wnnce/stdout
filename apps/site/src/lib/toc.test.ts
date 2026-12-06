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
  expect(html).toContain('<li style="padding-left: 0.75rem"><a href="#a"');
  expect(html).toContain('<li style="padding-left: 1.5rem"><a href="#b&amp;c"');
  expect(html).toContain(">&lt;Setup&gt;</a>");
  expect(tocHtml([{ id: "a", level: 2, text: "Only" }], "目录")).toBe("");
});
