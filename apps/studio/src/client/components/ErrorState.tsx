import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/Button";

/** A failed load, with a retry when there is something to retry. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3 py-8 text-small text-danger-text">
      <span>{errorMessage(error)}</span>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          重试
        </Button>
      )}
    </div>
  );
}
