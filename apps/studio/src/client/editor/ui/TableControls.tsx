import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GripHorizontal,
  GripVertical,
  Heading,
  Plus,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
} from "lucide-react";
import type { Command, EditorState } from "prosemirror-state";
import {
  CellSelection,
  deleteTable,
  mergeCells,
  setCellAttr,
  splitCell,
  TableMap,
  toggleHeaderColumn,
  toggleHeaderRow,
} from "prosemirror-tables";
import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { notify } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { sequence } from "../commands";
import { type EditorController, shallowEqual, useEditorValue } from "../controller";
import type { CellAlign } from "../schema";
import {
  alignColumn,
  columnAlign,
  hasMergedCells,
  insertColumnLeft,
  insertColumnRight,
  insertRowAbove,
  insertRowBelow,
  moveColumn,
  moveRow,
  removeColumn,
  removeRow,
  selectLine,
  tableAt,
} from "../table/commands";
import { Floating, virtualAnchor } from "./Floating";

/** A cell the pointer is over: its table and its row and column. */
interface Hover {
  readonly table: number;
  readonly row: number;
  readonly col: number;
}

/** How far outside a table the pointer may go (toward the handles) and keep them. */
const KEEP_PX = 36;
/** Pointer travel before pressing a handle becomes dragging it. */
const DRAG_START_PX = 4;
const GRIP_PX = 16;

function cellAt(controller: EditorController, target: EventTarget | null): Hover | null {
  const view = controller.view;
  if (!(target instanceof Element) || !view) return null;
  const cell = target.closest("td, th");
  if (!cell || !view.dom.contains(cell)) return null;
  const $pos = view.state.doc.resolve(view.posAtDOM(cell, 0));
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type.spec.tableRole !== "table") continue;
    const table = $pos.before(depth);
    const cellPos = $pos.before(depth + 2);
    const rect = TableMap.get(node).findCell(cellPos - table - 1);
    return { table, row: rect.top, col: rect.left };
  }
  return null;
}

/** The element of the cell at row `row`, column `col`. */
function cellElement(
  controller: EditorController,
  hover: Hover,
  row: number,
  col: number,
): HTMLElement | null {
  const view = controller.view;
  const table = view && tableAt(view.state, hover.table);
  const offset = table?.map.map[row * table.map.width + col];
  if (!view || offset === undefined) return null;
  const dom = view.nodeDOM(hover.table + 1 + offset);
  return dom instanceof HTMLElement ? dom : null;
}

function tableElement(controller: EditorController, hover: Hover): HTMLElement | null {
  const dom = controller.view?.nodeDOM(hover.table);
  return dom instanceof HTMLElement ? (dom.querySelector("table") ?? dom) : null;
}

interface Drag {
  readonly axis: "row" | "col";
  readonly from: number;
  readonly startX: number;
  readonly startY: number;
  /** Midpoints of the rows (or columns), in viewport coordinates. */
  readonly middles: readonly number[];
  readonly bounds: readonly (readonly [number, number])[];
  active: boolean;
  slot: number;
}

const ITEM_ICON = "size-4";

function Item({
  onSelect,
  icon,
  children,
  danger,
}: {
  onSelect: () => void;
  icon: ReactNode;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <MenuItem danger={danger ?? false} onSelect={onSelect}>
      {icon}
      {children}
    </MenuItem>
  );
}

/** Merge, split and align for selected cells. */
function CellToolbar({ controller }: { controller: EditorController }) {
  const selected = useEditorValue(controller, selectCells);
  const [anchor] = useState(() =>
    virtualAnchor(() => {
      const view = controller.view;
      const selection = view?.state.selection;
      if (!view || !(selection instanceof CellSelection)) return null;
      const rects: DOMRect[] = [];
      selection.forEachCell((_node, pos) => {
        const dom = view.nodeDOM(pos);
        if (dom instanceof HTMLElement) rects.push(dom.getBoundingClientRect());
      });
      if (rects.length === 0) return null;
      const left = Math.min(...rects.map((r) => r.left));
      const top = Math.min(...rects.map((r) => r.top));
      const right = Math.max(...rects.map((r) => r.right));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      return new DOMRect(left, top, right - left, bottom - top);
    }),
  );
  if (!selected) return null;
  function run(command: Command) {
    const view = controller.view;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
  }
  const button =
    "flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-caption font-medium text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5";
  return (
    <Floating anchor={anchor} placement="top">
      <div className="flex items-center gap-0.5 rounded-lg border border-border bg-elevated p-1 shadow-popover">
        <button
          type="button"
          className={button}
          disabled={!selected.canMerge}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => run(mergeCells)}
        >
          <TableCellsMerge />
          合并
        </button>
        <button
          type="button"
          className={button}
          disabled={!selected.canSplit}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => run(splitCell)}
        >
          <TableCellsSplit />
          拆分
        </button>
        <span className="mx-0.5 h-3.5 w-px bg-border" />
        {(
          [
            ["left", AlignLeft, "左对齐"],
            ["center", AlignCenter, "居中"],
            ["right", AlignRight, "右对齐"],
          ] as const
        ).map(([align, Icon, label]) => (
          <button
            key={align}
            type="button"
            title={label}
            aria-label={label}
            className={button}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(setCellAttr("align", align === "left" ? null : align))}
          >
            <Icon />
          </button>
        ))}
      </div>
    </Floating>
  );
}

