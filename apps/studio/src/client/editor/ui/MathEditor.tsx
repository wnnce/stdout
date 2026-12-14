import type { Node as PmNode } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";
import { useEffect, useRef, useState } from "react";
import type { EditorController } from "../controller";
import { popIn, popOut } from "../motion";
import { focusAtEnd, saveLatex, typeset } from "../nodes/math";
import { Floating } from "./Floating";

/** Lines the source grows to before it scrolls. */
const MAX_ROWS = 6;

/**
 * The editor of an inline formula, under it: its LaTeX, with a live preview and KaTeX's complaint
 * when the LaTeX is wrong. Enter saves, Escape leaves it as it was, a click elsewhere saves. An
 * empty formula is removed (a new one left empty is not kept).
 */
export function MathEditor({
  controller,
  pos,
  node,
  anchor,
}: {
  controller: EditorController;
  pos: number;
  node: PmNode;
  anchor: HTMLElement;
}) {
  const original = String(node.attrs.latex ?? "");
  const [latex, setLatex] = useState(original);
  const { html, error } = typeset(latex, false);
  const card = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  // Opens with the caret after the LaTeX, to go on writing.
  useEffect(() => {
    if (input.current) focusAtEnd(input.current);
    if (card.current) popIn(card.current);
  }, []);

  function close(save: boolean, moveCursor: boolean) {
    if (card.current) popOut(card.current);
    controller.openNodeMenu(null);
    const view = controller.view;
    if (!view) return;
    // Cancelling a new, still empty formula removes it too.
    if (save || !original.trim()) saveLatex(view, pos, save ? latex : "");
    if (!moveCursor) return;
    // After the formula, or where it was when it was removed.
    const target = view.state.doc.nodeAt(pos)?.type === node.type ? pos + 1 : pos;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, target)));
    view.focus();
  }

  return (
    <Floating anchor={anchor} placement="bottom-start" onDismiss={() => close(true, false)}>
      <div
        ref={card}
        className="w-80 space-y-2 rounded-lg border border-border bg-elevated p-2.5 shadow-popover"
      >
        <textarea
          ref={input}
          value={latex}
          rows={Math.min(MAX_ROWS, latex.split("\n").length)}
          spellCheck={false}
          aria-label="LaTeX 行内公式"
          placeholder="输入 LaTeX，如 x^2"
          onChange={(event) => setLatex(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              close(true, true);
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close(false, true);
            }
          }}
          className="block w-full resize-none rounded-md border border-border bg-canvas px-2 py-1.5 font-mono text-small text-fg outline-none placeholder:text-fg-faint focus:border-border-strong"
        />
        <div className="min-h-7 overflow-x-auto rounded-md bg-surface px-2 py-1 text-center">
          {latex.trim() ? (
            // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX's output for the author's own LaTeX
            <span dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <span className="text-caption text-fg-faint">预览</span>
          )}
        </div>
        {error && <p className="text-caption break-words text-danger-text">{error}</p>}
        <p className="text-caption text-fg-faint">Enter 保存，Shift+Enter 换行，Esc 取消</p>
      </div>
    </Floating>
  );
}
