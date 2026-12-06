import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { api, errorMessage, unwrap } from "@/api/client";
import type { Revision } from "@/api/types";
import { formatTime } from "@/lib/date";

/** Published versions (git commits of the post's file); restoring copies one into the draft. */
export function HistoryPanel({
  id,
  canRestore,
  onRestored,
}: {
  id: string;
  canRestore: boolean;
  onRestored: () => void;
}) {
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);

  useEffect(() => {
    unwrap(api.GET("/api/posts/{id}/revisions", { params: { path: { id } } })).then(
      ({ revisions }) => setRevisions(revisions),
      (e) => setError(errorMessage(e)),
    );
  }, [id]);

  async function restore(commit: string) {
    if (!window.confirm("用这个版本替换当前草稿？发布前不会影响网站。")) return;
    setRestoring(commit);
    try {
      await unwrap(
        api.POST("/api/posts/{id}/restore", { params: { path: { id } }, body: { commit } }),
      );
      onRestored();
    } catch (e) {
      setError(errorMessage(e));
      setRestoring(null);
    }
  }

  return (
    <div className="space-y-3 p-4">
      <h2 className="text-body font-semibold">版本历史</h2>
      {error && <p className="text-small text-danger-text">{error}</p>}
      {!canRestore && <p className="text-caption text-fg-faint">草稿保存后才能恢复版本</p>}
      {revisions === null ? (
        <p className="text-small text-fg-faint">加载中…</p>
      ) : revisions.length === 0 ? (
        <p className="text-small text-fg-faint">还没有发布过的版本</p>
      ) : (
        <ol className="space-y-2">
          {revisions.map((revision, index) => (
            <li
              key={revision.commit}
              className="rounded-md border border-border-subtle bg-canvas p-3"
            >
              <p className="text-small">{revision.message.replace(/^content: /, "")}</p>
              <p className="mt-1 flex items-center justify-between text-caption text-fg-faint">
                <span className="tabular-nums">
                  {formatTime(revision.date)} · {revision.commit.slice(0, 7)}
                </span>
                {index === 0 ? (
                  <span>最新</span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={restoring === revision.commit}
                    disabled={!canRestore || restoring !== null}
                    onClick={() => restore(revision.commit)}
                  >
                    恢复
                  </Button>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
