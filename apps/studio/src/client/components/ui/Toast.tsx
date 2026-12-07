import { AlertTriangle, CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

export type NotifyLevel = "info" | "success" | "warn" | "error";

export interface NotifyAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface NotifyOptions {
  readonly description?: string;
  /** Auto-dismiss delay in milliseconds; pass `0` to keep until dismissed. */
  readonly duration?: number;
  readonly action?: NotifyAction;
}

export interface ToastItem {
  readonly id: number;
  readonly level: NotifyLevel;
  readonly message: string;
  readonly description?: string;
  readonly duration: number;
  readonly action?: NotifyAction;
  readonly createdAt: number;
}

const MAX_TOASTS = 4;

const DEFAULT_DURATION_MS: Readonly<Record<NotifyLevel, number>> = {
  info: 3200,
  success: 3200,
  warn: 4500,
  error: 5500,
};

let nextId = 1;
let items: readonly ToastItem[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToasts(): readonly ToastItem[] {
  return items;
}

function push(level: NotifyLevel, message: string, options?: NotifyOptions): number {
  const duration = options?.duration ?? DEFAULT_DURATION_MS[level];
  const now = Date.now();
  const existing = items.find(
    (item) =>
      item.level === level && item.message === message && item.description === options?.description,
  );
  if (existing) {
    items = items.map((item) =>
      item.id === existing.id ? { ...item, duration, createdAt: now } : item,
    );
    emit();
    return existing.id;
  }

  const entry: ToastItem = {
    id: nextId++,
    level,
    message,
    duration,
    createdAt: now,
    ...(options?.description !== undefined ? { description: options.description } : {}),
    ...(options?.action !== undefined ? { action: options.action } : {}),
  };
  const next = [...items, entry];
  items = next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
  emit();
  return entry.id;
}

function dismiss(id?: number): void {
  if (id === undefined) {
    if (items.length === 0) return;
    items = [];
    emit();
    return;
  }
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

/** Global top-center notifications with `info`, `success`, `warn`, and `error` levels. */
export const notify = {
  info: (message: string, options?: NotifyOptions) => push("info", message, options),
  success: (message: string, options?: NotifyOptions) => push("success", message, options),
  warn: (message: string, options?: NotifyOptions) => push("warn", message, options),
  error: (message: string, options?: NotifyOptions) => push("error", message, options),
  dismiss,
};

const LEVEL_STYLES: Readonly<
  Record<NotifyLevel, { icon: typeof Info; iconClass: string; borderClass: string }>
> = {
  info: { icon: Info, iconClass: "text-info-text", borderClass: "border-border" },
  success: { icon: CheckCircle2, iconClass: "text-success-text", borderClass: "border-border" },
  warn: {
    icon: AlertTriangle,
    iconClass: "text-warning-text",
    borderClass: "border-warning-line",
  },
  error: { icon: CircleAlert, iconClass: "text-danger-text", borderClass: "border-danger-line" },
};

function ToastCard({ item }: { item: ToastItem }) {
  const remainingRef = useRef(item.duration);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const pausedRef = useRef(false);

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function startTimer(ms: number) {
    clearTimer();
    if (ms <= 0) return;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => dismiss(item.id), ms);
  }

  useEffect(() => {
    const remaining = Math.max(0, item.duration - (Date.now() - item.createdAt));
    remainingRef.current = remaining;
    if (!pausedRef.current && item.duration > 0) {
      startedAtRef.current = Date.now();
      timerRef.current = window.setTimeout(() => dismiss(item.id), remaining);
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [item.id, item.duration, item.createdAt]);

  function pause() {
    if (item.duration <= 0 || pausedRef.current) return;
    pausedRef.current = true;
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    clearTimer();
  }

  function resume() {
    if (item.duration <= 0 || !pausedRef.current) return;
    pausedRef.current = false;
    startTimer(remainingRef.current);
  }

  const style = LEVEL_STYLES[item.level];
  const Icon = style.icon;
  const urgent = item.level === "error" || item.level === "warn";

  return (
    <motion.div
      layout
      role={urgent ? "alert" : "status"}
      initial={{ opacity: 0, y: -12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.96, transition: { duration: 0.14 } }}
      transition={{ type: "spring", stiffness: 460, damping: 34 }}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className={cn(
        "pointer-events-auto flex w-full items-start gap-2.5 rounded-lg border bg-elevated px-3.5 py-2.5 text-small text-fg shadow-popover",
        style.borderClass,
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", style.iconClass)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-medium text-fg">{item.message}</p>
        {item.description && (
          <p className="mt-0.5 text-caption leading-relaxed text-fg-muted">{item.description}</p>
        )}
      </div>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick();
            dismiss(item.id);
          }}
          className="shrink-0 cursor-pointer rounded-sm px-1.5 py-0.5 text-caption font-medium text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="关闭通知"
        onClick={() => dismiss(item.id)}
        className="mt-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-fg-faint transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <X className="size-3.5" />
      </button>
    </motion.div>
  );
}

/** Mounted once at the app root to display top-center notifications. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, getToasts, () => []);

  return (
    <section
      aria-live="polite"
      aria-label="通知"
      className="pointer-events-none fixed inset-x-4 top-4 z-50 mx-auto flex max-w-sm flex-col items-center gap-2"
    >
      <AnimatePresence initial={false}>
        {list.map((item) => (
          <ToastCard key={item.id} item={item} />
        ))}
      </AnimatePresence>
    </section>
  );
}
