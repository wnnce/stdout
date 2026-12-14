/**
 * Dragging a column's border to resize it, in place of prosemirror-tables' `columnResizing`: one
 * line over the whole height of the table marks the border, and the table never grows past the
 * text column (it snaps to the edge near it). Committing stores every column's width, so the
 * table is as wide as its columns, in the editor and on the site.
 */
import type { Node as PmNode } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import { TableMap } from "prosemirror-tables";
import type { EditorView } from "prosemirror-view";

/** Narrowest a column can be dragged to, in pixels. */
export const CELL_MIN_WIDTH = 64;
/** How near a cell's border the pointer grabs it, in pixels. */
const GRAB_DISTANCE_PX = 4;
/** How near the edge of the text column a dragged border snaps to it, in pixels. */
const SNAP_DISTANCE_PX = 12;

/**
 * Every column's width after the right border of column `col` is dragged so that it would be
 * `wanted` wide. Columns keep `CELL_MIN_WIDTH`, and the table stays within `available`:
 * - a table that fills the text column keeps its width: the border moves width between the
 *   column and the next one;
 * - otherwise the table grows, up to the edge (snapping to it when close); past it, the next
 *   column gives way.
 */
export function resizedWidths(
  widths: readonly number[],
  col: number,
  wanted: number,
  available: number,
): number[] {
  const result = widths.map(Math.round);
  const limit = Math.floor(available);
  const total = result.reduce((sum, width) => sum + width, 0);
  const current = result[col] ?? 0;
  const next = col + 1 < result.length ? col + 1 : -1;
  const nextWidth = result[next] ?? 0;
  if (next >= 0 && Math.abs(limit - total) <= SNAP_DISTANCE_PX) {
    const pair = current + nextWidth;
    const width = Math.min(pair - CELL_MIN_WIDTH, Math.max(CELL_MIN_WIDTH, Math.round(wanted)));
    result[col] = width;
    result[next] = pair - width;
    return result;
  }
  let width = Math.max(CELL_MIN_WIDTH, Math.round(wanted));
  let overflow = total - current + width - limit;
  if (overflow > 0 && next >= 0) {
    const taken = Math.max(0, Math.min(overflow, nextWidth - CELL_MIN_WIDTH));
    result[next] = nextWidth - taken;
    overflow -= taken;
  }
  if (overflow > 0) width = Math.max(CELL_MIN_WIDTH, width - overflow);
  else if (-overflow <= SNAP_DISTANCE_PX) width -= overflow;
  result[col] = width;
  return result;
}

interface Border {
  /** Position of the table node. */
  readonly tablePos: number;
  /** The column whose right border it is. */
  readonly col: number;
  readonly wrapper: HTMLElement;
  readonly table: HTMLTableElement;
  /** Where it is on screen. */
  readonly x: number;
}

interface Drag {
  readonly border: Border;
  readonly startX: number;
  readonly widths: readonly number[];
  readonly available: number;
  current: number[];
}

/** The border near the pointer: the right border of the cell under it, or of the one before. */
function borderAt(view: EditorView, event: MouseEvent): Border | null {
  if (!(event.target instanceof Element)) return null;
  const cellDom = event.target.closest("td, th");
  const table = cellDom?.closest("table");
  const wrapper = table?.parentElement;
  if (!cellDom || !table || !wrapper || !view.dom.contains(table)) return null;
  const rect = cellDom.getBoundingClientRect();
  const nearRight = Math.abs(event.clientX - rect.right) <= GRAB_DISTANCE_PX;
  const nearLeft = Math.abs(event.clientX - rect.left) <= GRAB_DISTANCE_PX;
  if (!nearRight && !nearLeft) return null;
  const cellPos = view.posAtDOM(cellDom, 0) - 1;
  const $cell = view.state.doc.resolve(cellPos);
  const tableNode = $cell.node(-1);
  if (tableNode.type.spec.tableRole !== "table") return null;
  const found = TableMap.get(tableNode).findCell(cellPos - $cell.start(-1));
  const col = nearRight ? found.right - 1 : found.left - 1;
  if (col < 0) return null;
  const x = nearRight ? rect.right : rect.left;
  return { tablePos: $cell.before(-1), col, wrapper, table, x };
}

/**
 * The width of each column: the stored one, else the rendered one (from a cell that has the
 * column to itself). Stored widths are exact; rendered ones are off by a border's pixel.
 */
