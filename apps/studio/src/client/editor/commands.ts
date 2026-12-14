/**
 * Editing commands shared by the slash menu, the bubble toolbar, the block handle and the keymap.
 * Everything is a plain ProseMirror `Command`.
 */
import { type BlockColor, DEFAULT_CALLOUT } from "@blog/document/constants";
import { lift, setBlockType, toggleMark, wrapIn } from "prosemirror-commands";
import type { Attrs, MarkType, Node as PmNode, NodeType, ResolvedPos } from "prosemirror-model";
import { liftListItem, wrapInList } from "prosemirror-schema-list";
import {
  type Command,
  type EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { StepMap } from "prosemirror-transform";
import { openNextMath } from "./nodes/math";
import { openNextMermaidInSource } from "./nodes/mermaid";
import { markTypes, nodeTypes } from "./schema";

/**
 * Runs `commands` one after the other, each on the state the previous ones left, as one
 * transaction (one undo step). Commands that do not apply are skipped; false when none applied.
 */
export function sequence(...commands: Command[]): Command {
  return (state, dispatch, view) => {
    let current = state;
    const tr = state.tr;
    let applied = false;
    for (const command of commands) {
      command(
        current,
        (inner) => {
          for (const step of inner.steps) tr.step(step);
          tr.setSelection(inner.selection.map(tr.doc, StepMap.empty));
          if (inner.storedMarksSet) tr.setStoredMarks(inner.storedMarks);
          current = current.apply(inner);
          applied = true;
        },
        view,
      );
    }
    if (!applied) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

/** Runs `command` as long as it applies (at most `limit` times), as one transaction. */
export function repeat(command: Command, limit = 10): Command {
  return sequence(...Array.from({ length: limit }, () => command));
}

/** The nearest ancestor of the selection's start that is one of `types`, with its position. */
export function ancestor(
  $pos: ResolvedPos,
  types: readonly NodeType[],
): { node: PmNode; pos: number; depth: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (types.includes(node.type)) return { node, pos: $pos.before(depth), depth };
  }
  return null;
}

const LISTS = [nodeTypes.bulletList, nodeTypes.orderedList, nodeTypes.taskList];
const ITEMS = [nodeTypes.listItem, nodeTypes.taskItem];

/** Takes the selected blocks out of every list around them. */
export const unwrapLists: Command = repeat((state, dispatch) =>
  ITEMS.some((item) => liftListItem(item)(state, dispatch)),
);

/** Turns the selected textblocks into `type`, leaving lists first (list items start with a paragraph). */
function setTextblock(type: NodeType, attrs?: Attrs): Command {
  return sequence(unwrapLists, setBlockType(type, attrs));
}

/** A list of `type` around the selection: wraps, converts another list, or unwraps the same. */
function toggleList(type: NodeType): Command {
  return (state, dispatch) => {
    const list = ancestor(state.selection.$from, LISTS);
    if (list?.node.type === type) return unwrapLists(state, dispatch);
    if (list) {
      if (!dispatch) return true;
      // The list and its items change type together (each alone would be invalid content).
      const item = type === nodeTypes.taskList ? nodeTypes.taskItem : nodeTypes.listItem;
      const items: PmNode[] = [];
      list.node.forEach((child) => {
        items.push(
          item.create(item === nodeTypes.taskItem ? { checked: false } : null, child.content),
        );
      });
      const converted = type.create(type === nodeTypes.orderedList ? { start: 1 } : null, items);
      const tr = state.tr.replaceWith(list.pos, list.pos + list.node.nodeSize, converted);
      dispatch(tr.setSelection(state.selection.map(tr.doc, tr.mapping)));
      return true;
    }
    return wrapInList(type)(state, dispatch);
  };
}

/** A blockquote or callout around the selection: wraps, or lifts out of the same. */
function toggleWrap(type: NodeType, attrs?: Attrs): Command {
  return (state, dispatch) => {
    if (ancestor(state.selection.$from, [type])) return lift(state, dispatch);
    return sequence(unwrapLists, wrapIn(type, attrs))(state, dispatch);
  };
}

function toggleTextblock(type: NodeType, attrs?: Attrs): Command {
  return (state, dispatch) => {
    const { $from } = state.selection;
    const same = $from.parent.type === type && (!attrs || $from.parent.hasMarkup(type, attrs));
    return same
      ? setBlockType(nodeTypes.paragraph)(state, dispatch)
      : setTextblock(type, attrs)(state, dispatch);
  };
}

export const toParagraph: Command = setTextblock(nodeTypes.paragraph);
export const toHeading = (level: 1 | 2 | 3): Command => setTextblock(nodeTypes.heading, { level });
export const toggleBulletList = toggleList(nodeTypes.bulletList);
export const toggleOrderedList = toggleList(nodeTypes.orderedList);
export const toggleTaskList = toggleList(nodeTypes.taskList);
export const toggleBlockquote = toggleWrap(nodeTypes.blockquote);
export const toggleCallout = toggleWrap(nodeTypes.callout, DEFAULT_CALLOUT);
export const toggleCodeBlock = toggleTextblock(nodeTypes.codeBlock);

/** Puts the cursor in the first textblock at or after `pos`, or selects the node there. */
function selectNear(tr: Transaction, pos: number): Transaction {
  const $pos = tr.doc.resolve(Math.min(pos, tr.doc.content.size));
  return tr.setSelection(TextSelection.near($pos));
}

/**
 * Inserts a block where the cursor is: it replaces an empty paragraph, or goes after the
 * current block. The cursor lands in the block (or after it, for blocks without text).
 */
export function insertBlock(node: PmNode, select: "inside" | "after" = "inside"): Command {
  return (state, dispatch) => {
    if (!dispatch) return true;
    const { $from } = state.selection;
    const tr = state.tr;
    const parent = $from.parent;
    let at: number;
    // An empty paragraph directly in a chunk is replaced; anywhere else the block goes after the
    // top-level block the cursor is in (a list item must keep its paragraph).
    if (parent.isTextblock && parent.content.size === 0 && $from.depth === 2) {
      at = $from.before();
      tr.replaceWith(at, $from.after(), node);
    } else {
      at = $from.depth > 1 ? $from.after(2) : $from.pos;
      tr.insert(at, node);
    }
    if (select === "inside") {
      selectNear(tr, at + 1);
    } else {
      const after = at + node.nodeSize;
      const next = tr.doc.resolve(after).nodeAfter;
      if (!next?.isTextblock) tr.insert(after, nodeTypes.paragraph.create());
      selectNear(tr, after + 1);
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** A table with a header row. */
export function createTable(rows: number, cols: number): PmNode {
  const cell = (type: NodeType) => type.createAndFill() as PmNode;
  const row = (type: NodeType) =>
    nodeTypes.tableRow.create(
      null,
      Array.from({ length: cols }, () => cell(type)),
    );
  return nodeTypes.table.create(null, [
    row(nodeTypes.tableHeader),
    ...Array.from({ length: rows - 1 }, () => row(nodeTypes.tableCell)),
  ]);
}

export const insertTable: Command = insertBlock(createTable(3, 3));
export const insertRule: Command = (state, dispatch) =>
  insertBlock(nodeTypes.horizontalRule.create(), "after")(state, dispatch);
export const insertMermaid: Command = (state, dispatch) => {
  if (dispatch) openNextMermaidInSource();
  return insertBlock(nodeTypes.mermaid.create({ code: "" }), "after")(state, dispatch);
};

/** An empty block formula, its editor open. */
export const insertBlockMath: Command = (state, dispatch) => {
  if (dispatch) openNextMath();
  return insertBlock(nodeTypes.blockMath.create({ latex: "" }), "after")(state, dispatch);
};

/** An empty inline formula at the cursor, its editor open. */
export const insertInlineMath: Command = (state, dispatch) => {
  if (!dispatch) return true;
  openNextMath();
  const node = nodeTypes.inlineMath.create({ latex: "" });
  dispatch(state.tr.replaceSelectionWith(node).scrollIntoView());
  return true;
};

// Marks

export const toggleBold = toggleMark(markTypes.bold);
export const toggleItalic = toggleMark(markTypes.italic);
export const toggleUnderline = toggleMark(markTypes.underline);
export const toggleStrike = toggleMark(markTypes.strike);
export const toggleCode = toggleMark(markTypes.code);

/** Whether the selection (or the stored marks at the cursor) carries `type`. */
export function markActive(state: EditorState, type: MarkType): boolean {
  const { from, $from, to, empty } = state.selection;
  if (empty) return Boolean(type.isInSet(state.storedMarks ?? $from.marks()));
  return state.doc.rangeHasMark(from, to, type);
}

/** The attributes of the first `type` mark in the selection. */
export function markAttrs(state: EditorState, type: MarkType): Attrs | null {
  const { from, to, empty, $from } = state.selection;
  if (empty) return type.isInSet(state.storedMarks ?? $from.marks())?.attrs ?? null;
  let found: Attrs | null = null;
  state.doc.nodesBetween(from, to, (node) => {
    if (found) return false;
    found = type.isInSet(node.marks)?.attrs ?? null;
    return true;
  });
  return found;
}

/** The stretch of a mark around `$pos` (a link the cursor is in), or null. */
export function markRange($pos: ResolvedPos, type: MarkType): { from: number; to: number } | null {
  const { parent, parentOffset } = $pos;
  const start = parent.childAfter(parentOffset);
  const found = start.node && type.isInSet(start.node.marks);
  if (!found) return null;
  let startIndex = $pos.index();
  let from = $pos.start() + start.offset;
  let endIndex = startIndex + 1;
  let to = from + (start.node?.nodeSize ?? 0);
  while (startIndex > 0 && found.isInSet(parent.child(startIndex - 1).marks)) {
    startIndex -= 1;
    from -= parent.child(startIndex).nodeSize;
  }
  while (endIndex < parent.childCount && found.isInSet(parent.child(endIndex).marks)) {
    to += parent.child(endIndex).nodeSize;
    endIndex += 1;
  }
  return { from, to };
}

/** The selection, or the whole mark the cursor is in. */
function targetRange(state: EditorState, type: MarkType): { from: number; to: number } | null {
  const { from, to, empty, $from } = state.selection;
  if (!empty) return { from, to };
  return markRange($from, type);
}

/** Sets `type` with `attrs` over the selection (replacing the same mark with other attributes). */
export function setMark(type: MarkType, attrs: Attrs): Command {
  return (state, dispatch) => {
    const range = targetRange(state, type);
    if (!dispatch) return true;
    if (!range) {
      dispatch(state.tr.addStoredMark(type.create(attrs)));
      return true;
    }
    dispatch(
      state.tr
        .removeMark(range.from, range.to, type)
        .addMark(range.from, range.to, type.create(attrs)),
    );
    return true;
  };
}

/** Removes `type` from the selection (or from the whole mark the cursor is in). */
export function unsetMark(type: MarkType): Command {
  return (state, dispatch) => {
    const range = targetRange(state, type);
    if (!dispatch) return true;
    dispatch(
      range ? state.tr.removeMark(range.from, range.to, type) : state.tr.removeStoredMark(type),
    );
    return true;
  };
}

export const setLink = (href: string): Command => setMark(markTypes.link, { href });
export const unsetLink: Command = unsetMark(markTypes.link);
export const setTextColor = (color: BlockColor): Command => setMark(markTypes.textColor, { color });
export const setHighlight = (color: BlockColor): Command => setMark(markTypes.highlight, { color });
export const unsetTextColor = unsetMark(markTypes.textColor);
export const unsetHighlight = unsetMark(markTypes.highlight);

// Blocks as a whole (the block handle)

/** Selects the node at `pos` (a block the handle points at). */
export function selectNode(pos: number): Command {
  return (state, dispatch) => {
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, pos)));
    return true;
  };
}

export function duplicateNode(pos: number): Command {
  return (state, dispatch) => {
    const node = state.doc.nodeAt(pos);
    if (!node) return false;
    dispatch?.(state.tr.insert(pos + node.nodeSize, node));
    return true;
  };
}

export function deleteNode(pos: number): Command {
  return (state, dispatch) => {
    const node = state.doc.nodeAt(pos);
    if (!node) return false;
    dispatch?.(state.tr.delete(pos, pos + node.nodeSize).scrollIntoView());
    return true;
  };
}

/** Inserts an empty paragraph after the block at `pos`, with the cursor in it. */
export function addParagraphAfter(pos: number, text = ""): Command {
  return (state, dispatch) => {
    const node = state.doc.nodeAt(pos);
    if (!node) return false;
    if (!dispatch) return true;
    const at = pos + node.nodeSize;
    const paragraph = nodeTypes.paragraph.create(null, text ? state.schema.text(text) : null);
    const tr = state.tr.insert(at, paragraph);
    tr.setSelection(TextSelection.create(tr.doc, at + 1 + text.length));
    dispatch(tr.scrollIntoView());
    return true;
  };
}
