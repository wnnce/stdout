import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

export function SaveBar({
  saving,
  message,
  onSave,
}: {
  saving: boolean;
  message: { ok: boolean; text: string } | null;
  onSave: () => void;
}) {
  return (
    <div className="sticky bottom-0 mt-8 flex items-center gap-3 border-t border-border-subtle bg-canvas py-3">
      <Button variant="primary" loading={saving} onClick={onSave}>
        保存并发布
      </Button>
      {message && (
        <span className={cn("text-small", message.ok ? "text-success-text" : "text-danger-text")}>
          {message.text}
        </span>
      )}
    </div>
  );
}
