import { AlertDialog } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { useSyncExternalStore } from "react";
import { Button } from "./Button";

export interface ConfirmOptions {
  readonly title: string;
  readonly description?: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: "default" | "danger";
}

interface PendingConfirm {
  readonly id: number;
  readonly options: ConfirmOptions;
  readonly resolve: (accepted: boolean) => void;
}

let nextId = 1;
let queue: readonly PendingConfirm[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function currentConfirm(): PendingConfirm | null {
  return queue[0] ?? null;
}

function settle(id: number, accepted: boolean): void {
  const head = queue[0];
  if (!head || head.id !== id) return;
  queue = queue.slice(1);
  emit();
  head.resolve(accepted);
}

/**
 * Opens the studio's animated confirmation dialog and resolves to `true` when the author confirms
 * or `false` when cancelled / dismissed. Concurrent calls queue in order.
 */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    queue = [...queue, { id: nextId++, options, resolve }];
    emit();
  });
}

/** Resolves the currently active confirmation (used in tests). */
export function respondConfirm(accepted: boolean): void {
  const head = queue[0];
  if (head) settle(head.id, accepted);
}

/** Clears all pending confirmations (resolving them to `false`). Used in tests. */
export function resetConfirms(): void {
  const pending = queue;
  queue = [];
  emit();
  for (const item of pending) item.resolve(false);
}

/** Mounted once at the app root to render active `confirm(...)` requests. */
export function ConfirmHost() {
  const active = useSyncExternalStore(subscribe, currentConfirm, () => null);

  return (
    <AlertDialog.Root
      open={active !== null}
      onOpenChange={(open) => {
        if (!open && active) settle(active.id, false);
      }}
    >
      <AnimatePresence>
        {active && (
          <AlertDialog.Portal forceMount>
            <AlertDialog.Overlay asChild forceMount>
              <motion.div
                key="confirm-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="fixed inset-0 z-50 bg-overlay backdrop-blur-xs"
              />
            </AlertDialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
              <AlertDialog.Content asChild forceMount>
                <motion.div
                  key={active.id}
                  initial={{ opacity: 0, scale: 0.96, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: 4 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className="pointer-events-auto w-full max-w-sm rounded-lg border border-border bg-elevated p-5 shadow-popover outline-none"
                >
                  <AlertDialog.Title className="text-body font-semibold text-fg">
                    {active.options.title}
                  </AlertDialog.Title>
                  {active.options.description && (
                    <AlertDialog.Description className="mt-2 text-small leading-relaxed whitespace-pre-line text-fg-muted">
                      {active.options.description}
                    </AlertDialog.Description>
                  )}
                  <div className="mt-5 flex justify-end gap-2">
                    <AlertDialog.Cancel asChild>
                      <Button size="sm" variant="ghost">
                        {active.options.cancelLabel ?? "取消"}
                      </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                      <Button
                        size="sm"
                        variant={active.options.tone === "danger" ? "danger" : "primary"}
                        onClick={() => settle(active.id, true)}
                      >
                        {active.options.confirmLabel ?? "确定"}
                      </Button>
                    </AlertDialog.Action>
                  </div>
                </motion.div>
              </AlertDialog.Content>
            </div>
          </AlertDialog.Portal>
        )}
      </AnimatePresence>
    </AlertDialog.Root>
  );
}
