import { expect, test } from "bun:test";
import { safeExcerpt } from "./search";

test("search excerpts keep <mark> and escape every other tag", () => {
  expect(safeExcerpt("a <mark>hit</mark> & more")).toBe("a <mark>hit</mark> &amp; more");
  expect(safeExcerpt('<img src=x onerror="alert(1)">')).toBe(
    '&lt;img src=x onerror="alert(1)"&gt;',
  );
  expect(safeExcerpt("<mark onclick=x>")).toBe("&lt;mark onclick=x&gt;");
});
