/** Builds the editor's ProseMirror view: plugins, node views and clipboard handling. */
import { dropCursor } from "prosemirror-dropcursor";
import { gapCursor } from "prosemirror-gapcursor";
import { history } from "prosemirror-history";
import type { Node as PmNode } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { TableView, tableEditing } from "prosemirror-tables";
import { EditorView } from "prosemirror-view";
import { chunksPlugin, unwrapChunks } from "./chunks";
import { setLink } from "./commands";
import type { EditorController } from "./controller";
import { inputRulesPlugin } from "./input-rules";
import { keymapPlugins } from "./keymap";
import { ImageView } from "./nodes/image";
import { MermaidView } from "./nodes/mermaid";
import { BlockMathView, InlineMathView } from "./nodes/math";
import { CalloutView, CodeBlockView, PostRefView, TaskItemView } from "./nodes/simple";
import { placeholderPlugin, trailingParagraphPlugin } from "./plugins/basics";
import { codeHighlightPlugin } from "./plugins/code-highlight";
import { suggestionPlugin } from "./plugins/suggestion";
import { uploadPlugin } from "./plugins/upload";
import { schema } from "./schema";
import { CELL_MIN_WIDTH, columnResizePlugin } from "./table/resize";

const DEFAULT_PLACEHOLDER = "输入“/”插入内容，“[[”引用文章";
const URL_PATTERN = /^https?:\/\/\S+$/;

export interface EditorOptions {
  readonly doc: PmNode;
  readonly controller: EditorController;
  readonly placeholder?: string | undefined;
  readonly className: string;
  /** Called after each change to the document. */
  readonly onDocChange: () => void;
}

export function createEditorView(mount: HTMLElement, options: EditorOptions): EditorView {
  const { controller } = options;
  const state = EditorState.create({
    doc: options.doc,
    plugins: [
      chunksPlugin(),
      trailingParagraphPlugin(),
      suggestionPlugin(controller),
      inputRulesPlugin(),
      ...keymapPlugins(),
      history(),
      dropCursor({ color: "var(--tk-fg-faint)", width: 2 }),
      gapCursor(),
      // Before tableEditing: a press on a column border resizes instead of selecting cells.
      columnResizePlugin(),
      tableEditing(),
      codeHighlightPlugin(),
      placeholderPlugin(options.placeholder ?? DEFAULT_PLACEHOLDER),
      uploadPlugin(controller),
    ],
  });
  const view: EditorView = new EditorView(mount, {
    state,
    attributes: { class: options.className, spellcheck: "false" },
    nodeViews: {
      codeBlock: (node, v, getPos) => new CodeBlockView(node, v, getPos, controller),
      callout: (node, v, getPos) => new CalloutView(node, v, getPos, controller),
      taskItem: (node, v, getPos) => new TaskItemView(node, v, getPos),
      image: (node, v, getPos) => new ImageView(node, v, getPos),
      mermaid: (node, v, getPos) => new MermaidView(node, v, getPos),
      blockMath: (node, v, getPos) => new BlockMathView(node, v, getPos),
      inlineMath: (node, v, getPos) => new InlineMathView(node, v, getPos, controller),
      postRef: (node) => new PostRefView(node),
      table: (node) => new TableView(node, CELL_MIN_WIDTH),
    },
    // Chunks stay in the editor: copied and pasted slices carry only blocks.
    transformCopied: unwrapChunks,
    transformPasted: unwrapChunks,
    handlePaste(pasteView, event) {
      // A URL pasted over selected text links it.
      const text = event.clipboardData?.getData("text/plain").trim() ?? "";
      if (pasteView.state.selection.empty || !URL_PATTERN.test(text)) return false;
      return setLink(text)(pasteView.state, pasteView.dispatch);
    },
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr));
      if (tr.docChanged) options.onDocChange();
      controller.notify();
    },
  });
  return view;
}

export { schema };
