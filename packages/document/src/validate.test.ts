import { describe, expect, test } from "bun:test";
import { EMPTY_DOC } from "./types";
import { isDoc } from "./validate";

describe("isDoc", () => {
  test("accepts well-formed documents", () => {
    expect(isDoc(EMPTY_DOC)).toBe(true);
    expect(
      isDoc({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "x", marks: [{ type: "bold" }] }],
          },
        ],
      }),
    ).toBe(true);
  });

  test("rejects anything else", () => {
    for (const value of [
      null,
      "doc",
      [],
      { type: "paragraph" },
      { type: "doc", content: "x" },
      { type: "doc", content: [{ text: "no type" }] },
      { type: "doc", content: [{ type: "text", text: 1 }] },
      { type: "doc", content: [{ type: "p", marks: [{}] }] },
      { type: "doc", attrs: [] },
    ]) {
      expect(isDoc(value)).toBe(false);
    }
  });

  test("rejects documents nested too deeply or too large", () => {
    let node: Record<string, unknown> = { type: "paragraph" };
    for (let i = 0; i < 50; i++) node = { type: "blockquote", content: [node] };
    expect(isDoc({ type: "doc", content: [node] })).toBe(false);

    const big = { type: "doc", content: [{ type: "text", text: "x".repeat(3 * 1024 * 1024) }] };
    expect(isDoc(big)).toBe(false);
  });
});
