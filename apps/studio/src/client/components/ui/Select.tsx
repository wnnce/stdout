import { Check, ChevronDown } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";

/** Radix Select rejects empty string values; map them transparently for callers. */
const EMPTY = "__select_empty__";

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const internal = value === "" ? EMPTY : value;
  return (
    <SelectPrimitive.Root
      value={internal}
      onValueChange={(next) => onValueChange(next === EMPTY ? "" : next)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        aria-label={ariaLabel}
        className={cn(
          "flex h-control w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-canvas px-3 text-small text-fg transition-[border-color,box-shadow] duration-150 outline-none hover:border-border-strong focus:border-focus focus:ring-2 focus:ring-focus-ring disabled:cursor-not-allowed disabled:bg-surface disabled:opacity-60 data-[placeholder]:text-fg-faint",
          className,
        )}
      >
        <SelectPrimitive.Value {...(placeholder !== undefined ? { placeholder } : {})} />
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="size-4 shrink-0 text-fg-faint" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-border bg-elevated p-1 shadow-popover outline-none"
        >
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value || EMPTY}
                value={option.value === "" ? EMPTY : option.value}
                className="relative flex h-8 cursor-pointer items-center rounded-md pr-8 pl-2.5 text-small text-fg outline-none select-none data-[highlighted]:bg-surface-hover"
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="absolute right-2.5 inline-flex items-center text-fg">
                  <Check className="size-3.5" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
