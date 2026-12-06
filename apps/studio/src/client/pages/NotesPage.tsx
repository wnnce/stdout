import { plainText } from "@blog/document/text";
import { type Doc, EMPTY_DOC } from "@blog/document/types";
import { Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { DocEditor } from "@/editor/Editor";
import { api, errorMessage, unwrap } from "@/api/client";
import type { Note, NoteSummary } from "@/api/types";
import { formatTime } from "@/lib/date";
import { uploadImage } from "@/lib/upload";
import { useInfinite, useSingleFlight } from "@/lib/useInfinite";

const PAGE_SIZE = 30;

const splitTags = (value: string) =>
  value
    .split(/[,，\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);

/** Write a note and publish it in one step; earlier notes below, newest first. */
export function NotesPage() {
  // Bumped after every change: empties the composer and reloads the list.
  const [version, setVersion] = useState(0);
  const changed = () => setVersion((v) => v + 1);
  return (
    <div className="mx-auto max-w-reading px-4 py-8">
      <h1 className="mb-6 text-heading font-semibold">随记</h1>
      <NoteComposer
        key={version}
        submitLabel="发布"
        onSubmit={async (doc, tags) => {
          await unwrap(api.POST("/api/notes", { body: { doc, tags } }));
          window.dispatchEvent(new Event("studio:published"));
          changed();
        }}
      />
      <NoteList key={version} onChanged={changed} />
    </div>
  );
}

function NoteList({ onChanged }: { onChanged: () => void }) {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [next, setNext] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Note | null>(null);
  const done = next === null;
  const once = useSingleFlight();

  function loadMore() {
    if (done) return;
    void once(async () => {
      setLoading(true);
      try {
        const query = { limit: PAGE_SIZE, ...(next ? { cursor: next } : {}) };
        const page = await unwrap(api.GET("/api/notes", { params: { query } }));
        setNotes((current) => [
          ...current,
          ...page.items.filter((n) => !current.some((c) => c.id === n.id)),
        ]);
        setNext(page.next);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    });
  }

  const sentinel = useInfinite(loadMore, !done && !error);

  async function edit(id: string) {
    try {
      setEditing(await unwrap(api.GET("/api/notes/{id}", { params: { path: { id } } })));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <>
      <ol className="mt-8 space-y-4">
        {notes.map((note) => (
          <li key={note.id} className="rounded-lg border border-border-subtle p-4">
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
                  onClick={() => edit(note.id)}
                />
                <IconButton
                  size="sm"
                  label="删除"
                  icon={<Trash2 />}
                  onClick={async () => {
                    if (!window.confirm("删除这条随记？")) return;
                    await unwrap(
                      api.DELETE("/api/notes/{id}", { params: { path: { id: note.id } } }),
                    ).then(onChanged, (e) => setError(errorMessage(e)));
                  }}
                />
              </span>
            </div>
            {editing?.id === note.id ? (
              <NoteComposer
                initial={editing}
                submitLabel="保存"
                onCancel={() => setEditing(null)}
                onSubmit={async (doc, tags) => {
                  await unwrap(
                    api.PUT("/api/notes/{id}", {
                      params: { path: { id: note.id } },
                      body: { doc, tags },
                    }),
                  );
                  onChanged();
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
          </li>
        ))}
      </ol>
      <div
        ref={sentinel}
        className="flex items-center justify-between py-4 text-caption text-fg-faint"
      >
        <span>{notes.length > 0 && `已显示 ${notes.length} 条${done ? "，没有更多了" : ""}`}</span>
        {error ? (
          <span className="text-danger-text">{error}</span>
        ) : !done ? (
          <Button size="sm" variant="ghost" loading={loading} onClick={loadMore}>
            加载更多
          </Button>
        ) : null}
      </div>
      {done && notes.length === 0 && <p className="py-12 text-center text-fg-faint">还没有随记</p>}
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
