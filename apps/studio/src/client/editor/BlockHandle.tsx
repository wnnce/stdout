import type { Editor } from "@tiptap/core";
import DragHandle from "@tiptap/extension-drag-handle-react";
import type { Node as PmNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { TURN_INTO } from "./blocks";

interface Target {
  node: PmNode;
  pos: number;
}

/** Types whose content can be converted with the "turn into" commands. */
const CONVERTIBLE = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "callout",
  "codeBlock",
]);

/**
 * The handle left of the hovered block: "+" adds a block below (and opens the slash menu),
 * the grip drags the block or opens its menu.
 */
export function BlockHandle({ editor }: { editor: Editor }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  function addBelow() {
    if (!target) return;
    const after = target.pos + target.node.nodeSize;
    editor
      .chain()
      .insertContentAt(after, { type: "paragraph", content: [{ type: "text", text: "/" }] })
      .focus(after + 2)
      .run();
  }

  function selectTarget() {
    if (!target) return;
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, target.pos)),
    );
  }

  function duplicate() {
    if (!target) return;
    editor
      .chain()
      .insertContentAt(target.pos + target.node.nodeSize, target.node.toJSON())
      .run();
  }

  function remove() {
    if (!target) return;
    editor
      .chain()
      .deleteRange({ from: target.pos, to: target.pos + target.node.nodeSize })
      .focus()
      .run();
  }

  function turnInto(run: (typeof TURN_INTO)[number]["run"]) {
    if (!target) return;
    run(
      editor
        .chain()
        .focus()
        .setTextSelection(target.pos + 1),
    ).run();
  }

  return (
    <DragHandle
      editor={editor}
      onNodeChange={({ node, pos }) => {
        // Keep the current target while its menu is open, or the menu would act on another block.
        if (!menuOpen) setTarget(node ? { node, pos } : null);
      }}
    >
      <div className="flex items-center gap-0.5 pr-1">
        <button
          type="button"
          title="在下方添加"
          aria-label="在下方添加"
          onClick={addBelow}
          className="flex size-6 cursor-pointer items-center justify-center rounded-md text-fg-faint transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <Plus className="size-4" />
        </button>
        <Menu open={menuOpen} onOpenChange={setMenuOpen}>
          <MenuTrigger asChild>
            <button
              type="button"
              title="拖动或点击打开菜单"
              aria-label="块菜单"
              onMouseDown={selectTarget}
              className="flex h-6 w-5 cursor-grab items-center justify-center rounded-md text-fg-faint transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring active:cursor-grabbing"
            >
              <GripVertical className="size-4" />
            </button>
          </MenuTrigger>
          <MenuContent
            side="left"
            align="start"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {target && CONVERTIBLE.has(target.node.type.name) ? (
              <>
                <MenuLabel>转换为</MenuLabel>
                {TURN_INTO.map((item) => {
                  const Icon = item.icon;
                  return (
                    <MenuItem key={item.key} onSelect={() => turnInto(item.run)}>
                      <Icon />
                      {item.title}
                    </MenuItem>
                  );
                })}
                <MenuSeparator />
              </>
            ) : null}
            <MenuItem onSelect={duplicate}>
              <Copy />
              复制
            </MenuItem>
            <MenuItem danger onSelect={remove}>
              <Trash2 />
              删除
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </DragHandle>
  );
}
