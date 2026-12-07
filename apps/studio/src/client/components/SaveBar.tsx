import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

export function SaveBar({
  saving,
  dirty = true,
  message,
  onSave,
  onReset,
}: {
  saving: boolean;
  dirty?: boolean;
  message: { ok: boolean; text: string } | null;
  onSave: () => void;
  onReset?: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-canvas/95 py-3.5 backdrop-blur-sm">
      <div className="flex min-w-0 items-center gap-2 text-small">
        {message ? (
          <span
            className={cn("font-medium", message.ok ? "text-success-text" : "text-danger-text")}
          >
            {message.text}
          </span>
        ) : dirty ? (
          <>
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning-text" />
            <span className="text-fg-muted">有未保存的修改</span>
          </>
        ) : (
          <span className="text-fg-faint">所有修改已同步</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {onReset && dirty && (
          <Button size="sm" variant="ghost" disabled={saving} onClick={onReset}>
            放弃修改
          </Button>
        )}
        <Button size="sm" variant="primary" loading={saving} disabled={!dirty} onClick={onSave}>
          保存并发布
        </Button>
      </div>
    </div>
  );
}
