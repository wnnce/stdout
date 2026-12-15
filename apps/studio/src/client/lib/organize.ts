/**
 * Organizing posts and categories (Design 07). A change shows at once and goes to the server in
 * the background: one request at a time, and whatever is done while a request is out goes in the
 * next one. When the server asks for a confirmation (published posts would appear on the site or
 * leave it), the author decides; declining, or any failure, drops what is still waiting and
 * reads the server's state again, which undoes what was shown.
 */
import {
  applyCategoryOperation,
  categoryWithDescendants,
  isPrivateCategory,
} from "@blog/content/categories";
import type { Category, CategoryOverview, OrganizeOperation, OrganizeResult } from "@/api/types";

export type OrganizeImpact = Extract<OrganizeResult, { status: "confirm" }>["impact"];

export interface OrganizeTimer {
  readonly set: (fn: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
}

export interface OrganizeEffects {
  readonly send: (
    operations: readonly OrganizeOperation[],
    confirmVisibility: boolean,
  ) => Promise<OrganizeResult>;
  readonly confirm: (impact: OrganizeImpact) => Promise<boolean>;
  /** Shows operations before the server has them. */
  readonly show: (operations: readonly OrganizeOperation[]) => void;
  /** Reads the server's state again: once everything is in, or after a batch was dropped. */
  readonly refresh: () => void;
  readonly fail: (error: unknown) => void;
  /** Wait this long after the last operation before sending; resets on each new operation. */
  readonly debounceMs?: number;
  readonly timer?: OrganizeTimer;
}

export type OrganizeStatus = "idle" | "pending" | "syncing";

interface Waiting {
  readonly operations: readonly OrganizeOperation[];
  readonly settle: (applied: boolean) => void;
}

const DEFAULT_TIMER: OrganizeTimer = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export class OrganizeQueue {
  private waiting: Waiting[] = [];
  private sending = false;
  private pendingTimer: unknown = null;
  private readonly debounceMs: number;
  private readonly timer: OrganizeTimer;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly effects: OrganizeEffects) {
    this.debounceMs = effects.debounceMs ?? 0;
    this.timer = effects.timer ?? DEFAULT_TIMER;
  }

  /** For `useSyncExternalStore`, hence arrow functions. */
  readonly status = (): OrganizeStatus => {
    if (this.sending) return "syncing";
    return this.waiting.length > 0 ? "pending" : "idle";
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Shows the operations and schedules them; resolves to whether they were applied. */
  enqueue(operations: readonly OrganizeOperation[]): Promise<boolean> {
    if (operations.length === 0) return Promise.resolve(true);
    this.effects.show(operations);
    const settled = new Promise<boolean>((settle) => this.waiting.push({ operations, settle }));
    if (this.debounceMs > 0) {
      this.reschedule();
      this.emit();
    } else {
      this.emit();
      void this.drain();
    }
    return settled;
  }

  /** Cancels any settle wait and sends queued operations immediately. */
  flush(): void {
    this.clearTimer();
    if (this.waiting.length > 0) void this.drain();
  }

  private reschedule(): void {
    this.clearTimer();
    this.pendingTimer = this.timer.set(() => {
      this.pendingTimer = null;
      void this.drain();
    }, this.debounceMs);
  }

  private clearTimer(): void {
    if (this.pendingTimer === null) return;
    this.timer.clear(this.pendingTimer);
    this.pendingTimer = null;
  }

  /** Sends what is waiting, batch after batch, until nothing is ready to go. */
  private async drain(): Promise<void> {
    if (this.sending || this.waiting.length === 0) return;
    this.clearTimer();
    this.sending = true;
    this.emit();
    while (this.waiting.length > 0 && this.pendingTimer === null) {
      const batch = this.waiting;
      this.waiting = [];
      const applied = await this.send(batch.flatMap((entry) => entry.operations));
      for (const entry of batch) entry.settle(applied);
      if (!applied) {
        // What came after may build on what was dropped (a category it created).
        this.clearTimer();
        for (const entry of this.waiting) entry.settle(false);
        this.waiting = [];
        break;
      }
    }
    this.sending = false;
    this.emit();
    // Refresh only when nothing is still pending; otherwise it would clobber optimistic edits.
    if (this.waiting.length === 0) this.effects.refresh();
  }

  private async send(batch: readonly OrganizeOperation[]): Promise<boolean> {
    try {
      let result = await this.effects.send(batch, false);
      if (result.status === "confirm") {
        if (!(await this.effects.confirm(result.impact))) return false;
        result = await this.effects.send(batch, true);
      }
      return result.status === "applied";
    } catch (error) {
      this.effects.fail(error);
      return false;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

/** The categories after the operations. */
export function categoriesAfter(
  categories: readonly Category[],
  operations: readonly OrganizeOperation[],
): Category[] {
  let list: Category[] = [...categories];
  for (const op of operations) if (op.type !== "movePosts") list = applyCategoryOperation(list, op);
  return list;
}

/**
 * The overview after the operations. `categoryOf` says where a post was, when the studio knows
 * (undefined: it does not, and the counts wait for the server).
 */
export function overviewAfter(
  overview: CategoryOverview,
  operations: readonly OrganizeOperation[],
  categoryOf: (postId: string) => string | null | undefined,
): CategoryOverview {
  const counts: Record<string, number> = { ...overview.counts };
  let uncategorized = overview.uncategorized;
  const where = new Map<string, string | null>();
  const add = (category: string | null, n: number) => {
    if (category === null) uncategorized += n;
    else counts[category] = (counts[category] ?? 0) + n;
  };
  for (const op of operations) {
    if (op.type !== "movePosts") continue;
    for (const id of op.ids) {
      const from = where.has(id) ? where.get(id) : categoryOf(id);
      if (from === undefined || from === op.category) continue;
      add(from, -1);
      add(op.category, 1);
      where.set(id, op.category);
    }
  }
  return {
    ...overview,
    categories: categoriesAfter(overview.categories, operations),
    counts,
    uncategorized,
  };
}

interface ListedPost {
  readonly id: string;
  readonly category: string | null;
  readonly private: boolean;
}

/**
 * A page of a post list after the operations: moved posts get their new category, and leave a
 * list filtered by a category they are no longer in.
 */
export function pageAfter<T extends ListedPost>(
  page: { readonly items: readonly T[]; readonly total: number },
  filter: string | undefined,
  categories: readonly Category[],
  operations: readonly OrganizeOperation[],
  uncategorized: string,
): { items: T[]; total: number } {
  const moved = new Map<string, string | null>();
  for (const op of operations) {
    if (op.type === "movePosts") for (const id of op.ids) moved.set(id, op.category);
  }
  const inside = insideFilter(filter, categories, uncategorized);
  const items: T[] = [];
  let removed = 0;
  for (const item of page.items) {
    const category = moved.has(item.id) ? (moved.get(item.id) ?? null) : item.category;
    if (!inside(category)) {
      removed += 1;
      continue;
    }
    items.push({ ...item, category, private: isPrivateCategory(categories, category) });
  }
  return { items, total: page.total - removed };
}

/** Whether a post in a category belongs in a list with this `category` filter. */
export function insideFilter(
  filter: string | undefined,
  categories: readonly Category[],
  uncategorized: string,
): (category: string | null) => boolean {
  if (filter === undefined) return () => true;
  if (filter === uncategorized) return (category) => category === null;
  const ids = categoryWithDescendants(categories, filter);
  return (category) => category !== null && ids.has(category);
}
