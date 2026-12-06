import { describe, expect, test } from "bun:test";
import { type Doc, toPlainDoc } from "./types";

describe("toPlainDoc", () => {
  test("gives every object the normal prototype, as Server Actions require", () => {
    const attrs = Object.assign(Object.create(null), { level: 2 });
    const doc = { type: "doc", content: [{ type: "heading", attrs }] } as Doc;
    const plain = toPlainDoc(doc);
    expect(Object.getPrototypeOf(plain.content?.[0]?.attrs)).toBe(Object.prototype);
    expect(plain).toEqual({ type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] });
  });
});
