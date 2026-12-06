import { describe, expect, test } from "bun:test";
import { dayKey, excerpt, groupBy, monthKey, normalizeTags, tagSlug } from "./model";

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

describe("dates", () => {
  test("day and month keys follow the time zone", () => {
    const instant = "2026-12-31T20:00:00Z";
    expect(dayKey(instant, "UTC")).toBe("2026-12-31");
    expect(dayKey(instant, "Asia/Shanghai")).toBe("2027-01-01");
    expect(monthKey(instant, "Asia/Shanghai")).toBe("2027-01");
  });
});

describe("helpers", () => {
  test("groupBy keeps order and merges runs", () => {
    expect(groupBy([1, 1, 2, 3, 3], (n) => n % 2)).toEqual([
      { key: 1, items: [1, 1] },
      { key: 0, items: [2] },
      { key: 1, items: [3, 3] },
    ]);
  });

  test("excerpt collapses whitespace and cuts", () => {
    expect(excerpt("a\n\n b  c")).toBe("a b c");
    expect(excerpt("字".repeat(10), 4)).toBe("字字字字…");
  });
});
