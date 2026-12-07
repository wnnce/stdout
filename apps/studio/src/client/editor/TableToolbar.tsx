import type { Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { BubbleMenu } from "@tiptap/react/menus";
import type { ReactNode } from "react";

const tableMenuKey = new PluginKey("tableMenu");

function Action({
  onClick,
  children,
  danger,
}: {
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={
        danger
          ? "h-7 cursor-pointer rounded-md px-2 text-caption font-medium text-danger-text transition-colors outline-none hover:bg-danger-soft focus-visible:ring-2 focus-visible:ring-focus-ring"
          : "h-7 cursor-pointer rounded-md px-2 text-caption font-medium text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
      }
    >
      {children}
    </button>
  );
}

/** Row and column actions, shown while the cursor is in a table. */
export function TableToolbar({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={tableMenuKey}
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: e, state }) =>
        e.isEditable && state.selection.empty && e.isActive("table")
      }
      getReferencedVirtualElement={() => {
        const { node } = editor.view.domAtPos(editor.state.selection.from);
        const element = node instanceof Element ? node : node.parentElement;
        const table = element?.closest("table");
        return table ? { getBoundingClientRect: () => table.getBoundingClientRect() } : null;
      }}
      className="flex items-center gap-0.5 rounded-lg border border-border bg-elevated p-1 shadow-popover"
    >
      <Action onClick={() => editor.chain().focus().addRowAfter().run()}>加一行</Action>
      <Action onClick={() => editor.chain().focus().addColumnAfter().run()}>加一列</Action>
      <Action onClick={() => editor.chain().focus().deleteRow().run()}>删除行</Action>
      <Action onClick={() => editor.chain().focus().deleteColumn().run()}>删除列</Action>
      <Action onClick={() => editor.chain().focus().toggleHeaderRow().run()}>表头</Action>
      <span className="mx-0.5 h-3.5 w-px bg-border" />
      <Action danger onClick={() => editor.chain().focus().deleteTable().run()}>
        删除表格
      </Action>
    </BubbleMenu>
  );
}
