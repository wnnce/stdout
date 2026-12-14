/**
 * Saving a draft while it is being written. A plain object, outside React: saving renders
 * nothing unless something goes wrong. A React render while the editor has focus makes React walk
 * the whole editor to save and restore the selection, so a save that rendered "saving…" and
 * "saved" would cost a long post two of those walks.
 *
 * When it saves:
 * - once the writer pauses for `IDLE_MS`;
 * - never sooner than `spacing` after the previous save. The spacing starts at `IDLE_MS` and
 *   doubles with each save made while the writer keeps going (up to `MAX_SPACING_MS`); a quiet
 *   `QUIET_MS` resets it. Busy writing saves less often, an occasional edit saves soon;
 * - at the latest `MAX_SPACING_MS` after the first unsaved edit, even without a pause;
 * - at once when asked (`save`, `flush`): leaving the tab or the window, Ctrl/Cmd+S, publishing.
 *
 * One request at a time; content equal to what was last saved is not sent again. A failed save
 * waits for the next edit (or a manual save) to try again; a conflict stops saving altogether.
 */

/** Pause after the last edit before saving, and the shortest spacing between saves. */
export const IDLE_MS = 2000;
/** Longest spacing between saves, and the longest an edit waits to be saved. */
export const MAX_SPACING_MS = 15_000;
/** A pause this long resets the spacing to `IDLE_MS`. */
export const QUIET_MS = 10_000;
/** A save taking longer than this shows a notice until it is done. */
export const SLOW_SAVE_MS = 2000;

export interface SaveProblem {
  readonly message: string;
  /** Saved elsewhere since: saving stops, the page must be reloaded. */
  readonly conflict: boolean;
}

/** How notices are shown (the toast store), injectable for tests. */
export interface Notices {
  info(message: string, options: { duration: number }): number;
  success(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  dismiss(id: number): void;
}

/** Where the draft comes from and goes to: the page, connected after each render. */
export interface DraftSource {
  /** The draft as JSON text, as it would be saved now. */
  readonly content: () => string;
  /** Sends `content`, guarded by `expectedUpdatedAt`; returns the draft's new timestamp. */
  readonly send: (content: string, expectedUpdatedAt: number | null) => Promise<number>;
}

export interface AutosaveDeps {
  /** The draft timestamp last seen (null: none yet). */
  readonly updatedAt: number | null;
  /** Whether a failure is a conflict, and how to say what went wrong. */
  readonly describe: (error: unknown) => SaveProblem;
  readonly notices: Notices;
  readonly now?: () => number;
  readonly setTimer?: (run: () => void, ms: number) => unknown;
  readonly clearTimer?: (timer: unknown) => void;
}

export class Autosave {
  private updatedAt: number | null;
  /** Edits made, and how many of them are on the server. */
  private edits = 0;
  private savedEdits = 0;
  private lastEditAt = Number.NEGATIVE_INFINITY;
  /** When the oldest edit not yet being saved was made. */
  private pendingSince: number | null = null;
  private lastSaveAt = Number.NEGATIVE_INFINITY;
  private spacing = IDLE_MS;
  private savedContent: string | null = null;
  private saving: Promise<boolean> | null = null;
  private timer: unknown = null;
  private problem: (SaveProblem & { readonly atEdit: number }) | null = null;
  private readonly listeners = new Set<() => void>();
  private source: DraftSource | null = null;
  private readonly now: () => number;
  private readonly setTimer: (run: () => void, ms: number) => unknown;
  private readonly clearTimer: (timer: unknown) => void;

  constructor(private readonly deps: AutosaveDeps) {
    this.updatedAt = deps.updatedAt;
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
    this.clearTimer =
      deps.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  }

  /** The page's current content and sender; saves use the latest connected. */
  connect(source: DraftSource): void {
    this.source = source;
  }

  /** Records an edit; the save follows the rules above. */
  edit(): void {
    const now = this.now();
    if (now - this.lastEditAt >= QUIET_MS) this.spacing = IDLE_MS;
    this.lastEditAt = now;
    this.edits += 1;
    this.pendingSince ??= now;
    // A newer edit tries again after a failure; a conflict stays.
    if (this.problem && !this.problem.conflict) this.setProblem(null);
    this.schedule();
  }

