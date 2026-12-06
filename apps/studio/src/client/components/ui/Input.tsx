import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const fieldClass =
  "w-full rounded-md border border-border bg-canvas px-3 text-fg transition-colors outline-none placeholder:text-fg-faint hover:border-border-strong focus-visible:border-fg focus-visible:ring-1 focus-visible:ring-fg disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger-line";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldClass, "h-control", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldClass, "min-h-24 py-2", className)} {...props} />;
}
