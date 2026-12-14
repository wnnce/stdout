import { BLOCK_COLORS, type BlockColor } from "@blog/document/constants";
import {
  Bold,
  ChevronDown,
  Code,
  Italic,
  Link2,
  Palette,
  Strikethrough,
  Underline,
  Unlink,
} from "lucide-react";
import { type Command, type EditorState, NodeSelection } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import { activeBlockKey, TURN_INTO } from "../blocks";
import {
  markActive,
  markAttrs,
  setHighlight,
  setLink,
  setTextColor,
  toggleBold,
  toggleCode,
  toggleItalic,
  toggleStrike,
  toggleUnderline,
  unsetHighlight,
  unsetLink,
  unsetTextColor,
} from "../commands";
import { type EditorController, shallowEqual, useEditorValue } from "../controller";
import { markTypes } from "../schema";
import { COLOR_NAMES, ColorSwatch } from "./ColorSwatch";
import { Floating, virtualAnchor } from "./Floating";

interface ToolbarState {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly code: boolean;
  readonly link: boolean;
  readonly textColor: string | null;
  readonly highlight: string | null;
  readonly block: string;
}

/** Whether the toolbar shows: text is selected outside code, and the editor (or the toolbar) has focus. */
function shows(state: EditorState, controller: EditorController): boolean {
  const { selection } = state;
  if (selection.empty || selection instanceof NodeSelection || selection instanceof CellSelection)
    return false;
  if (selection.$from.parent.type.spec.code) return false;
  if (!state.doc.textBetween(selection.from, selection.to).trim()) return false;
  const focusInOverlay = document.activeElement?.closest(
    "[data-editor-overlay], [data-radix-popper-content-wrapper]",
  );
  return Boolean(controller.view?.hasFocus() || focusInOverlay);
}

function selectToolbar(state: EditorState, controller: EditorController): ToolbarState | null {
  if (!shows(state, controller)) return null;
  return {
    bold: markActive(state, markTypes.bold),
    italic: markActive(state, markTypes.italic),
    underline: markActive(state, markTypes.underline),
    strike: markActive(state, markTypes.strike),
    code: markActive(state, markTypes.code),
    link: markActive(state, markTypes.link),
    textColor: (markAttrs(state, markTypes.textColor)?.color as string | undefined) ?? null,
    highlight: (markAttrs(state, markTypes.highlight)?.color as string | undefined) ?? null,
    block: activeBlockKey(state),
  };
}

const TOOL_CLASS =
  "flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4";

function toolClass(active: boolean | undefined) {
  return cn(
    TOOL_CLASS,
    active ? "bg-blue-soft text-blue-text" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
  );
}

function ToolButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={toolClass(active)}
    >
      {children}
    </button>
  );
}

