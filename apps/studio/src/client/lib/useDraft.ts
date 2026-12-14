import { useBlocker } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/api/client";
import { confirm } from "@/components/ui/ConfirmDialog";
import { notify } from "@/components/ui/Toast";

const AUTOSAVE_DELAY_MS = 800;

interface Problem {
  /** The edit version that failed; a newer edit retries. Conflicts never retry. */
  version: number;
  message: string;
  conflict: boolean;
}

/**
 * Local edits saved to the server shortly after typing stops, one request at a time. `save`
 * receives the draft timestamp last seen (null: never saved) and returns the new one, so a save
 * from another tab shows up as a conflict instead of being overwritten.
 *
 * Edits come in two kinds. `update` changes `value` and renders. `touch` is for an edit kept
 * outside React state (the editor's document): it gives a function that applies the latest such
 * edits to a value, run only when the value is needed (saving, `read`). A touch renders only when
 * that changes what the page shows (the first edit after a save, or a newer edit after a failed
 * one), so typing does not render the page on every key: a render while the editor has focus
 * makes React walk the whole editor to save and restore the selection.
 */
export function useDraft<T>(
  initial: T,
  initialUpdatedAt: number | null,
  save: (value: T, expectedUpdatedAt: number | null) => Promise<number>,
) {
  const [value, setValue] = useState(initial);
  const [version, setVersion] = useState(0);
  const [saved, setSaved] = useState({ version: 0, updatedAt: initialUpdatedAt });
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // Written by edits and read by the autosave timer, never during render.
  const latest = useRef(0);
  const lastEditAt = useRef(0);
  const live = useRef<((current: T) => T) | null>(null);
  /** The rendered `version` already shows the state of every later touch. */
  const quiet = useRef(false);

  const dirty = version !== saved.version;
  const blocked = Boolean(problem?.conflict) || problem?.version === version;

  function nextEdit(): number {
    latest.current += 1;
    lastEditAt.current = Date.now();
    return latest.current;
  }

  function update(next: T | ((current: T) => T)) {
    setValue(next);
    setVersion(nextEdit());
  }

  function touch(apply: (current: T) => T) {
    live.current = apply;
    const next = nextEdit();
    if (quiet.current) return;
    quiet.current = true;
    setVersion(next);
  }

  /** The value with the latest touched edits applied. */
  function read(): T {
    return live.current ? live.current(value) : value;
  }

  useEffect(() => {
    if (!dirty || saving || blocked) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function run() {
      const target = latest.current;
      const next = live.current ? live.current(value) : value;
      setSaving(true);
      try {
        const updatedAt = await save(next, saved.updatedAt);
        setSaved({ version: target, updatedAt });
        setProblem(null);
      } catch (error) {
        const conflict = error instanceof ApiError && error.status === 409;
        const message = errorMessage(error);
        setProblem({ version: target, message, conflict });
        if (conflict) notify.warn(message);
      }
      // Edits made while saving show up now; the next touch renders again.
      setVersion(latest.current);
      quiet.current = false;
      // After the catch, not in a finally: React Compiler cannot compile `finally` yet.
      setSaving(false);
    }
    // Touches do not rerun this effect, so the timer waits out the latest edit itself.
    function wait() {
      const remaining = lastEditAt.current + AUTOSAVE_DELAY_MS - Date.now();
      if (remaining > 0) timer = setTimeout(wait, remaining);
      else void run();
    }
    wait();
    return () => clearTimeout(timer);
  }, [dirty, saving, blocked, value, saved.updatedAt, save]);

  // Leaving with edits not yet on the server (in the studio or the browser) asks first.
  useBlocker({
    shouldBlockFn: async () =>
      !(await confirm({
        title: "还有未保存的修改",
        description: "离开后未保存的修改会丢失，确定要离开吗？",
        confirmLabel: "离开",
        tone: "danger",
      })),
    enableBeforeUnload: () => dirty,
    disabled: !dirty,
  });

  const status = problem ? problem.message : saving ? "保存中…" : dirty ? "未保存" : "已保存";
  /** The draft is on the server and nothing is pending: safe to publish. */
  const settled = !dirty && !saving && !problem;
  return { value, update, touch, read, status, problem, settled, edited: version > 0 };
}
