/**
 * Table operations beyond prosemirror-tables: moving rows and columns, column alignment, and
 * acting on a row or column by index (the table handles). The table is addressed by its position.
 */
import type { Node as PmNode } from "prosemirror-model";
import { type Command, type EditorState, TextSelection } from "prosemirror-state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  CellSelection,
  deleteColumn,
  deleteRow,
  TableMap,
} from "prosemirror-tables";
import { sequence } from "../commands";
import { type CellAlign, nodeTypes } from "../schema";

export interface TableAt {
  readonly node: PmNode;
  readonly pos: number;
  readonly map: TableMap;
}

export function tableAt(state: EditorState, pos: number): TableAt | null {
  const node = state.doc.nodeAt(pos);
  if (node?.type !== nodeTypes.table) return null;
  return { node, pos, map: TableMap.get(node) };
}

/** Whether a cell spans several rows or columns: moving rows or columns is refused then. */
export function hasMergedCells(table: PmNode): boolean {
  let merged = false;
  table.forEach((row) => {
    row.forEach((cell) => {
      if (cell.attrs.colspan > 1 || cell.attrs.rowspan > 1) merged = true;
    });
  });
  return merged;
}

/** Selects every cell of row `row` (or column `col`) of the table at `pos`. */
export function selectLine(pos: number, line: { row: number } | { col: number }): Command {
  return (state, dispatch) => {
    const table = tableAt(state, pos);
    if (!table) return false;
    const { map } = table;
    const start = pos + 1;
    const [first, last] =
      "row" in line
        ? [map.map[line.row * map.width], map.map[line.row * map.width + map.width - 1]]
        : [map.map[line.col], map.map[(map.height - 1) * map.width + line.col]];
    if (first === undefined || last === undefined) return false;
    const $anchor = state.doc.resolve(start + first);
    const $head = state.doc.resolve(start + last);
    dispatch?.(state.tr.setSelection(new CellSelection($anchor, $head)));
    return true;
  };
}

/** Runs a prosemirror-tables command on row `row` or column `col` (selected first). */
function onLine(pos: number, line: { row: number } | { col: number }, command: Command): Command {
  return sequence(selectLine(pos, line), command);
}

export const insertRowAbove = (pos: number, row: number) => onLine(pos, { row }, addRowBefore);
export const insertRowBelow = (pos: number, row: number) => onLine(pos, { row }, addRowAfter);
export const insertColumnLeft = (pos: number, col: number) => onLine(pos, { col }, addColumnBefore);
export const insertColumnRight = (pos: number, col: number) => onLine(pos, { col }, addColumnAfter);
export const removeRow = (pos: number, row: number) => onLine(pos, { row }, deleteRow);
export const removeColumn = (pos: number, col: number) => onLine(pos, { col }, deleteColumn);

/** Moves item `from` of `items` to index `to`. */
function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** Moves row `from` of the table at `pos` to index `to`. Refused with merged cells. */
export function moveRow(pos: number, from: number, to: number): Command {
  return (state, dispatch) => {
    const table = tableAt(state, pos);
    if (!table || from === to || hasMergedCells(table.node)) return false;
    if (to < 0 || to >= table.node.childCount) return false;
    if (dispatch) {
      const rows: PmNode[] = [];
      table.node.forEach((row) => {
        rows.push(row);
      });
      const next = table.node.type.create(table.node.attrs, moved(rows, from, to));
      dispatch(state.tr.replaceWith(pos, pos + table.node.nodeSize, next));
    }
    return true;
  };
}

/** Moves column `from` of the table at `pos` to index `to`. Refused with merged cells. */
export function moveColumn(pos: number, from: number, to: number): Command {
  return (state, dispatch) => {
    const table = tableAt(state, pos);
    if (!table || from === to || hasMergedCells(table.node)) return false;
    if (to < 0 || to >= table.map.width) return false;
    if (dispatch) {
      const rows: PmNode[] = [];
      table.node.forEach((row) => {
        const cells: PmNode[] = [];
        row.forEach((cell) => {
          cells.push(cell);
        });
        rows.push(row.type.create(row.attrs, moved(cells, from, to)));
      });
      const next = table.node.type.create(table.node.attrs, rows);
      dispatch(state.tr.replaceWith(pos, pos + table.node.nodeSize, next));
    }
    return true;
  };
}

/** Sets the alignment of every cell in column `col` (null: the default, left). */
export function alignColumn(pos: number, col: number, align: CellAlign | null): Command {
  return (state, dispatch) => {
    const table = tableAt(state, pos);
    if (!table) return false;
    if (dispatch) {
      const tr = state.tr;
      const cells = table.map.cellsInRect({
        left: col,
        right: col + 1,
        top: 0,
        bottom: table.map.height,
      });
      for (const offset of cells) {
        const cellPos = pos + 1 + offset;
        const cell = state.doc.nodeAt(cellPos);
        if (cell) tr.setNodeMarkup(cellPos, undefined, { ...cell.attrs, align });
      }
      dispatch(tr);
    }
    return true;
  };
}

/** The alignment column `col` shows: its first cell's. */
export function columnAlign(table: TableAt, col: number): CellAlign | null {
  const offset = table.map.map[col];
  const cell = offset === undefined ? null : table.node.nodeAt(offset);
  return (cell?.attrs.align as CellAlign | null | undefined) ?? null;
}

/**
 * Enter in a table cell goes to the cell below, at the end of its text; in the last row it adds a
 * row first. Shift-Enter breaks the line instead. Only for a paragraph directly in the cell (a
 * list in a cell keeps its own Enter).
 */
export const enterInCell: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth < 4 || $from.parent.type !== nodeTypes.paragraph) return false;
  const cell = $from.node(-1);
  if (cell.type.spec.tableRole !== "cell" && cell.type.spec.tableRole !== "header_cell")
    return false;
  if (!dispatch) return true;
  const tablePos = $from.before(-3);
  const table = state.doc.nodeAt(tablePos);
  if (!table) return false;
  const rect = TableMap.get(table).findCell($from.before(-1) - tablePos - 1);
  let tr = state.tr;
  if (rect.bottom === TableMap.get(table).height) {
    addRowAfter(state, (added) => {
      tr = added;
    });
  }
  const grown = tr.doc.nodeAt(tablePos);
  if (!grown) return false;
  const map = TableMap.get(grown);
  const below = map.map[rect.bottom * map.width + rect.left];
  if (below === undefined) return false;
  const cellNode = grown.nodeAt(below);
  if (!cellNode) return false;
  const end = tablePos + 1 + below + cellNode.nodeSize - 1;
  dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1)).scrollIntoView());
  return true;
};
