import { describe, expect, test } from "bun:test";
import { formatCount, formatResultPath, safeExcerpt, stepSelection } from "./search";

describe("search helpers", () => {
  test("safeExcerpt keeps <mark> and escapes every other tag", () => {
    expect(safeExcerpt("a <mark>hit</mark> & more")).toBe("a <mark>hit</mark> &amp; more");
    expect(safeExcerpt('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror="alert(1)"&gt;',
    );
    expect(safeExcerpt("<mark onclick=x>")).toBe("&lt;mark onclick=x&gt;");
  });

  test("formatResultPath strips trailing slashes and keeps root", () => {
    expect(formatResultPath("/posts/hello-world/")).toBe("/posts/hello-world");
    expect(formatResultPath("/posts/hello-world")).toBe("/posts/hello-world");
    expect(formatResultPath("/")).toBe("/");
  });

  test("stepSelection navigates and wraps cleanly", () => {
    expect(stepSelection(-1, 0, 1)).toBe(-1);
    expect(stepSelection(-1, 3, 1)).toBe(0);
    expect(stepSelection(-1, 3, -1)).toBe(2);
    expect(stepSelection(0, 3, 1)).toBe(1);
    expect(stepSelection(2, 3, 1)).toBe(0);
    expect(stepSelection(0, 3, -1)).toBe(2);
  });

  test("formatCount substitutes the result total", () => {
    expect(formatCount("{count} 条结果", 5)).toBe("5 条结果");
    expect(formatCount("{count} results", 12)).toBe("12 results");
  });
});
