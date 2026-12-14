import { type ReactNode, type Ref, useImperativeHandle, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Room kept between the highlighted item and the list's top or bottom edge when the keyboard moves
 * the highlight, in pixels: a bit more than an item, so the next one shows too.
 */
const SCROLL_MARGIN_PX = 40;

/** Scrolls `box` the least needed for `item` to be in view with `SCROLL_MARGIN_PX` around it. */
function keepInView(box: HTMLElement, item: HTMLElement): void {
  const top = item.offsetTop - SCROLL_MARGIN_PX;
  const bottom = item.offsetTop + item.offsetHeight + SCROLL_MARGIN_PX;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
}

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
  const listbox = useRef<HTMLDivElement>(null);
  const [prevItems, setPrevItems] = useState(items);
  if (items !== prevItems) {
    setPrevItems(items);
    setSelected(0);
  }

  /** Highlights item `index` from the keyboard, scrolling it into view (the mouse does not scroll). */
  function moveTo(index: number) {
    setSelected(index);
    const box = listbox.current;
    const item = box?.children[index];
    if (box && item instanceof HTMLElement) keepInView(box, item);
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (items.length === 0) return false;
      if (event.key === "ArrowDown") {
        moveTo((selected + 1) % items.length);
        return true;
      }
      if (event.key === "ArrowUp") {
        moveTo((selected - 1 + items.length) % items.length);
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
      ref={listbox}
      role="listbox"
      aria-label={label}
      // Relative: the items' offsetTop is measured from the list.
      className="relative max-h-80 w-64 overflow-y-auto rounded-lg border border-border bg-elevated p-1 shadow-popover"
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
