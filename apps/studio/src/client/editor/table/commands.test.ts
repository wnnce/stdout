import { describe, expect, test } from "bun:test";
import type { DocNode } from "@blog/document/types";
import { type Command, EditorState, TextSelection } from "prosemirror-state";
import { fromDoc, toDoc } from "../chunks";
import {
  alignColumn,
  enterInCell,
  insertRowBelow,
  moveColumn,
  moveRow,
  removeColumn,
} from "./commands";
import { CELL_MIN_WIDTH, resizedWidths } from "./resize";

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

/** The cursor at the end of the text of cell `text`. */
function inCell(state: EditorState, text: string): EditorState {
  let pos = -1;
  state.doc.descendants((node, at) => {
    if (node.isText && node.text === text) pos = at + node.nodeSize;
  });
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)));
}

const cursorText = (state: EditorState) => state.selection.$from.parent.textContent;

describe("Enter in a table", () => {
  test("goes to the cell below, at the end of its text", () => {
    const next = apply(inCell(stateWith(grid), "b1"), enterInCell);
    expect(next && cursorText(next)).toBe("b2");
    expect(next?.selection.$from.parentOffset).toBe(2);
    expect(next && texts(next)).toEqual(texts(stateWith(grid)));
  });

  test("in the last row adds a row and goes into it", () => {
    const next = apply(inCell(stateWith(grid), "c3"), enterInCell);
    expect(next && texts(next)).toEqual([...texts(stateWith(grid)), ["", "", ""]]);
    expect(next?.selection.$from.depth).toBe(5);
    expect(next?.selection.$from.index(2)).toBe(3);
    expect(next?.selection.$from.index(3)).toBe(2);
  });

  test("outside a table does nothing", () => {
    const state = EditorState.create({
      doc: fromDoc({ type: "doc", content: [{ type: "paragraph" }] }),
    });
    expect(apply(state, enterInCell)).toBeNull();
  });
});

describe("column resizing", () => {
  test("a column grows the table until it fills the text column, then the next column gives way", () => {
    expect(resizedWidths([100, 100, 100], 1, 150, 600)).toEqual([100, 150, 100]);
    expect(resizedWidths([100, 100, 100], 1, 350, 600)).toEqual([100, 350, 100]);
    expect(resizedWidths([100, 100, 100], 1, 900, 600)).toEqual([100, 436, CELL_MIN_WIDTH]);
  });

  test("the last column stops at the edge of the text column", () => {
    expect(resizedWidths([100, 100, 100], 2, 900, 600)).toEqual([100, 100, 400]);
  });

  test("near the edge it snaps to it", () => {
    expect(resizedWidths([100, 100, 100], 2, 392, 600)).toEqual([100, 100, 400]);
  });

  test("in a table that fills the text column, a border moves width between its two columns", () => {
    expect(resizedWidths([200, 200, 200], 0, 260, 600)).toEqual([260, 140, 200]);
    expect(resizedWidths([200, 200, 200], 0, 150, 600)).toEqual([150, 250, 200]);
    expect(resizedWidths([200, 200, 200], 1, 900, 600)).toEqual([200, 336, CELL_MIN_WIDTH]);
  });

  test("a column keeps a minimum width", () => {
    expect(resizedWidths([100, 100], 0, 10, 600)).toEqual([CELL_MIN_WIDTH, 100]);
  });

  test("dragging a column of a table already too wide pulls it back within the text column", () => {
    expect(resizedWidths([500, 500], 0, 300, 600)).toEqual([300, 300]);
  });

  test("widths are whole pixels", () => {
    const widths = resizedWidths([200.7, 227.4], 0, 250.3, 639.5);
    expect(widths).toEqual([250, 227]);
  });
});
