/** Keyboard behaviour: ProseMirror's base keymap plus lists, code, tables and chunk edges. */
import {
  baseKeymap,
  chainCommands,
  deleteSelection,
  exitCode,
  joinBackward,
  joinTextblockBackward,
  joinForward,
  selectNodeBackward,
  selectNodeForward,
  setBlockType,
} from "prosemirror-commands";
import { redo, undo } from "prosemirror-history";
import { undoInputRule } from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import { liftListItem, sinkListItem, splitListItem } from "prosemirror-schema-list";
import { type Command, type Plugin, TextSelection } from "prosemirror-state";
import { goToNextCell } from "prosemirror-tables";
import { backwardAcrossChunks, forwardAcrossChunks } from "./chunks";
import { editSelectedMath } from "./nodes/math";
import { toggleBold, toggleCode, toggleItalic, toggleStrike, toggleUnderline } from "./commands";
import { nodeTypes } from "./schema";
import { enterInCell } from "./table/commands";

const CODE_INDENT = "  ";

const insertHardBreak: Command = (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(nodeTypes.hardBreak.create()).scrollIntoView());
  return true;
};

/** Backspace at the start of a list item's first paragraph takes the item out of the list. */
const liftAtItemStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.depth < 2) return false;
  const item = $from.node(-1);
  if (item.type !== nodeTypes.listItem && item.type !== nodeTypes.taskItem) return false;
  if ($from.index(-1) !== 0) return false;
  return liftListItem(item.type)(state, dispatch);
};

/** Blocks whose last text a paragraph after them joins on Backspace, instead of being wrapped in. */
const JOIN_INTO = new Set([
  nodeTypes.bulletList,
  nodeTypes.orderedList,
  nodeTypes.taskList,
  nodeTypes.blockquote,
  nodeTypes.callout,
]);

/**
 * Backspace at the start of a paragraph right after a list, quote or callout joins its text to
 * the end of the last line there (an empty paragraph just goes). ProseMirror's own `joinBackward`
 * would wrap the paragraph into a new list item instead, bringing the number back.
 */
const joinIntoBlockAbove: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.parent.type !== nodeTypes.paragraph) return false;
  const index = $from.index(-1);
  const before = index > 0 ? $from.node(-1).child(index - 1) : null;
  if (!before || !JOIN_INTO.has(before.type)) return false;
  return joinTextblockBackward(state, dispatch, view);
};

/** Joining backwards: into the block above where that reads right, ProseMirror's way otherwise. */
export const joinBack: Command = chainCommands(joinIntoBlockAbove, joinBackward);

/** Backspace at the start of a heading or code block turns it into a paragraph first. */
const plainAtTextblockStart: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0) return false;
  const type = $from.parent.type;
  if (type !== nodeTypes.heading && type !== nodeTypes.codeBlock) return false;
  return setBlockType(nodeTypes.paragraph)(state, dispatch);
};

/** Enter on the third empty line at the end of a code block leaves it. */
const exitCodeOnTripleEnter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.type.spec.code) return false;
  if ($from.parentOffset !== $from.parent.content.size) return false;
  if (!$from.parent.textContent.endsWith("\n\n")) return false;
  if (dispatch) {
    const tr = state.tr.delete($from.pos - 2, $from.pos);
    const after = tr.mapping.map($from.after());
    tr.insert(after, nodeTypes.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, after + 1));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

const indentCode: Command = (state, dispatch) => {
  if (!state.selection.$from.parent.type.spec.code) return false;
  dispatch?.(state.tr.insertText(CODE_INDENT).scrollIntoView());
  return true;
};

/** Shift-Tab in code removes up to one indentation from the start of the cursor's line. */
const outdentCode: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.type.spec.code) return false;
  const text = $from.parent.textContent;
  const lineStart = text.lastIndexOf("\n", $from.parentOffset - 1) + 1;
  const spaces = /^ {0,2}/.exec(text.slice(lineStart))?.[0].length ?? 0;
  if (spaces > 0 && dispatch) {
    const at = $from.start() + lineStart;
    dispatch(state.tr.delete(at, at + spaces));
  }
  return true;
};

export function keymapPlugins(): Plugin[] {
  const backspace = chainCommands(
    undoInputRule,
    deleteSelection,
    liftAtItemStart,
    plainAtTextblockStart,
    backwardAcrossChunks(joinBack),
    joinBack,
    selectNodeBackward,
  );
  const del = chainCommands(
    deleteSelection,
    forwardAcrossChunks(joinForward),
    joinForward,
    selectNodeForward,
  );
  return [
    keymap({
      "Mod-z": undo,
      "Shift-Mod-z": redo,
      "Mod-y": redo,
      "Mod-b": toggleBold,
      "Mod-i": toggleItalic,
      "Mod-u": toggleUnderline,
      "Mod-Shift-x": toggleStrike,
      "Mod-e": toggleCode,
      Enter: chainCommands(
        editSelectedMath,
        enterInCell,
        splitListItem(nodeTypes.listItem),
        splitListItem(nodeTypes.taskItem, { checked: false }),
        exitCodeOnTripleEnter,
      ),
      "Shift-Enter": chainCommands(exitCode, insertHardBreak),
      "Mod-Enter": exitCode,
      Tab: chainCommands(
        goToNextCell(1),
        sinkListItem(nodeTypes.listItem),
        sinkListItem(nodeTypes.taskItem),
        indentCode,
      ),
      "Shift-Tab": chainCommands(
        goToNextCell(-1),
        liftListItem(nodeTypes.listItem),
        liftListItem(nodeTypes.taskItem),
        outdentCode,
      ),
      Backspace: backspace,
      "Mod-Backspace": backspace,
      "Shift-Backspace": backspace,
      Delete: del,
      "Mod-Delete": del,
    }),
    keymap(baseKeymap),
  ];
}
