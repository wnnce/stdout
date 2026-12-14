import { useBlocker } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { ApiError, errorMessage } from "@/api/client";
import { confirm } from "@/components/ui/ConfirmDialog";
import { notify } from "@/components/ui/Toast";
import { Autosave, type SaveProblem } from "./autosave";

export interface AutosaveOptions {
  /** The draft timestamp the page loaded (null: no draft yet). */
  readonly updatedAt: number | null;
  /** The draft as JSON text, read when a save starts. */
  readonly content: () => string;
  /** Sends `content`; returns the draft's new timestamp. */
  readonly send: (content: string, expectedUpdatedAt: number | null) => Promise<number>;
}

function describe(error: unknown): SaveProblem {
  return {
    message: errorMessage(error),
    conflict: error instanceof ApiError && error.status === 409,
  };
}

/**
 * Saves a draft while it is written (`Autosave`): `edit` records a change, `flush` saves what is
 * pending (before publishing). Renders only when a save fails. Also saves when the tab or the
 * window is left, on Ctrl/Cmd+S (announced), and before leaving the page, which asks first when
 * the draft could not be saved.
 */
export function useAutosave(options: AutosaveOptions) {
  const [autosave] = useState(
    () => new Autosave({ updatedAt: options.updatedAt, describe, notices: notify }),
  );
  // The page's latest content and sender, for saves that start outside a render.
  useLayoutEffect(() => {
    autosave.connect({ content: options.content, send: options.send });
  });
  const problem = useSyncExternalStore(autosave.subscribe, autosave.getProblem);

  useEffect(() => {
    const saveNow = () => void autosave.save();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "s" || !(event.metaKey || event.ctrlKey) || event.altKey) {
        return;
      }
      event.preventDefault();
      void autosave.save({ manual: true });
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", saveNow);
    window.addEventListener("pagehide", saveNow);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", saveNow);
      window.removeEventListener("pagehide", saveNow);
      document.removeEventListener("keydown", onKey);
      autosave.dispose();
    };
  }, [autosave]);

  // Leaving with edits not on the server: save them first, ask only when that fails.
  useBlocker({
    shouldBlockFn: async () => {
      if (!autosave.unsaved() || (await autosave.flush())) return false;
      return !(await confirm({
        title: "还有未保存的修改",
        description: "草稿没能保存，离开后这些修改会丢失，确定要离开吗？",
        confirmLabel: "离开",
        tone: "danger",
      }));
    },
    enableBeforeUnload: () => autosave.unsaved(),
  });

  return {
    /** Records a change of the draft. */
    edit: () => autosave.edit(),
    /** Saves what is pending; true when the draft is on the server. */
    flush: () => autosave.flush(),
    /** Why the last save failed, while it stands. */
    problem,
  };
}
