import { BLOCK_COLORS } from "@blog/document/constants";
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
  Unlink,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import { activeBlockKey, TURN_INTO } from "./blocks";
import { COLOR_NAMES, ColorSwatch } from "./ColorSwatch";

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
        "flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4",
        active
          ? "bg-blue-soft text-blue-text"
          : "text-fg-muted hover:bg-surface-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function LinkPopover({ editor, active }: { editor: Editor; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState("");

  function handleOpenChange(next: boolean) {
    if (next) {
      const current = editor.getAttributes("link").href as string | undefined;
      setHref(current ?? "");
    }
    setOpen(next);
  }

  function apply() {
    const trimmed = href.trim();
    if (trimmed === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
    }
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
          className={cn(
            "flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4",
            active
              ? "bg-blue-soft text-blue-text"
              : "text-fg-muted hover:bg-surface-hover hover:text-fg",
          )}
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
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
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
  const colored = Boolean(state.textColor || state.highlight);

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
      className="flex items-center gap-0.5 rounded-lg border border-border bg-elevated p-1 shadow-popover"
    >
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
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
      <LinkPopover editor={editor} active={state.link} />
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="颜色"
            aria-label="颜色"
            aria-pressed={colored}
            onMouseDown={(event) => event.preventDefault()}
            className={cn(
              "flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4",
              colored
                ? "bg-blue-soft text-blue-text"
                : "text-fg-muted hover:bg-surface-hover hover:text-fg",
            )}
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
                onClick={() =>
                  state.textColor === color
                    ? editor.chain().focus().unsetTextColor().run()
                    : editor.chain().focus().setTextColor(color).run()
                }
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
