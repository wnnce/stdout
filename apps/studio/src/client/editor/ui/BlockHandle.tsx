import { Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { DOMSerializer, type Slice } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import { type Command, NodeSelection, TextSelection } from "prosemirror-state";
import { type DragEvent, useEffect, useRef, useState } from "react";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { type BlockCommand, TURN_INTO } from "../blocks";
import { addParagraphAfter, deleteNode, duplicateNode, sequence } from "../commands";
import type { EditorController } from "../controller";
import { nodeTypes } from "../schema";

/** Types whose content the "turn into" commands convert. */
const CONVERTIBLE = new Set<string>([
  nodeTypes.paragraph.name,
  nodeTypes.heading.name,
  nodeTypes.bulletList.name,
  nodeTypes.orderedList.name,
  nodeTypes.taskList.name,
  nodeTypes.blockquote.name,
  nodeTypes.callout.name,
  nodeTypes.codeBlock.name,
]);

/** Space between the handle and its block, in pixels. */
const HANDLE_GAP_PX = 6;
/** How far left of the editor the pointer still counts as over a block (the handle's room). */
const GUTTER_PX = 72;

interface Target {
  readonly pos: number;
  readonly type: string;
}

/**
 * A copy of the block, outside the editor, for the drag image: Chrome cancels a drag whose image
 * is inside a chunk it may skip (`content-visibility`). Removed once the drag image is taken.
 */
function dragImage(block: HTMLElement): HTMLElement {
  const copy = document.createElement("div");
  copy.className = "content doc-editor";
  copy.style.cssText = `position: fixed; top: -10000px; left: 0; width: ${block.offsetWidth}px;`;
  copy.append(block.cloneNode(true));
  document.body.append(copy);
  setTimeout(() => copy.remove());
  return copy;
}

/** Lets ProseMirror move the dragged block when it is dropped. */
function startDragging(view: EditorView, slice: Slice): void {
  view.dragging = { slice, move: true };
}

/** The top-level block (a chunk's child) at the pointer's height, if any. */
function blockAt(
  controller: EditorController,
  x: number,
  y: number,
): { pos: number; element: HTMLElement } | null {
  const view = controller.view;
  if (!view) return null;
  const rect = view.dom.getBoundingClientRect();
  if (y < rect.top || y > rect.bottom || x < rect.left - GUTTER_PX || x > rect.right) return null;
  const hit = document.elementFromPoint(rect.left + 2, y);
  const element = hit?.closest<HTMLElement>(".pm-chunk > *");
  if (!element || !view.dom.contains(element)) return null;
  const inside = view.posAtDOM(element, 0);
  const $pos = view.state.doc.resolve(inside);
  const pos = $pos.depth >= 2 ? $pos.before(2) : inside;
  return view.state.doc.nodeAt(pos) ? { pos, element } : null;
}

/**
 * The handle left of the hovered block: "+" adds a block below (and opens the slash menu), the
 * grip drags the block or opens its menu. Its position is written to the DOM as the pointer
 * moves; React renders only when the block under it changes.
 */
export function BlockHandle({ controller }: { controller: EditorController }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const handle = useRef<HTMLDivElement>(null);
  const hovered = useRef<HTMLElement | null>(null);
  // While the menu is open the handle stays on its block: the menu acts on it.
  const locked = useRef(false);

  function openMenu(open: boolean) {
    locked.current = open;
    setMenuOpen(open);
  }

  useEffect(() => {
    let frame = 0;
    let pointer = { x: 0, y: 0 };
    const place = () => {
      frame = 0;
      if (locked.current) return;
      const found = blockAt(controller, pointer.x, pointer.y);
      const el = handle.current;
      if (!found || !el) return;
      hovered.current = found.element;
      const container = el.offsetParent?.getBoundingClientRect();
      const rect = found.element.getBoundingClientRect();
      if (!container) return;
      el.style.top = `${rect.top - container.top}px`;
      el.style.left = `${rect.left - container.left - el.offsetWidth - HANDLE_GAP_PX}px`;
      el.style.opacity = "1";
      const type = controller.view?.state.doc.nodeAt(found.pos)?.type.name ?? "";
      setTarget((current) =>
        current?.pos === found.pos && current.type === type ? current : { pos: found.pos, type },
      );
    };
    const onMove = (event: MouseEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(place);
    };
    // Typing hides the handle until the pointer moves again.
    const onKey = () => {
      if (handle.current) handle.current.style.opacity = "0";
    };
    document.addEventListener("mousemove", onMove);
    controller.view?.dom.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousemove", onMove);
      controller.view?.dom.removeEventListener("keydown", onKey);
    };
  }, [controller]);

  function run(command: (pos: number) => Command) {
    const view = controller.view;
    if (!view || !target) return;
    command(target.pos)(view.state, view.dispatch, view);
    view.focus();
  }

  function turnInto(item: BlockCommand) {
    run((pos) =>
      sequence((state, dispatch) => {
        dispatch?.(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos + 1))));
        return true;
      }, item.command(controller)),
    );
  }

  function startDrag(event: DragEvent<HTMLButtonElement>) {
    const view = controller.view;
    if (!view || !target) return;
    const selection = NodeSelection.create(view.state.doc, target.pos);
    view.dispatch(view.state.tr.setSelection(selection));
    const slice = selection.content();
    const html = document.createElement("div");
    html.append(DOMSerializer.fromSchema(view.state.schema).serializeFragment(slice.content));
    event.dataTransfer.clearData();
    event.dataTransfer.setData("text/html", html.innerHTML);
    event.dataTransfer.setData("text/plain", selection.node.textContent);
    event.dataTransfer.effectAllowed = "copyMove";
    if (hovered.current) event.dataTransfer.setDragImage(dragImage(hovered.current), 0, 0);
    startDragging(view, slice);
  }

  return (
    <div
      ref={handle}
      data-editor-overlay=""
      className="absolute z-10 flex items-center gap-0.5 opacity-0 transition-opacity duration-150"
      style={{ top: 0, left: 0 }}
    >
      <button
        type="button"
        title="在下方添加"
        aria-label="在下方添加"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => run((pos) => addParagraphAfter(pos, "/"))}
        className="flex size-6 cursor-pointer items-center justify-center rounded-md text-fg-faint transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <Plus className="size-4" />
      </button>
      <button
        type="button"
        draggable
        title="拖动或点击打开菜单"
        aria-label="块菜单"
        aria-haspopup="menu"
        onDragStart={startDrag}
        onClick={() => openMenu(true)}
        className="flex h-6 w-5 cursor-grab items-center justify-center rounded-md text-fg-faint transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </button>
      {/*
        The menu is anchored to an empty element beside the grip, not to the grip: a Radix trigger
        opens on press and cancels it, so the grip could not be dragged.
      */}
      <Menu open={menuOpen} onOpenChange={openMenu}>
        <MenuTrigger asChild>
          <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 size-6" />
        </MenuTrigger>
        <MenuContent side="left" align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
          {target && CONVERTIBLE.has(target.type) ? (
            <>
              <MenuLabel>转换为</MenuLabel>
              {TURN_INTO.map((item) => {
                const Icon = item.icon;
                return (
                  <MenuItem key={item.key} onSelect={() => turnInto(item)}>
                    <Icon />
                    {item.title}
                  </MenuItem>
                );
              })}
              <MenuSeparator />
            </>
          ) : null}
          <MenuItem onSelect={() => run(duplicateNode)}>
            <Copy />
            复制
          </MenuItem>
          <MenuItem danger onSelect={() => run(deleteNode)}>
            <Trash2 />
            删除
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
