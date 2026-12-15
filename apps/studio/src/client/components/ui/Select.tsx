import { Check, ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";
import { Select as SelectPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";

/** Radix Select rejects empty string values; map them transparently for callers. */
const EMPTY = "__select_empty__";

/** Indentation of one level in the list, in rem. */
const INDENT_REM = 0.875;

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  /** Shown after the label, in the list and on the closed select alike. */
  readonly icon?: ReactNode;
  /** Levels of indentation in the list, for a tree. */
  readonly indent?: number;
  /** What the closed select shows when this option is chosen; the label by default. */
  readonly chosen?: string;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  disabled = false,
  className,
  clearLabel,
  "aria-label": ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /**
   * With a label, a chosen value can be cleared with a small × (to "", which then shows the
   * placeholder): for a choice that may be left empty, instead of an empty option.
   */
  clearLabel?: string;
  "aria-label"?: string;
}) {
  // "" is an option's value only when there is such an option; otherwise it means "none yet".
  const emptyOption = options.some((option) => option.value === "");
  const internal = value === "" && emptyOption ? EMPTY : value;
  const clearable = clearLabel !== undefined && value !== "" && !disabled;
  const current = options.find((option) => option.value === value);
  return (
    <div className="relative">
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
          {/* Room on the right for the clear button, which sits just left of the arrow. */}
          <span className={cn("min-w-0 overflow-hidden", clearable && "mr-6")}>
            <SelectPrimitive.Value {...(placeholder !== undefined ? { placeholder } : {})}>
              {current?.chosen !== undefined ? (
                <OptionText label={current.chosen} icon={current.icon} />
              ) : undefined}
            </SelectPrimitive.Value>
          </span>
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="size-4 shrink-0 text-fg-faint" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            className="ui-popup z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-border bg-elevated p-1 shadow-popover outline-none"
          >
            <SelectPrimitive.Viewport>
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value || EMPTY}
                  value={option.value === "" ? EMPTY : option.value}
                  className="relative flex h-8 cursor-pointer items-center rounded-md pr-8 pl-2.5 text-small text-fg outline-none select-none data-[highlighted]:bg-surface-hover"
                >
                  <SelectPrimitive.ItemText>
                    <span
                      className="flex min-w-0"
                      style={
                        option.indent ? { paddingLeft: `${option.indent * INDENT_REM}rem` } : {}
                      }
                    >
                      <OptionText label={option.label} icon={option.icon} />
                    </span>
                  </SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="absolute right-2.5 inline-flex items-center text-fg">
                    <Check className="size-3.5" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {clearable && (
        <button
          type="button"
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => onValueChange("")}
          className="absolute top-1/2 right-9 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-fg-faint transition-colors outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

function OptionText({ label, icon }: { label: string; icon: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate">{label}</span>
      {icon}
    </span>
  );
}
