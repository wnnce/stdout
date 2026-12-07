import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface IconButtonProps extends Omit<ComponentProps<"button">, "children"> {
  /** Accessible name; also shown as the native tooltip. Required because there is no text. */
  label: string;
  icon: ReactNode;
  size?: "md" | "sm";
  active?: boolean;
}

export function IconButton({
  label,
  icon,
  size = "md",
  active = false,
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-muted transition-colors duration-150 outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        active && "bg-surface-hover text-fg",
        size === "md" ? "size-control" : "size-control-sm",
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  );
}
