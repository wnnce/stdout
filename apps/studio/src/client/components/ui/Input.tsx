import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const fieldClass =
  "w-full rounded-md border border-border bg-canvas px-3 text-small text-fg transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-fg-faint hover:border-border-strong focus:border-focus focus:ring-2 focus:ring-focus-ring disabled:cursor-not-allowed disabled:bg-surface disabled:opacity-60 aria-invalid:border-danger-line aria-invalid:focus:border-danger-solid aria-invalid:focus:ring-danger-soft";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldClass, "h-control", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(fieldClass, "min-h-24 resize-y py-2 leading-relaxed", className)}
      {...props}
    />
  );
}
