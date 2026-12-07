import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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

  const dirty = version !== saved.version;
  const blocked = Boolean(problem?.conflict) || problem?.version === version;

  function update(next: T | ((current: T) => T)) {
    setValue(next);
    setVersion((v) => v + 1);
  }

  useEffect(() => {
    if (!dirty || saving || blocked) return;
    const target = version;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        const updatedAt = await save(value, saved.updatedAt);
        setSaved({ version: target, updatedAt });
        setProblem(null);
      } catch (error) {
        const conflict = error instanceof ApiError && error.status === 409;
        const message = errorMessage(error);
        setProblem({ version: target, message, conflict });
        if (conflict) notify.warn(message);
      }
      // After the catch, not in a finally: React Compiler cannot compile `finally` yet.
      setSaving(false);
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [dirty, saving, blocked, version, value, saved.updatedAt, save]);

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
  return { value, update, status, problem, settled, edited: version > 0 };
}