function LinkPopover({
  controller,
  active,
  run,
}: {
  controller: EditorController;
  active: boolean;
  run: (command: Command) => void;
}) {
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState("");

  function handleOpenChange(next: boolean) {
    const state = controller.view?.state;
    if (next && state)
      setHref((markAttrs(state, markTypes.link)?.href as string | undefined) ?? "");
    setOpen(next);
  }

  function apply() {
    const trimmed = href.trim();
    run(trimmed ? setLink(trimmed) : unsetLink);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="链接"
          aria-label="链接"
          aria-pressed={active}
          onMouseDown={(event) => event.preventDefault()}
          className={toolClass(active)}
        >
          <Link2 />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2.5 p-3">
        <p className="text-caption font-medium text-fg-muted">链接地址</p>
        <form
          className="flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            apply();
          }}
        >
          <Input
            value={href}
            onChange={(event) => setHref(event.target.value)}
            placeholder="https://example.com"
            aria-label="链接地址"
            className="h-control-sm font-mono"
          />
          <Button type="submit" size="sm" variant="primary">
            确定
          </Button>
        </form>
        {active && (
          <Button
            size="xs"
            variant="ghost"
            icon={<Unlink />}
            className="w-full justify-start text-danger-text hover:bg-danger-soft hover:text-danger-text"
            onClick={() => {
              run(unsetLink);
              setOpen(false);
            }}
          >
            移除链接
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ColorPopover({ state, run }: { state: ToolbarState; run: (command: Command) => void }) {
  const colored = Boolean(state.textColor || state.highlight);
  const pick = (kind: "text" | "soft", color: BlockColor) => {
    if (kind === "text") run(state.textColor === color ? unsetTextColor : setTextColor(color));
    else run(state.highlight === color ? unsetHighlight : setHighlight(color));
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="颜色"
          aria-label="颜色"
          aria-pressed={colored}
          onMouseDown={(event) => event.preventDefault()}
          className={toolClass(colored)}
        >
          <Palette />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-auto space-y-2.5 p-3"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <p className="text-caption font-medium text-fg-faint">文字颜色</p>
        <div className="flex gap-1.5">
          {BLOCK_COLORS.map((color) => (
            <ColorSwatch
              key={color}
              color={color}
              kind="text"
              label={COLOR_NAMES[color]}
              active={state.textColor === color}
              onClick={() => pick("text", color)}
            />
          ))}
        </div>
        <p className="text-caption font-medium text-fg-faint">背景高亮</p>
        <div className="flex gap-1.5">
          {BLOCK_COLORS.map((color) => (
            <ColorSwatch
              key={color}
              color={color}
              kind="soft"
              label={COLOR_NAMES[color]}
              active={state.highlight === color}
              onClick={() => pick("soft", color)}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Formatting toolbar above a text selection. */
export function BubbleToolbar({ controller }: { controller: EditorController }) {
  const state = useEditorValue(controller, selectToolbar, shallowEqual);
  const [anchor] = useState(() =>
    virtualAnchor(() => {
      const view = controller.view;
      if (!view) return null;
      const { from, to } = view.state.selection;
      const start = view.coordsAtPos(from);
      const end = view.coordsAtPos(to);
      const left = Math.min(start.left, end.left);
      const right = Math.max(start.right, end.right);
      return new DOMRect(left, start.top, right - left, end.bottom - start.top);
    }),
  );
  if (!state) return null;

  function run(command: Command) {
    const view = controller.view;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
  }

  const current = TURN_INTO.find((item) => item.key === state.block);
  return (
    <Floating anchor={anchor} placement="top">
      <div className="flex items-center gap-0.5 rounded-lg border border-border bg-elevated p-1 shadow-popover">
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              className="flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-small font-medium text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              {current?.title ?? "正文"}
              <ChevronDown className="size-3.5 text-fg-faint" />
            </button>
          </MenuTrigger>
          <MenuContent onCloseAutoFocus={(event) => event.preventDefault()}>
            {TURN_INTO.map((item) => {
              const Icon = item.icon;
              return (
                <MenuItem key={item.key} onSelect={() => run(item.command(controller))}>
                  <Icon />
                  {item.title}
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
        <span className="mx-0.5 h-4 w-px bg-border" />
        <ToolButton label="加粗" active={state.bold} onClick={() => run(toggleBold)}>
          <Bold />
        </ToolButton>
        <ToolButton label="斜体" active={state.italic} onClick={() => run(toggleItalic)}>
          <Italic />
        </ToolButton>
        <ToolButton label="下划线" active={state.underline} onClick={() => run(toggleUnderline)}>
          <Underline />
        </ToolButton>
        <ToolButton label="删除线" active={state.strike} onClick={() => run(toggleStrike)}>
          <Strikethrough />
        </ToolButton>
        <ToolButton label="行内代码" active={state.code} onClick={() => run(toggleCode)}>
          <Code />
        </ToolButton>
        <LinkPopover controller={controller} active={state.link} run={run} />
        <ColorPopover state={state} run={run} />
      </div>
    </Floating>
  );
}
