import { expect, test } from "bun:test";
import { postRefs } from "./refs";
import { plainText } from "./text";
import type { Doc } from "./types";

const ref = (id: string) => ({ type: "postRef", attrs: { id } });
const doc: Doc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "见 " }, ref("b"), ref("a")] },
    { type: "blockquote", content: [{ type: "paragraph", content: [ref("b")] }] },
  ],
};

test("references are listed once, in the order they first appear", () => {
  expect(postRefs(doc)).toEqual(["b", "a"]);
  expect(postRefs({ type: "doc", content: [{ type: "paragraph" }] })).toEqual([]);
});

test("plain text reads a reference as the post's title, or as nothing", () => {
  const titles: Record<string, string> = { a: "甲", b: "乙" };
  expect(plainText(doc, (id) => titles[id] ?? null).trim()).toBe("见 乙甲\n乙");
  expect(plainText(doc).trim()).toBe("见");
});
