import { type ReactNode, type Ref, useImperativeHandle, useState } from "react";
import { cn } from "@/lib/cn";

export interface SuggestionListHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

export interface SuggestionListProps<T> {
  items: readonly T[];
  command: (item: T) => void;
  /** Accessible name of the list. */
  label: string;
  /** Shown when nothing matches. */
  empty: string;
  keyOf: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  ref?: Ref<SuggestionListHandle> | undefined;
}

/**
 * The popup list of a suggestion ("/" blocks, "[[" posts). Keyboard events arrive from the
 * suggestion plugin through the handle: arrows move, Enter picks.
 */
export function SuggestionList<T>({
  items,
  command,
  label,
  empty,
  keyOf,
  renderItem,
  ref,
}: SuggestionListProps<T>) {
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
      <div className="w-64 rounded-lg border border-border bg-elevated px-3 py-2.5 text-small text-fg-faint shadow-popover">
        {empty}
      </div>
    );
  }

  return (
    <div
      role="listbox"
      aria-label={label}
      className="max-h-80 w-64 overflow-y-auto rounded-lg border border-border bg-elevated p-1 shadow-popover"
    >
      {items.map((item, index) => {
        const active = index === selected;
        return (
          <button
            key={keyOf(item)}
            type="button"
            role="option"
            aria-selected={active}
            data-selected={active ? "" : undefined}
            onMouseEnter={() => setSelected(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command(item)}
            className={cn(
              "group flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 text-left text-small transition-colors duration-100 outline-none",
              active ? "bg-surface-hover font-medium text-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {renderItem(item)}
          </button>
        );
      })}
    </div>
  );
}
