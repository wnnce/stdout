import { useMutation, useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { api, errorMessage, unwrap } from "@/api/client";
import { revisionsQuery } from "@/api/queries";
import { ErrorState } from "@/components/ErrorState";
import { ListSkeleton } from "@/components/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { confirm } from "@/components/ui/ConfirmDialog";
import { notify } from "@/components/ui/Toast";
import { formatTime } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";

/** Published versions (git commits of the post's file); restoring copies one into the draft. */
export function HistoryPanel({
  id,
  canRestore,
  beforeRestore,
  onRestored,
}: {
  id: string;
  /** False while images upload: they are not in the draft yet. */
  canRestore: boolean;
  /** Saves what the editor has not saved yet; false when it could not. */
  beforeRestore: () => Promise<boolean>;
  onRestored: () => void;
}) {
  const query = useQuery(revisionsQuery(id));
  const restore = useMutation({
    // Unsaved edits first: an autosave after the restore would overwrite it.
    mutationFn: async (commit: string) => {
      if (!(await beforeRestore())) throw new Error("草稿没能保存，先处理保存问题再恢复版本");
      return unwrap(
        api.POST("/api/posts/{id}/restore", { params: { path: { id } }, body: { commit } }),
      );
    },
    onSuccess: () => {
      notify.success("已恢复该版本到草稿");
      onRestored();
    },
    onError: (error) => notify.error(errorMessage(error)),
  });

  return (
    <div className="p-4">
      {!canRestore && (
        <p className="mb-3 text-caption text-fg-faint">图片上传完成后才能恢复历史版本</p>
      )}
      {query.isPending ? (
        <ListSkeleton rows={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.data.revisions.length === 0 ? (
        <p className="py-10 text-center text-small text-fg-faint">还没有发布过的版本</p>
      ) : (
        <ol className="divide-y divide-border-subtle">
          <AnimatePresence initial={false}>
            {query.data.revisions.map((revision, index) => (
              <motion.li key={revision.commit} {...listItemMotion} className="py-3 first:pt-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-small text-fg">
                    {revision.message.replace(/^content: /, "")}
                  </p>
                  {index === 0 ? (
                    <Badge tone="success">最新</Badge>
                  ) : (
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<RotateCcw />}
                      loading={restore.isPending && restore.variables === revision.commit}
                      disabled={!canRestore || restore.isPending}
                      onClick={() => {
                        void confirm({
                          title: "恢复这个历史版本？",
                          description: "将用这个版本替换当前草稿，发布前不会影响线上网站。",
                          confirmLabel: "恢复到草稿",
                        }).then((ok) => {
                          if (ok) restore.mutate(revision.commit);
                        });
                      }}
                    >
                      恢复
                    </Button>
                  )}
                </div>
                <p className="mt-1 font-mono text-caption text-fg-faint tabular-nums">
                  {formatTime(revision.date)} · {revision.commit.slice(0, 7)}
                </p>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
    </div>
  );
}
