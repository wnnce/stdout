import { cn } from "@/lib/cn";

/** A grey placeholder in the shape of what is loading. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("animate-pulse rounded-md bg-surface-active", className)} />
  );
}

/** Placeholder rows for a list that has not loaded yet. */
export function ListSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="加载中" className={cn("space-y-3", className)}>
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders, never reordered
        <Skeleton key={index} className="h-11" />
      ))}
    </div>
  );
}

/** Placeholder fields for a form that has not loaded yet. */
export function FormSkeleton({ fields = 5 }: { fields?: number }) {
  return (
    <div role="status" aria-label="加载中" className="space-y-6">
      {Array.from({ length: fields }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders, never reordered
        <div key={index} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-control" />
        </div>
      ))}
    </div>
  );
}

/** Placeholder for a document editor: a title and a few paragraphs. */
export function DocumentSkeleton() {
  return (
    <div role="status" aria-label="加载中" className="space-y-4">
      <Skeleton className="mb-8 h-10 w-2/3" />
      <Skeleton className="h-4" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="mt-6 h-32" />
    </div>
  );
}
