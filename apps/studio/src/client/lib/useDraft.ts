import { useEffect, useState } from "react";
import { ApiError, errorMessage } from "@/api/client";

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
        setProblem({ version: target, message: errorMessage(error), conflict });
      } finally {
        setSaving(false);
      }
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [dirty, saving, blocked, version, value, saved.updatedAt, save]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const status = problem ? problem.message : saving ? "保存中…" : dirty ? "未保存" : "已保存";
  /** The draft is on the server and nothing is pending: safe to publish. */
  const settled = !dirty && !saving && !problem;
  return { value, update, status, problem, settled, edited: version > 0 };
}
