import { describe, expect, test } from "bun:test";
import { noteFile, postFile, serialize } from "./paths";

describe("paths", () => {
  test("posts by id, notes by month in the site time zone", () => {
    expect(postFile("abc123")).toBe("content/posts/abc123.json");
    expect(noteFile("n1", "2026-11-30T16:30:00Z", "Asia/Shanghai")).toBe(
      "content/notes/2026/12/n1.json",
    );
    expect(noteFile("n1", "2026-11-30T16:30:00Z", "UTC")).toBe("content/notes/2026/11/n1.json");
  });

  test("serialize is stable and ends with a newline", () => {
    expect(serialize({ a: 1 })).toBe('{\n  "a": 1\n}\n');
  });
});
