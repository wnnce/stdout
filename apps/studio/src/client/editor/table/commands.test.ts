import { describe, expect, test } from "bun:test";
import type { DocNode } from "@blog/document/types";
import { type Command, EditorState } from "prosemirror-state";
import { fromDoc, toDoc } from "../chunks";
import { alignColumn, insertRowBelow, moveColumn, moveRow, removeColumn } from "./commands";

const cell = (text: string, attrs: Record<string, unknown> = {}): DocNode => ({
  type: "tableCell",
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const table = (rows: DocNode[][]): DocNode => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: cells })),
});

/** The table is the first block: inside the first chunk, at position 1. */
const TABLE_POS = 1;

function stateWith(rows: DocNode[][]): EditorState {
  return EditorState.create({ doc: fromDoc({ type: "doc", content: [table(rows)] }) });
}

function texts(state: EditorState): string[][] {
  const node = toDoc(state.doc).content?.[0];
  return (node?.content ?? []).map((row) =>
    (row.content ?? []).map((c) => c.content?.[0]?.content?.[0]?.text ?? ""),
  );
}

function apply(state: EditorState, command: Command): EditorState | null {
  let next: EditorState | null = null;
  const applied = command(state, (tr) => {
    next = state.apply(tr);
  });
  return applied ? next : null;
}

const grid = [
  [cell("a1"), cell("b1"), cell("c1")],
  [cell("a2"), cell("b2"), cell("c2")],
  [cell("a3"), cell("b3"), cell("c3")],
];

describe("table commands", () => {
  test("a row moves down and back up", () => {
    const down = apply(stateWith(grid), moveRow(TABLE_POS, 0, 2));
    expect(down && texts(down)).toEqual([
      ["a2", "b2", "c2"],
      ["a3", "b3", "c3"],
      ["a1", "b1", "c1"],
    ]);
    const back = down && apply(down, moveRow(TABLE_POS, 2, 0));
    expect(back && texts(back)).toEqual(texts(stateWith(grid)));
  });

  test("a column moves in every row", () => {
    const moved = apply(stateWith(grid), moveColumn(TABLE_POS, 2, 0));
    expect(moved && texts(moved)).toEqual([
      ["c1", "a1", "b1"],
      ["c2", "a2", "b2"],
      ["c3", "a3", "b3"],
    ]);
  });

  test("tables with merged cells refuse moves", () => {
    const merged = [
      [cell("a1", { colspan: 2 }), cell("c1")],
      [cell("a2"), cell("b2"), cell("c2")],
    ];
    expect(apply(stateWith(merged), moveRow(TABLE_POS, 0, 1))).toBeNull();
    expect(apply(stateWith(merged), moveColumn(TABLE_POS, 0, 1))).toBeNull();
  });

  test("moves out of range are refused", () => {
    expect(apply(stateWith(grid), moveRow(TABLE_POS, 0, 3))).toBeNull();
    expect(apply(stateWith(grid), moveColumn(TABLE_POS, 0, -1))).toBeNull();
  });

  test("aligning a column sets every cell in it", () => {
    const aligned = apply(stateWith(grid), alignColumn(TABLE_POS, 1, "center"));
    const rows = toDoc((aligned as EditorState).doc).content?.[0]?.content ?? [];
    expect(rows.map((row) => row.content?.map((c) => c.attrs?.align))).toEqual([
      [null, "center", null],
      [null, "center", null],
      [null, "center", null],
    ]);
  });

  test("rows and columns are inserted and removed by index", () => {
    const added = apply(stateWith(grid), insertRowBelow(TABLE_POS, 0));
    expect(added && texts(added).map((row) => row[0])).toEqual(["a1", "", "a2", "a3"]);
    const removed = apply(stateWith(grid), removeColumn(TABLE_POS, 1));
    expect(removed && texts(removed)[0]).toEqual(["a1", "c1"]);
  });
});