  /** Edits not on the server yet (or being sent). */
  unsaved(): boolean {
    return this.edits !== this.savedEdits || this.saving !== null;
  }

  /** What went wrong with the last save, if anything. */
  readonly getProblem = (): SaveProblem | null => this.problem;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Saves now (after a save in progress). `manual`: the writer asked (Ctrl/Cmd+S), so the outcome
   * is announced. Resolves true when everything is on the server.
   */
  async save(options: { manual?: boolean } = {}): Promise<boolean> {
    const manual = options.manual ?? false;
    while (this.saving) await this.saving;
    this.cancelTimer();
    if (this.problem?.conflict) {
      if (manual) this.deps.notices.error(this.problem.message);
      return false;
    }
    if (this.edits === this.savedEdits) {
      if (manual) this.deps.notices.success("已保存");
      return true;
    }
    this.saving = this.attempt(manual);
    const saved = await this.saving;
    this.saving = null;
    this.schedule();
    return saved && this.edits === this.savedEdits;
  }

  /** Saves what is pending; true when everything is on the server (before publishing). */
  flush(): Promise<boolean> {
    return this.save();
  }

  dispose(): void {
    this.cancelTimer();
    this.listeners.clear();
  }

  private async attempt(manual: boolean): Promise<boolean> {
    const source = this.source;
    if (!source) return false;
    const target = this.edits;
    const content = source.content();
    this.pendingSince = null;
    if (content === this.savedContent) {
      // Edited back to what is saved: nothing to send.
      this.savedEdits = target;
      if (manual) this.deps.notices.success("已保存");
      return true;
    }
    const startedAt = this.now();
    this.lastSaveAt = startedAt;
    let notice: number | null = null;
    const slow = this.setTimer(() => {
      notice = this.deps.notices.info("正在保存…", { duration: 0 });
    }, SLOW_SAVE_MS);
    try {
      this.updatedAt = await source.send(content, this.updatedAt);
      this.savedContent = content;
      this.savedEdits = target;
      this.setProblem(null);
      if (manual) this.deps.notices.success("已保存");
      return true;
    } catch (error) {
      const problem = this.deps.describe(error);
      this.setProblem({ ...problem, atEdit: this.edits });
      if (problem.conflict) this.deps.notices.warn(problem.message);
      else this.deps.notices.error(`草稿没能保存：${problem.message}`);
      this.pendingSince ??= startedAt;
      return false;
    } finally {
      this.clearTimer(slow);
      if (notice !== null) this.deps.notices.dismiss(notice);
      // The next save keeps further apart while the writer keeps going.
      this.spacing = Math.min(this.spacing * 2, MAX_SPACING_MS);
    }
  }

  /** Arms the timer for the next save, if one is due and none is under way. */
  private schedule(): void {
    if (this.timer !== null || this.saving || this.edits === this.savedEdits) return;
    // After a failure, wait for the next edit (it clears the problem) or a manual save.
    if (this.problem) return;
    const wait = Math.max(0, this.due() - this.now());
    this.timer = this.setTimer(() => {
      this.timer = null;
      if (this.now() < this.due()) this.schedule();
      else void this.save();
    }, wait);
  }

  private due(): number {
    const afterPause = Math.max(this.lastEditAt + IDLE_MS, this.lastSaveAt + this.spacing);
    const latest = (this.pendingSince ?? this.lastEditAt) + MAX_SPACING_MS;
    return Math.min(afterPause, latest);
  }

  private cancelTimer(): void {
    if (this.timer === null) return;
    this.clearTimer(this.timer);
    this.timer = null;
  }

  private setProblem(problem: (SaveProblem & { readonly atEdit: number }) | null): void {
    if (problem === this.problem) return;
    this.problem = problem;
    for (const listener of this.listeners) listener();
  }
}

/**
 * `objectJson` (an object's JSON text) with one more field whose value is already JSON text:
 * a draft's fields with the editor's document, without serializing the document again.
 */
export function withJsonField(objectJson: string, name: string, valueJson: string): string {
  const field = `${JSON.stringify(name)}:${valueJson}`;
  return objectJson === "{}" ? `{${field}}` : `${objectJson.slice(0, -1)},${field}}`;
}
