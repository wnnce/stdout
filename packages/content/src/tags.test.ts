import { describe, expect, test } from "bun:test";
import { normalizeTags, tagSlug } from "./tags";

describe("tags", () => {
  test("slugs keep letters of any script", () => {
    expect(tagSlug(" Next.js 16 ")).toBe("next-js-16");
    expect(tagSlug("前端 工程")).toBe("前端-工程");
    expect(tagSlug("!!!")).toBe("");
  });

  test("normalize drops empties and duplicates by slug", () => {
    expect(normalizeTags(["Go", "go", " ", "Rust", "前端"])).toEqual(["Go", "Rust", "前端"]);
    expect(normalizeTags(Array.from({ length: 20 }, (_, i) => `t${i}`))).toHaveLength(10);
  });
});
