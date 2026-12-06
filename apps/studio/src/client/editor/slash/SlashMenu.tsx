import { type Ref, useImperativeHandle, useState } from "react";
import { cn } from "@/lib/cn";
import type { BlockCommand } from "../blocks";

export interface SlashMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

export interface SlashMenuProps {
  items: BlockCommand[];
  command: (item: BlockCommand) => void;
  ref?: Ref<SlashMenuHandle>;
}

/** The list shown after typing "/". Keyboard events arrive from the suggestion plugin. */
export function SlashMenu({ items, command, ref }: SlashMenuProps) {
  const [selected, setSelected] = useState(0);
  const [prevItems, setPrevItems] = useState(items);
  if (items !== prevItems) {
    setPrevItems(items);
    setSelected(0);
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (items.length === 0) return false;
      if (event.key === "ArrowDown") {
        setSelected((index) => (index + 1) % items.length);
        return true;
      }
      if (event.key === "ArrowUp") {
        setSelected((index) => (index - 1 + items.length) % items.length);
        return true;
      }
      if (event.key === "Enter") {
        const item = items[selected];
        if (item) command(item);
        return true;
      }
      return false;
    },
  }));

  if (items.length === 0) {
    return (
      <div className="w-60 rounded-lg border border-border bg-canvas p-3 text-small text-fg-faint shadow-popover">
        没有匹配的块
      </div>
    );
  }

  return (
    <div
      role="listbox"
      aria-label="插入块"
      className="max-h-80 w-60 overflow-y-auto rounded-lg border border-border bg-canvas p-1 shadow-popover"
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            role="option"
            aria-selected={index === selected}
            onMouseEnter={() => setSelected(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command(item)}
            className={cn(
              "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-left text-small text-fg",
              index === selected && "bg-surface-hover",
            )}
          >
            <span className="flex size-6 items-center justify-center rounded-sm border border-border-subtle bg-surface text-fg-muted">
              <Icon className="size-3.5" />
            </span>
            {item.title}
          </button>
        );
      })}
    </div>
  );
}
