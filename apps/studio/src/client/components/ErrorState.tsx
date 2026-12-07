import { AlertCircle } from "lucide-react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/Button";

/** A failed load, with a retry when there is something to retry. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-md bg-danger-soft px-3.5 py-2.5 text-small text-danger-text"
    >
      <AlertCircle className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{errorMessage(error)}</span>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          重试
        </Button>
      )}
    </div>
  );
}
