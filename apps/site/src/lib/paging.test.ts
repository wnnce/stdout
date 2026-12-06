import { expect, test } from "bun:test";
import { notesPagePath, pageCount, pageItems } from "./paging";

test("pages split items in order, the last one partly filled", () => {
  const items = Array.from({ length: 7 }, (_, i) => i);
  expect(pageCount(items.length, 3)).toBe(3);
  expect(pageItems(items, 1, 3)).toEqual([0, 1, 2]);
  expect(pageItems(items, 3, 3)).toEqual([6]);
  expect(pageCount(0, 3)).toBe(1);
  expect(pageCount(6, 3)).toBe(2);
});

test("the first page is /notes, the others /notes/page/<n>", () => {
  expect(notesPagePath(1)).toBe("/notes");
  expect(notesPagePath(4)).toBe("/notes/page/4");
});
