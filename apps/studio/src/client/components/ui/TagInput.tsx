import { MAX_TAG_LENGTH, MAX_TAGS, tagSlug } from "@blog/content/tags";
import { Plus, X } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import type { TagCount } from "@/api/types";
import { cn } from "@/lib/cn";
import { addTag, tagChoices } from "@/lib/tags";
import { Popover, PopoverAnchor, PopoverContent } from "./Popover";

/**
 * Tags as removable chips, with a list under the input that offers the tags in use as the
 * author types and creating a new one. Enter or a comma adds, Backspace on an empty input
 * removes the last tag.
 */
export function TagInput({
  value,
  inUse,
  onChange,
}: {
  value: readonly string[];
  inUse: readonly TagCount[];
  onChange: (tags: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const full = value.length >= MAX_TAGS;
  const choices = tagChoices(value, inUse, query);
  const highlighted = Math.min(active, choices.length - 1);
  const typed = query.trim();

  function add(name: string) {
    const next = addTag(value, name);
    if (!next) return;
    onChange(next);
    setQuery("");
    setActive(0);
    if (next.length >= MAX_TAGS) setOpen(false);
  }

  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        setOpen(true);
        if (!open || choices.length === 0) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((highlighted + step + choices.length) % choices.length);
        return;
      }
      case "Enter": {
        const picked = choices[highlighted];
        if (!picked && !typed) return;
        event.preventDefault();
        add(picked?.name ?? query);
        return;
      }
      case ",":
      case "，":
        if (!typed) return;
        event.preventDefault();
        add(query);
        return;
      case "Backspace":
        if (query || value.length === 0) return;
        event.preventDefault();
        onChange(value.slice(0, -1));
        return;
      case "Escape":
        setOpen(false);
    }
  }

  const hint = full
    ? `最多 ${MAX_TAGS} 个标签`
    : typed && !tagSlug(typed)
      ? "标签要有字母、数字或汉字"
      : typed
        ? "已经加过这个标签"
        : "输入标签名，按回车新建";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a click on the box's empty space focuses its input */}
        <div
          ref={boxRef}
          onMouseDown={(event) => {
            if (event.target !== boxRef.current) return;
            event.preventDefault();
            inputRef.current?.focus();
            setOpen(true);
          }}
          className="flex min-h-control w-full cursor-text flex-wrap items-center gap-1.5 rounded-md border border-border bg-canvas px-2 py-1.5 transition-[border-color,box-shadow] duration-150 focus-within:border-focus focus-within:ring-2 focus-within:ring-focus-ring hover:border-border-strong"
        >
          {value.map((tag, index) => (
            <span
              key={tagSlug(tag)}
              className="inline-flex max-w-full items-center gap-1 rounded-sm border border-border-subtle bg-surface px-1.5 py-0.5 text-caption font-medium text-fg"
            >
              <span className="truncate">{tag}</span>
              <button
                type="button"
                aria-label={`移除标签 ${tag}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => remove(index)}
                className="flex size-3.5 shrink-0 cursor-pointer items-center justify-center rounded-xs text-fg-faint transition-colors outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="标签"
            aria-expanded={open}
            aria-autocomplete="list"
            value={query}
            disabled={full}
            maxLength={MAX_TAG_LENGTH}
            placeholder={full ? `已有 ${MAX_TAGS} 个` : value.length === 0 ? "搜索或新建标签" : ""}
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            className="min-w-20 flex-1 bg-transparent py-0.5 text-small text-fg outline-none placeholder:text-fg-faint disabled:cursor-not-allowed"
          />
        </div>
      </PopoverAnchor>

      <PopoverContent
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          // The input sits outside the list: clicking it must not close the list.
          if (event.target instanceof Node && boxRef.current?.contains(event.target)) {
            event.preventDefault();
          }
        }}
        className="max-h-56 w-(--radix-popover-anchor-width) overflow-y-auto p-1"
      >
        {choices.length > 0 ? (
          <div role="listbox" aria-label="标签" className="space-y-0.5">
            {choices.map((choice, index) => (
              <button
                key={`${choice.kind}:${choice.name}`}
                type="button"
                role="option"
                aria-selected={index === highlighted}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => add(choice.name)}
                className={cn(
                  "flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-small transition-colors duration-100 outline-none",
                  index === highlighted ? "bg-surface-hover text-fg" : "text-fg-muted",
                )}
              >
                {choice.kind === "create" ? (
                  <span className="flex min-w-0 items-center gap-1.5 text-fg">
                    <Plus className="size-3.5 shrink-0 text-fg-muted" />
                    <span className="truncate">新建“{choice.name}”</span>
                  </span>
                ) : (
                  <>
                    <span className="truncate">{choice.name}</span>
                    <span className="shrink-0 font-mono text-caption text-fg-faint tabular-nums">
                      {choice.posts}
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className="px-2 py-2 text-center text-caption text-fg-faint">{hint}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
