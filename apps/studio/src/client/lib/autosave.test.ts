import { describe, expect, test } from "bun:test";
import { Autosave, type AutosaveDeps, IDLE_MS, MAX_SPACING_MS, QUIET_MS } from "./autosave";

/** Lets pending promises run (the fake timers below do not wait for them). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

interface Harness {
  readonly autosave: Autosave;
  /** When each save was sent, and what. */
  readonly sent: { at: number; content: string; expected: number | null }[];
  readonly notices: string[];
  /** Moves the clock, running due timers in order. */
  advance(ms: number): Promise<void>;
  editAt(time: number): Promise<void>;
  time(): number;
}

function harness(
  options: {
    content?: () => string;
    send?: (content: string, expected: number | null) => Promise<number>;
  } = {},
): Harness {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const sent: Harness["sent"] = [];
  const notices: string[] = [];
  let version = 0;
  const deps: AutosaveDeps = {
    updatedAt: 100,
    describe: (error) => ({
      message: error instanceof Error ? error.message : String(error),
      conflict: error instanceof Error && error.message === "conflict",
    }),
    notices: {
      info: (message) => {
        notices.push(`info ${message}`);
        return 7;
      },
      success: (message) => notices.push(`success ${message}`),
      warn: (message) => notices.push(`warn ${message}`),
      error: (message) => notices.push(`error ${message}`),
      dismiss: (id) => notices.push(`dismiss ${id}`),
    },
    now: () => now,
    setTimer: (run, ms) => {
      const id = ++nextId;
      timers.set(id, { at: now + ms, run });
      return id;
    },
    clearTimer: (id) => timers.delete(id as number),
  };
  const autosave = new Autosave(deps);
  autosave.connect({
    content: options.content ?? (() => `content ${version++}`),
    send:
      options.send ??
      (async (content, expected) => {
        sent.push({ at: now, content, expected });
        return (expected ?? 0) + 1;
      }),
  });
  async function advance(ms: number) {
    const target = now + ms;
    for (;;) {
      await settle();
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].run();
    }
    now = target;
    await settle();
  }
  return {
    autosave,
    sent,
    notices,
    advance,
    editAt: async (time) => {
      await advance(time - now);
      autosave.edit();
    },
    time: () => now,
  };
}

describe("autosave", () => {
  test("saves once the writer pauses", async () => {
    const h = harness();
    await h.editAt(0);
    await h.editAt(500);
    await h.editAt(1000);
    await h.advance(1999);
    expect(h.sent).toEqual([]);
    await h.advance(1);
    expect(h.sent.map((s) => s.at)).toEqual([1000 + IDLE_MS]);
    expect(h.autosave.unsaved()).toBe(false);
  });

  test("busy writing saves further apart; a quiet spell brings it back to the shortest", async () => {
    const h = harness();
    for (const at of [0, 2500, 6500, 14_500]) await h.editAt(at);
    await h.advance(40_000);
    // Spacing 2 s, then 4 s, 8 s, 15 s (capped) after each save.
    expect(h.sent.map((s) => s.at)).toEqual([2000, 6000, 14_000, 29_000]);
    const quietEdit = h.time() + QUIET_MS;
    await h.editAt(quietEdit);
    await h.advance(30_000);
    expect(h.sent.at(-1)?.at).toBe(quietEdit + IDLE_MS);
  });

  test("writing without a pause still saves, at most 15 s after the first unsaved edit", async () => {
    const h = harness();
    for (let at = 0; at <= 40_000; at += 500) await h.editAt(at);
    // The edit at 15 s comes after the first save started: the next one is 15 s after it.
    expect(h.sent.map((s) => s.at)).toEqual([MAX_SPACING_MS, 2 * MAX_SPACING_MS]);
  });

  test("one request at a time: edits made meanwhile are saved after it, with its timestamp", async () => {
    const pending: (() => void)[] = [];
    const sent: (number | null)[] = [];
    const h = harness({
      send: (_content, expected) =>
        new Promise((resolve) => {
          sent.push(expected);
          pending.push(() => resolve((expected ?? 0) + 1));
        }),
    });
    await h.editAt(0);
    await h.advance(IDLE_MS);
    await h.editAt(3000);
    await h.advance(20_000);
    expect(sent).toEqual([100]);
    pending.shift()?.();
    await h.advance(20_000);
    expect(sent).toEqual([100, 101]);
    pending.shift()?.();
    await settle();
    expect(h.autosave.unsaved()).toBe(false);
  });

  test("content equal to what was saved is not sent again", async () => {
    const h = harness({ content: () => "same" });
    await h.editAt(0);
    await h.advance(IDLE_MS);
    await h.editAt(10_000);
    await h.advance(10_000);
    expect(h.sent).toHaveLength(1);
    expect(h.autosave.unsaved()).toBe(false);
  });

  test("a failed save waits for the next edit; a conflict stops saving", async () => {
    let fail: string | null = "offline";
    const sent: number[] = [];
    const h = harness({
      send: async (_content, expected) => {
        sent.push(Date.now());
        if (fail) throw new Error(fail);
        return (expected ?? 0) + 1;
      },
    });
    await h.editAt(0);
    await h.advance(30_000);
    expect(sent).toHaveLength(1);
    expect(h.notices).toContain("error 草稿没能保存：offline");
    expect(h.autosave.getProblem()).toMatchObject({ conflict: false });
    fail = null;
    await h.editAt(31_000);
    expect(h.autosave.getProblem()).toBeNull();
    await h.advance(30_000);
    expect(sent).toHaveLength(2);
    fail = "conflict";
    await h.editAt(70_000);
    await h.advance(30_000);
    expect(h.notices).toContain("warn conflict");
    await h.editAt(110_000);
    await h.advance(30_000);
    expect(sent).toHaveLength(3);
    expect(await h.autosave.save({ manual: true })).toBe(false);
    expect(h.notices.at(-1)).toBe("error conflict");
  });

  test("a manual save goes at once and is announced; with nothing to save, it still says so", async () => {
    const h = harness();
    await h.editAt(0);
    expect(await h.autosave.save({ manual: true })).toBe(true);
    expect(h.sent.map((s) => s.at)).toEqual([0]);
    expect(h.notices).toEqual(["success 已保存"]);
    expect(await h.autosave.save({ manual: true })).toBe(true);
    expect(h.notices).toEqual(["success 已保存", "success 已保存"]);
    // Nothing was left for the timer.
    await h.advance(30_000);
    expect(h.sent).toHaveLength(1);
  });

  test("a slow save shows a notice until it is done; a quick one shows nothing", async () => {
    let finish: (() => void) | null = null;
    const h = harness({
      send: (_content, expected) =>
        new Promise((resolve) => {
          finish = () => resolve((expected ?? 0) + 1);
        }),
    });
    await h.editAt(0);
    await h.advance(IDLE_MS + 1999);
    expect(h.notices).toEqual([]);
    await h.advance(1);
    expect(h.notices).toEqual(["info 正在保存…"]);
    (finish as (() => void) | null)?.();
    await settle();
    expect(h.notices).toEqual(["info 正在保存…", "dismiss 7"]);
  });
});