function selectCells(state: EditorState): { canMerge: boolean; canSplit: boolean } | null {
  if (!(state.selection instanceof CellSelection)) return null;
  return { canMerge: mergeCells(state), canSplit: splitCell(state) };
}

/**
 * Handles for the table under the pointer: a grip left of the row and above the column (click
 * for its menu, drag to move it), and "+" buttons that insert a row below or a column right.
 */
export function TableControls({ controller }: { controller: EditorController }) {
  const [hover, setHover] = useState<Hover | null>(null);
  const [menu, setMenu] = useState<"row" | "col" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const rowGrip = useRef<HTMLButtonElement>(null);
  const colGrip = useRef<HTMLButtonElement>(null);
  const rowPlus = useRef<HTMLButtonElement>(null);
  const colPlus = useRef<HTMLButtonElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const current = useRef<Hover | null>(null);
  const menuOpen = useRef(false);

  function show(next: Hover | null) {
    if (menuOpen.current || drag.current) return;
    current.current = next;
    setHover((previous) => (shallowEqual(previous, next) ? previous : next));
  }

  /** Writes the handles' positions: the table moves with edits, scrolling and resizing. */
  function place() {
    const at = current.current;
    const box = root.current?.getBoundingClientRect();
    if (!at || !box) return;
    const table = tableElement(controller, at)?.getBoundingClientRect();
    const rowCell = cellElement(controller, at, at.row, at.col)
      ?.closest("tr")
      ?.getBoundingClientRect();
    const colCell = cellElement(controller, at, 0, at.col)?.getBoundingClientRect();
    if (!table || !rowCell || !colCell) return;
    const set = (el: HTMLElement | null, style: Record<string, number>) => {
      if (!el) return;
      for (const [key, value] of Object.entries(style)) el.style.setProperty(key, `${value}px`);
    };
    set(rowGrip.current, {
      left: table.left - box.left - GRIP_PX - 2,
      top: rowCell.top - box.top,
      height: rowCell.height,
    });
    set(colGrip.current, {
      left: colCell.left - box.left,
      top: table.top - box.top - GRIP_PX - 2,
      width: colCell.width,
    });
    set(rowPlus.current, {
      left: table.left - box.left - GRIP_PX - 2,
      top: rowCell.bottom - box.top - 8,
    });
    set(colPlus.current, {
      left: colCell.right - box.left - 8,
      top: table.top - box.top - GRIP_PX - 2,
    });
  }

  const showEvent = useEffectEvent(show);
  const placeEvent = useEffectEvent(place);

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const found = cellAt(controller, event.target);
      if (found) return showEvent(found);
      const at = current.current;
      if (!at) return;
      if (event.target instanceof Element && root.current?.contains(event.target)) return;
      const rect = tableElement(controller, at)?.getBoundingClientRect();
      const near =
        rect &&
        event.clientX > rect.left - KEEP_PX &&
        event.clientX < rect.right + KEEP_PX &&
        event.clientY > rect.top - KEEP_PX &&
        event.clientY < rect.bottom + KEEP_PX;
      if (!near) showEvent(null);
    };
    const onScroll = () => placeEvent();
    document.addEventListener("mousemove", onMove);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    const unsubscribe = controller.subscribe(() => {
      const at = current.current;
      const view = controller.view;
      if (!at || !view) return;
      const table = tableAt(view.state, at.table);
      if (!table || at.row >= table.map.height || at.col >= table.map.width) showEvent(null);
      else placeEvent();
    });
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      unsubscribe();
    };
  }, [controller]);

  useLayoutEffect(() => {
    place();
  });

  function run(command: Command) {
    const view = controller.view;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
  }

  function openMenu(kind: "row" | "col" | null) {
    menuOpen.current = kind !== null;
    setMenu(kind);
  }

  function lineRects(axis: "row" | "col"): (readonly [number, number])[] {
    const at = current.current;
    const view = controller.view;
    const table = at && view && tableAt(view.state, at.table);
    if (!at || !table) return [];
    const count = axis === "row" ? table.map.height : table.map.width;
    return Array.from({ length: count }, (_, i) => {
      const cell = cellElement(controller, at, axis === "row" ? i : 0, axis === "row" ? 0 : i);
      const rect = (axis === "row" ? cell?.closest("tr") : cell)?.getBoundingClientRect();
      if (!rect) return [0, 0] as const;
      return axis === "row"
        ? ([rect.top, rect.bottom] as const)
        : ([rect.left, rect.right] as const);
    });
  }

  function pressGrip(axis: "row" | "col", event: ReactPointerEvent<HTMLButtonElement>) {
    const at = current.current;
    if (!at || event.button !== 0) return;
    // Pressing a grip may start a drag; the menu opens on release without one (not Radix's press).
    event.preventDefault();
    const bounds = lineRects(axis);
    drag.current = {
      axis,
      from: axis === "row" ? at.row : at.col,
      startX: event.clientX,
      startY: event.clientY,
      bounds,
      middles: bounds.map(([a, b]) => (a + b) / 2),
      active: false,
      slot: axis === "row" ? at.row : at.col,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveGrip(event: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    const box = root.current?.getBoundingClientRect();
    const line = indicator.current;
    if (!d || !box || !line) return;
    const along = d.axis === "row" ? event.clientY : event.clientX;
    if (!d.active) {
      if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < DRAG_START_PX) return;
      const at = current.current;
      const view = controller.view;
      const table = at && view && tableAt(view.state, at.table);
      if (table && hasMergedCells(table.node)) {
        notify.warn("有合并单元格的表格不能拖动行列，先拆分单元格");
        drag.current = null;
        return;
      }
      d.active = true;
    }
    d.slot = d.middles.filter((middle) => middle < along).length;
    const edge = d.slot < d.bounds.length ? d.bounds[d.slot]?.[0] : d.bounds.at(-1)?.[1];
    const table =
      current.current && tableElement(controller, current.current)?.getBoundingClientRect();
    if (edge === undefined || !table) return;
    line.style.display = "block";
    if (d.axis === "row") {
      Object.assign(line.style, {
        left: `${table.left - box.left}px`,
        width: `${table.width}px`,
        top: `${edge - box.top - 1}px`,
        height: "2px",
      });
    } else {
      Object.assign(line.style, {
        top: `${table.top - box.top}px`,
        height: `${table.height}px`,
        left: `${edge - box.left - 1}px`,
        width: "2px",
      });
    }
  }

  /** The pointer was taken away (a system gesture): no move, no menu. */
  function cancelGrip() {
    drag.current = null;
    if (indicator.current) indicator.current.style.display = "none";
  }

  function releaseGrip() {
    const d = drag.current;
    const at = current.current;
    drag.current = null;
    if (indicator.current) indicator.current.style.display = "none";
    if (!d || !at) return;
    if (!d.active) {
      openMenu(d.axis);
      return;
    }
    const to = d.slot > d.from ? d.slot - 1 : d.slot;
    if (to === d.from) return;
    run(d.axis === "row" ? moveRow(at.table, d.from, to) : moveColumn(at.table, d.from, to));
    show(d.axis === "row" ? { ...at, row: to } : { ...at, col: to });
  }

  const view = controller.view;
  const table = hover && view ? tableAt(view.state, hover.table) : null;
  const align = table && hover ? columnAlign(table, hover.col) : null;
  const gripClass =
    "absolute flex cursor-grab items-center justify-center rounded-sm bg-surface text-fg-faint opacity-80 transition-colors outline-none hover:bg-surface-active hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring active:cursor-grabbing [&_svg]:size-3.5";
  const plusClass =
    "absolute flex size-4 cursor-pointer items-center justify-center rounded-full border border-border bg-elevated text-fg-faint shadow-xs transition-colors outline-none hover:border-border-strong hover:text-fg [&_svg]:size-3";

  function lineAction(command: (pos: number, index: number) => Command, axis: "row" | "col") {
    if (!hover) return;
    run(command(hover.table, axis === "row" ? hover.row : hover.col));
  }

  return (
    <div ref={root} data-editor-overlay="" className="pointer-events-none absolute inset-0">
      <div ref={indicator} className="absolute z-20 hidden bg-fg-faint" />
      {hover && table ? (
        <div className="pointer-events-auto">
          <Menu open={menu === "row"} onOpenChange={(open) => openMenu(open ? "row" : null)}>
            <MenuTrigger asChild>
              <button
                ref={rowGrip}
                type="button"
                aria-label="行操作，拖动可移动"
                onPointerDown={(event) => pressGrip("row", event)}
                onPointerMove={moveGrip}
                onPointerUp={releaseGrip}
                onPointerCancel={cancelGrip}
                className={cn(gripClass, "w-4")}
              >
                <GripVertical />
              </button>
            </MenuTrigger>
            <MenuContent
              side="left"
              align="start"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <Item
                icon={<ArrowUp className={ITEM_ICON} />}
                onSelect={() => lineAction(insertRowAbove, "row")}
              >
                在上方插入行
              </Item>
              <Item
                icon={<ArrowDown className={ITEM_ICON} />}
                onSelect={() => lineAction(insertRowBelow, "row")}
              >
                在下方插入行
              </Item>
              <MenuSeparator />
              <Item
                icon={<ArrowUp className={ITEM_ICON} />}
                onSelect={() => run(moveRow(hover.table, hover.row, hover.row - 1))}
              >
                上移
              </Item>
              <Item
                icon={<ArrowDown className={ITEM_ICON} />}
                onSelect={() => run(moveRow(hover.table, hover.row, hover.row + 1))}
              >
                下移
              </Item>
              {hover.row === 0 && (
                <Item
                  icon={<Heading className={ITEM_ICON} />}
                  onSelect={() =>
                    run(sequence(selectLine(hover.table, { row: 0 }), toggleHeaderRow))
                  }
                >
                  切换表头行
                </Item>
              )}
              <MenuSeparator />
              <Item
                danger
                icon={<Trash2 className={ITEM_ICON} />}
                onSelect={() => lineAction(removeRow, "row")}
              >
                删除行
              </Item>
              <Item
                danger
                icon={<Trash2 className={ITEM_ICON} />}
                onSelect={() => run(sequence(selectLine(hover.table, { row: 0 }), deleteTable))}
              >
                删除表格
              </Item>
            </MenuContent>
          </Menu>
          <Menu open={menu === "col"} onOpenChange={(open) => openMenu(open ? "col" : null)}>
            <MenuTrigger asChild>
              <button
                ref={colGrip}
                type="button"
                aria-label="列操作，拖动可移动"
                onPointerDown={(event) => pressGrip("col", event)}
                onPointerMove={moveGrip}
                onPointerUp={releaseGrip}
                onPointerCancel={cancelGrip}
                className={cn(gripClass, "h-4")}
              >
                <GripHorizontal />
              </button>
            </MenuTrigger>
            <MenuContent
              side="top"
              align="start"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <Item
                icon={<ArrowLeft className={ITEM_ICON} />}
                onSelect={() => lineAction(insertColumnLeft, "col")}
              >
                在左侧插入列
              </Item>
              <Item
                icon={<ArrowRight className={ITEM_ICON} />}
                onSelect={() => lineAction(insertColumnRight, "col")}
              >
                在右侧插入列
              </Item>
              <MenuSeparator />
              <Item
                icon={<ArrowLeft className={ITEM_ICON} />}
                onSelect={() => run(moveColumn(hover.table, hover.col, hover.col - 1))}
              >
                左移
              </Item>
              <Item
                icon={<ArrowRight className={ITEM_ICON} />}
                onSelect={() => run(moveColumn(hover.table, hover.col, hover.col + 1))}
              >
                右移
              </Item>
              <MenuSeparator />
              <MenuLabel>对齐</MenuLabel>
              {(
                [
                  [null, AlignLeft, "左对齐"],
                  ["center", AlignCenter, "居中"],
                  ["right", AlignRight, "右对齐"],
                ] as readonly [CellAlign | null, typeof AlignLeft, string][]
              ).map(([value, Icon, label]) => (
                <Item
                  key={label}
                  icon={<Icon className={ITEM_ICON} />}
                  onSelect={() => run(alignColumn(hover.table, hover.col, value))}
                >
                  {label}
                  {(align ?? null) === value && <Check className="ml-auto size-4" />}
                </Item>
              ))}
              {hover.col === 0 && (
                <>
                  <MenuSeparator />
                  <Item
                    icon={<Heading className={ITEM_ICON} />}
                    onSelect={() =>
                      run(sequence(selectLine(hover.table, { col: 0 }), toggleHeaderColumn))
                    }
                  >
                    切换表头列
                  </Item>
                </>
              )}
              <MenuSeparator />
              <Item
                danger
                icon={<Trash2 className={ITEM_ICON} />}
                onSelect={() => lineAction(removeColumn, "col")}
              >
                删除列
              </Item>
            </MenuContent>
          </Menu>
          <button
            ref={rowPlus}
            type="button"
            title="在下方插入行"
            aria-label="在下方插入行"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => lineAction(insertRowBelow, "row")}
            className={plusClass}
          >
            <Plus />
          </button>
          <button
            ref={colPlus}
            type="button"
            title="在右侧插入列"
            aria-label="在右侧插入列"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => lineAction(insertColumnRight, "col")}
            className={plusClass}
          >
            <Plus />
          </button>
        </div>
      ) : null}
      <CellToolbar controller={controller} />
    </div>
  );
}
