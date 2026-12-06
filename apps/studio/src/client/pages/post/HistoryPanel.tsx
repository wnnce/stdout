import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { api, errorMessage, unwrap } from "@/api/client";
import { revisionsQuery } from "@/api/queries";
import { ErrorState } from "@/components/ErrorState";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { formatTime } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";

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
  const query = useQuery(revisionsQuery(id));
  const restore = useMutation({
    mutationFn: (commit: string) =>
      unwrap(api.POST("/api/posts/{id}/restore", { params: { path: { id } }, body: { commit } })),
    onSuccess: onRestored,
  });

  return (
    <div className="space-y-3 p-4">
      {restore.isError && (
        <p className="text-small text-danger-text">{errorMessage(restore.error)}</p>
      )}
      {!canRestore && <p className="text-caption text-fg-faint">草稿保存后才能恢复版本</p>}
      {query.isPending ? (
        <ListSkeleton rows={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.data.revisions.length === 0 ? (
        <p className="text-small text-fg-faint">还没有发布过的版本</p>
      ) : (
        <ol className="space-y-2">
          <AnimatePresence initial={false}>
            {query.data.revisions.map((revision, index) => (
              <motion.li
                key={revision.commit}
                {...listItemMotion}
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
                      loading={restore.isPending && restore.variables === revision.commit}
                      disabled={!canRestore || restore.isPending}
                      onClick={() => {
                        if (window.confirm("用这个版本替换当前草稿？发布前不会影响网站。")) {
                          restore.mutate(revision.commit);
                        }
                      }}
                    >
                      恢复
                    </Button>
                  )}
                </p>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
    </div>
  );
}