function columnWidths(view: EditorView, tablePos: number, table: PmNode): number[] {
  const map = TableMap.get(table);
  const widths: number[] = [];
  for (let col = 0; col < map.width; col++) {
    let width = 0;
    for (let row = 0; row < map.height && !width; row++) {
      const cellPos = map.map[row * map.width + col];
      if (cellPos === undefined) continue;
      const cell = table.nodeAt(cellPos);
      if (cell?.attrs.colspan !== 1) continue;
      const stored: unknown = cell.attrs.colwidth;
      if (Array.isArray(stored) && typeof stored[0] === "number" && stored[0] > 0) {
        width = stored[0];
        break;
      }
      const dom = view.nodeDOM(tablePos + 1 + cellPos);
      if (dom instanceof HTMLElement) width = dom.getBoundingClientRect().width;
    }
    widths.push(width || CELL_MIN_WIDTH);
  }
  return widths;
}

/** Stores `widths` as every cell's `colwidth`. */
function commit(view: EditorView, tablePos: number, widths: readonly number[]): void {
  const table = view.state.doc.nodeAt(tablePos);
  if (!table) return;
  const map = TableMap.get(table);
  const tr = view.state.tr;
  const seen = new Set<number>();
  for (const cellPos of map.map) {
    if (seen.has(cellPos)) continue;
    seen.add(cellPos);
    const cell = table.nodeAt(cellPos);
    if (!cell) continue;
    const { left, right } = map.findCell(cellPos);
    const colwidth = widths.slice(left, right);
    const stored: unknown = cell.attrs.colwidth;
    if (Array.isArray(stored) && stored.join() === colwidth.join()) continue;
    tr.setNodeMarkup(tablePos + 1 + cellPos, undefined, { ...cell.attrs, colwidth });
  }
  if (tr.docChanged) view.dispatch(tr);
}

/** Shows `widths` without a transaction while dragging (the table view ignores these styles). */
function preview(table: HTMLTableElement, widths: readonly number[]): void {
  const cols = table.querySelectorAll(":scope > colgroup > col");
  widths.forEach((width, i) => {
    const col = cols[i];
    if (col instanceof HTMLElement) col.style.width = `${width}px`;
  });
  table.style.width = `${widths.reduce((sum, width) => sum + width, 0)}px`;
  table.style.minWidth = "";
}

export function columnResizePlugin(): Plugin {
  const line = document.createElement("div");
  line.dataset.editorOverlay = "";
  line.className = "table-resize-line";
  line.hidden = true;
  let hovered: Border | null = null;
  let drag: Drag | null = null;

  function show(border: Border, x: number): void {
    const rect = border.table.getBoundingClientRect();
    line.style.left = `${x - 1}px`;
    line.style.top = `${rect.top}px`;
    line.style.height = `${rect.height}px`;
    line.hidden = false;
  }

  function hide(view: EditorView): void {
    hovered = null;
    line.hidden = true;
    view.dom.classList.remove("resize-cursor");
  }

  /** The x of the dragged column's right border. */
  function borderX(d: Drag): number {
    const left = d.border.table.getBoundingClientRect().left;
    return left + d.current.slice(0, d.border.col + 1).reduce((sum, width) => sum + width, 0);
  }

  function startDrag(view: EditorView, border: Border, event: MouseEvent): void {
    const table = view.state.doc.nodeAt(border.tablePos);
    if (!table) return;
    const widths = columnWidths(view, border.tablePos, table);
    // The table's own border is a pixel wider than its columns.
    const available = border.wrapper.clientWidth - 1;
    const d: Drag = { border, startX: event.clientX, widths, available, current: [...widths] };
    drag = d;
    document.body.style.cursor = "col-resize";
    const move = (moved: MouseEvent) => {
      // Released outside the window, where no mouseup reached us.
      if (moved.buttons === 0) {
        finish();
        return;
      }
      const wanted = (d.widths[border.col] ?? CELL_MIN_WIDTH) + moved.clientX - d.startX;
      d.current = resizedWidths(d.widths, border.col, wanted, d.available);
      preview(border.table, d.current);
      show(border, borderX(d));
    };
    const finish = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", finish);
      document.body.style.cursor = "";
      drag = null;
      commit(view, border.tablePos, d.current);
      hide(view);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", finish);
    show(border, borderX(d));
  }

  return new Plugin({
    view(view) {
      document.body.append(line);
      const onScroll = () => {
        if (!drag) hide(view);
      };
      window.addEventListener("scroll", onScroll, true);
      return {
        destroy() {
          window.removeEventListener("scroll", onScroll, true);
          line.remove();
        },
      };
    },
    props: {
      handleDOMEvents: {
        mousemove(view, event) {
          if (drag || !view.editable) return false;
          const border = borderAt(view, event);
          if (!border) {
            if (hovered) hide(view);
            return false;
          }
          hovered = border;
          view.dom.classList.add("resize-cursor");
          show(border, border.x);
          return false;
        },
        mouseleave(view) {
          if (!drag && hovered) hide(view);
          return false;
        },
        mousedown(view, event) {
          if (!hovered || drag || event.button !== 0) return false;
          event.preventDefault();
          startDrag(view, hovered, event);
          return true;
        },
      },
    },
  });
}
