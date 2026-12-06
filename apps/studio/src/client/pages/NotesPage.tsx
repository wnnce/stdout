import { plainText } from "@blog/document/text";
import { type Doc, EMPTY_DOC } from "@blog/document/types";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { keys, noteListQuery, noteQuery } from "@/api/queries";
import type { Note, NoteSummary } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { DocEditor } from "@/editor/Editor";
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
    <div className="mx-auto max-w-reading px-4 py-8">
      <h1 className="mb-6 text-heading font-semibold">随记</h1>
      <NoteComposer
        key={composer}
        submitLabel="发布"
        onSubmit={async (doc, tags) => {
          await unwrap(api.POST("/api/notes", { body: { doc, tags } }));
          setComposer((c) => c + 1);
          void queryClient.invalidateQueries({ queryKey: keys.status });
          await queryClient.invalidateQueries({ queryKey: keys.noteLists });
        }}
      />
      <NoteList />
    </div>
  );
}

function NoteList() {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(noteListQuery);
  const [editing, setEditing] = useState<Note | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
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
    onError: (error) => setProblem(errorMessage(error)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.notes });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
  });

  async function edit(id: string) {
    try {
      setEditing(await queryClient.fetchQuery(noteQuery(id)));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  if (query.isPending) return <ListSkeleton rows={4} className="mt-8 [&>*]:h-24" />;
  // A failed "load more" keeps the notes already shown; only a failed first load replaces them.
  if (!query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const notes = [...new Map(query.data.pages.flatMap((p) => p.items).map((n) => [n.id, n]))];
  return (
    <>
      {problem && <p className="mt-4 text-small text-danger-text">{problem}</p>}
      <ol className="mt-8 space-y-4">
        <AnimatePresence initial={false}>
          {notes.map(([id, note]) => (
            <motion.li
              key={id}
              {...listItemMotion}
              className="rounded-lg border border-border-subtle p-4"
            >
              <div className="mb-2 flex items-center gap-2 text-caption text-fg-faint">
                <span className="tabular-nums">{formatTime(note.createdAt)}</span>
                {note.tags.map((tag) => (
                  <span key={tag}>#{tag}</span>
                ))}
                <span className="ml-auto flex">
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
                      if (window.confirm("删除这条随记？")) remove.mutate(id);
                    }}
                  />
                </span>
              </div>
              {editing?.id === id ? (
                <NoteComposer
                  initial={editing}
                  submitLabel="保存"
                  onCancel={() => setEditing(null)}
                  onSubmit={async (doc, tags) => {
                    await unwrap(
                      api.PUT("/api/notes/{id}", { params: { path: { id } }, body: { doc, tags } }),
                    );
                    setEditing(null);
                    void queryClient.invalidateQueries({ queryKey: keys.status });
                    await queryClient.invalidateQueries({ queryKey: keys.notes });
                  }}
                />
              ) : (
                <p className="text-small whitespace-pre-wrap">
                  {note.excerpt}
                  {note.images > 0 && (
                    <span className="ml-2 text-fg-faint">[图片 ×{note.images}]</span>
                  )}
                </p>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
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
      {notes.length === 0 && <p className="py-12 text-center text-fg-faint">还没有随记</p>}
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
  const [doc, setDoc] = useState<Doc>(initial?.doc ?? EMPTY_DOC);
  const [tags, setTags] = useState(initial?.tags.join(" ") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const empty = plainText(doc).trim() === "" && !JSON.stringify(doc).includes('"image"');

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(doc, splitTags(tags));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-canvas p-3">
      <DocEditor
        initialContent={initial?.doc ?? EMPTY_DOC}
        onChange={setDoc}
        upload={(file) => uploadImage(file)}
        onError={setError}
        className="min-h-24 text-prose-sm"
      />
      <div className="mt-2 flex items-center gap-2 border-t border-border-subtle pt-2">
        <Input
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          placeholder="标签，空格分隔"
          aria-label="标签"
          className="h-control-sm max-w-56 text-small"
        />
        {error && <span className="truncate text-caption text-danger-text">{error}</span>}
        <span className="ml-auto flex gap-2">
          {onCancel && (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              取消
            </Button>
          )}
          <Button size="sm" variant="primary" loading={busy} disabled={empty} onClick={submit}>
            {submitLabel}
          </Button>
        </span>
      </div>
    </div>
  );
}
