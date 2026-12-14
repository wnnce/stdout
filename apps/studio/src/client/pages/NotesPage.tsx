import { type Doc, EMPTY_DOC } from "@blog/document/types";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Hash, Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { keys, noteListQuery, noteQuery } from "@/api/queries";
import type { Note, NoteSummary } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { confirm } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { notify } from "@/components/ui/Toast";
import { DocEditor, type EditorHandle } from "@/editor/Editor";
import { formatTime } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";
import { uploadImage } from "@/lib/upload";
import { useSentinel } from "@/lib/useSentinel";

const splitTags = (value: string) =>
  value
    .split(/[,，\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);

type NotePages = InfiniteData<{ items: NoteSummary[]; next: string | null }>;

/** Write a note and publish it in one step; earlier notes below, newest first. */
export function NotesPage() {
  const queryClient = useQueryClient();
  // Bumped after publishing: the composer starts empty again.
  const [composer, setComposer] = useState(0);
  return (
    <PageContainer>
      <PageHeader
        title="随记"
        description="记录零散想法与片段，发布后会直接出现在随记流与热力图中。"
      />
      <div className="max-w-reading">
        <NoteComposer
          key={composer}
          submitLabel="发布"
          onSubmit={async (doc, tags) => {
            await unwrap(api.POST("/api/notes", { body: { doc, tags } }));
            setComposer((c) => c + 1);
            notify.success("随记已发布");
            void queryClient.invalidateQueries({ queryKey: keys.status });
            await queryClient.invalidateQueries({ queryKey: keys.noteLists });
          }}
        />
        <NoteList />
      </div>
    </PageContainer>
  );
}

function NoteList() {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(noteListQuery);
  const [editing, setEditing] = useState<Note | null>(null);
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };
  const sentinel = useSentinel(loadMore, query.hasNextPage);

  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/api/notes/{id}", { params: { path: { id } } })),
    // The note leaves at once (and animates out); a failure brings the list back.
    onMutate: (id) => {
      queryClient.setQueryData<NotePages>(
        noteListQuery.queryKey,
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.filter((note) => note.id !== id),
            })),
          },
      );
    },
    onSuccess: () => notify.success("随记已删除"),
    onError: (error) => notify.error(errorMessage(error)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.notes });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
  });

  async function edit(id: string) {
    try {
      setEditing(await queryClient.fetchQuery(noteQuery(id)));
    } catch (error) {
      notify.error(errorMessage(error));
    }
  }

  if (query.isPending) return <ListSkeleton rows={4} className="mt-8 [&>*]:h-20" />;
  // A failed "load more" keeps the notes already shown; only a failed first load replaces them.
  if (!query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const notes = [...new Map(query.data.pages.flatMap((p) => p.items).map((n) => [n.id, n]))];
  return (
    <>
      {notes.length > 0 ? (
        <ol className="mt-8 divide-y divide-border-subtle border-t border-border-subtle">
          <AnimatePresence initial={false}>
            {notes.map(([id, note]) => {
              const isEditing = editing?.id === id;
              return (
                <motion.li key={id} {...listItemMotion} className="group py-4">
                  {isEditing ? (
                    <NoteComposer
                      initial={editing}
                      submitLabel="保存"
                      onCancel={() => setEditing(null)}
                      onSubmit={async (doc, tags) => {
                        await unwrap(
                          api.PUT("/api/notes/{id}", {
                            params: { path: { id } },
                            body: { doc, tags },
                          }),
                        );
                        setEditing(null);
                        notify.success("随记已更新");
                        void queryClient.invalidateQueries({ queryKey: keys.status });
                        await queryClient.invalidateQueries({ queryKey: keys.notes });
                      }}
                    />
                  ) : (
                    <>
                      <div className="mb-1.5 flex items-center gap-2 text-caption text-fg-faint">
                        <span className="tabular-nums">{formatTime(note.createdAt)}</span>
                        {note.tags.map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                        <span className="ml-auto flex gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <IconButton
                            size="sm"
                            label="编辑"
                            icon={<Pencil />}
                            onClick={() => void edit(id)}
                          />
                          <IconButton
                            size="sm"
                            label="删除"
                            icon={<Trash2 />}
                            onClick={() => {
                              void confirm({
                                title: "删除这条随记？",
                                description: "删除后会从站点随记流中移除。",
                                confirmLabel: "删除",
                                tone: "danger",
                              }).then((ok) => {
                                if (ok) remove.mutate(id);
                              });
                            }}
                          />
                        </span>
                      </div>
                      <p className="text-small leading-relaxed whitespace-pre-wrap text-fg">
                        {note.excerpt}
                        {note.images > 0 && (
                          <span className="ml-2 text-fg-faint">[图片 ×{note.images}]</span>
                        )}
                      </p>
                    </>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      ) : (
        <p className="mt-8 border-t border-border-subtle py-12 text-center text-small text-fg-faint">
          还没有随记
        </p>
      )}
      <div
        ref={sentinel}
        className="flex items-center justify-between py-4 text-caption text-fg-faint"
      >
        <span>
          {notes.length > 0 &&
            `已显示 ${notes.length} 条${query.hasNextPage ? "" : "，没有更多了"}`}
        </span>
        {query.isFetchNextPageError ? (
          <span className="text-danger-text">{errorMessage(query.error)}</span>
        ) : query.hasNextPage ? (
          <Button size="sm" variant="ghost" loading={query.isFetchingNextPage} onClick={loadMore}>
            加载更多
          </Button>
        ) : null}
      </div>
    </>
  );
}

function NoteComposer({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Note;
  submitLabel: string;
  onSubmit: (doc: Doc, tags: string[]) => Promise<void>;
  onCancel?: () => void;
}) {
  const [editor, setEditor] = useState<EditorHandle | null>(null);
  // Renders only when it changes, not on every key: the document is read when submitting.
  const [empty, setEmpty] = useState(initial === undefined);
  const [tags, setTags] = useState(initial?.tags.join(" ") ?? "");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function submit() {
    if (!editor) return;
    setBusy(true);
    try {
      await onSubmit(editor.read(), splitTags(tags));
    } catch (e) {
      notify.error(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="rounded-md border border-border bg-canvas transition-[border-color,box-shadow] duration-150 focus-within:border-focus focus-within:ring-2 focus-within:ring-focus-ring">
      <div className="px-3.5 py-3">
        <DocEditor
          initialContent={initial?.doc ?? EMPTY_DOC}
          onChange={(handle) => setEmpty(handle.isEmpty())}
          onReady={setEditor}
          upload={(file) => uploadImage(file)}
          onError={(msg) => notify.error(msg)}
          onUploadingChange={setUploading}
          compact
          placeholder="记录此刻的想法…"
          className="min-h-24 text-prose-sm"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle px-3 py-2">
        <label className="flex min-w-0 flex-1 items-center gap-1.5 text-fg-faint">
          <Hash className="size-3.5 shrink-0" />
          <input
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="标签，用空格分隔"
            aria-label="标签"
            className="w-full min-w-28 bg-transparent text-small text-fg outline-none placeholder:text-fg-faint"
          />
        </label>
        <span className="ml-auto flex items-center gap-1.5">
          {onCancel && (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              取消
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={empty || uploading}
            onClick={submit}
          >
            {submitLabel}
          </Button>
        </span>
      </div>
    </div>
  );
}
