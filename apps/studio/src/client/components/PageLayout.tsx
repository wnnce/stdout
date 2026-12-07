import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Consistent outer frame for non-editor pages so switching sidebar routes never shifts the
 * page title or horizontal padding.
 */
export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-page px-5 py-8 md:px-10", className)}>{children}</div>
  );
}

/** Top header of a studio page: title, optional subtitle, and right-aligned actions. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-7 flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="text-heading font-semibold tracking-tight text-fg">{title}</h1>
        {description && <p className="text-small text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
