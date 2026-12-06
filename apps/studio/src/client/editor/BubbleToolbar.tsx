import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  Bold,
  ChevronDown,
  Code,
  Italic,
  Link2,
  Palette,
  Strikethrough,
  Underline,
} from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import { BLOCK_COLORS } from "@blog/document/constants";
import { activeBlockKey, TURN_INTO } from "./blocks";
import { COLOR_NAMES, ColorSwatch } from "./ColorSwatch";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";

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
      className={cn(
        "flex size-7 cursor-pointer items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg [&_svg]:size-4",
        active && "bg-surface-active text-fg",
      )}
    >
      {children}
    </button>
  );
}

function setLink(editor: Editor) {
  const previous = editor.getAttributes("link").href as string | undefined;
  const href = window.prompt("链接地址", previous ?? "https://");
  if (href === null) return;
  if (href.trim() === "") {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    return;
  }
  editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
}

/** Formatting toolbar shown above a text selection. */
export function BubbleToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      underline: e.isActive("underline"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      textColor: e.getAttributes("textColor").color as string | undefined,
      highlight: e.getAttributes("highlight").color as string | undefined,
      block: activeBlockKey(e),
    }),
  });
  const current = TURN_INTO.find((item) => item.key === state.block);

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: e, state: s }) =>
        e.isEditable &&
        !s.selection.empty &&
        !e.isActive("codeBlock") &&
        !e.isActive("image") &&
        !e.isActive("mermaid") &&
        s.doc.textBetween(s.selection.from, s.selection.to).trim().length > 0
      }
      className="flex items-center gap-0.5 rounded-lg border border-border bg-canvas p-1 shadow-popover"
    >
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            className="flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-small text-fg-muted hover:bg-surface-hover hover:text-fg"
          >
            {current?.title ?? "正文"}
            <ChevronDown className="size-3.5" />
          </button>
        </MenuTrigger>
        <MenuContent onCloseAutoFocus={(event) => event.preventDefault()}>
          {TURN_INTO.map((item) => {
            const Icon = item.icon;
            return (
              <MenuItem key={item.key} onSelect={() => item.run(editor.chain().focus()).run()}>
                <Icon />
                {item.title}
              </MenuItem>
            );
          })}
        </MenuContent>
      </Menu>
      <span className="mx-0.5 h-4 w-px bg-border" />
      <ToolButton
        label="加粗"
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold />
      </ToolButton>
      <ToolButton
        label="斜体"
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic />
      </ToolButton>
      <ToolButton
        label="下划线"
        active={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline />
      </ToolButton>
      <ToolButton
        label="删除线"
        active={state.strike}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough />
      </ToolButton>
      <ToolButton
        label="行内代码"
        active={state.code}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code />
      </ToolButton>
      <ToolButton label="链接" active={state.link} onClick={() => setLink(editor)}>
        <Link2 />
      </ToolButton>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="颜色"
            aria-label="颜色"
            onMouseDown={(event) => event.preventDefault()}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg [&_svg]:size-4"
          >
            <Palette />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-auto space-y-2"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <p className="text-caption text-fg-faint">文字颜色</p>
          <div className="flex gap-1.5">
            {BLOCK_COLORS.map((color) => (
              <ColorSwatch
                key={color}
                color={color}
                kind="text"
                label={COLOR_NAMES[color]}
                active={state.textColor === color}
                onClick={() =>
                  state.textColor === color
                    ? editor.chain().focus().unsetTextColor().run()
                    : editor.chain().focus().setTextColor(color).run()
                }
              />
            ))}
          </div>
          <p className="text-caption text-fg-faint">背景高亮</p>
          <div className="flex gap-1.5">
            {BLOCK_COLORS.map((color) => (
              <ColorSwatch
                key={color}
                color={color}
                kind="soft"
                label={COLOR_NAMES[color]}
                active={state.highlight === color}
                onClick={() =>
                  state.highlight === color
                    ? editor.chain().focus().unsetHighlight().run()
                    : editor.chain().focus().setHighlight(color).run()
                }
              />
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </BubbleMenu>
  );
}
