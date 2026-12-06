import type { Doc } from "@blog/document";
import { ArrowLeft, Eye, History, PanelRight, PenLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { DocEditor } from "@/editor/Editor";
import { api, errorMessage, unwrap } from "@/api/client";
import type { PostDetail, PostDraft, PostStatus } from "@/api/types";
import { cn } from "@/lib/cn";
import { Link, navigate } from "@/lib/router";
import { uploadImage } from "@/lib/upload";
import { useDraft } from "@/lib/useDraft";
import { HistoryPanel } from "./post/HistoryPanel";
import { Preview } from "./post/Preview";
import { PostSettings } from "./post/PostSettings";

const STATUS_BADGE: Record<PostStatus, { label: string; tone: "neutral" | "success" | "warning" }> =
  {
    draft: { label: "草稿", tone: "neutral" },
    published: { label: "已发布", tone: "success" },
    changed: { label: "有未发布修改", tone: "warning" },
  };

type Panel = "settings" | "history" | null;

export function PostEditPage({ id }: { id: string }) {
  // Bumped after a restore or discard: the loader remounts and the editor gets the new document.
  const [generation, setGeneration] = useState(0);
  return <PostLoader key={generation} id={id} onReload={() => setGeneration((g) => g + 1)} />;
}

function PostLoader({ id, onReload }: { id: string; onReload: () => void }) {
  const [detail, setDetail] = useState<PostDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    unwrap(api.GET("/api/posts/{id}", { params: { path: { id } } })).then(setDetail, (e) =>
      setError(errorMessage(e)),
    );
  }, [id]);

  if (error) return <p className="p-8 text-danger-text">{error}</p>;
  if (!detail) return <p className="p-8 text-small text-fg-faint">加载中…</p>;
  return <Editor detail={detail} onReload={onReload} />;
}

function Editor({ detail, onReload }: { detail: PostDetail; onReload: () => void }) {
  const id = detail.post.id;
  const [status, setStatus] = useState<PostStatus>(detail.status);
  const [panel, setPanel] = useState<Panel>(null);
  const [previewing, setPreviewing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState("");
  const draft = useDraft<PostDraft>(detail.post, detail.draftUpdatedAt, async (post, expected) => {
    const { updatedAt } = await unwrap(
      api.PUT("/api/posts/{id}/draft", {
        params: { path: { id } },
        body: { post, expectedUpdatedAt: expected },
      }),
    );
    return updatedAt;
  });
  const post = draft.value;
  // Uploads of locked posts get unguessable names; the editor reads the flag at upload time.
  const secret = useRef(post.encryption !== null);
  secret.current = post.encryption !== null;

  function edit(patch: Partial<PostDraft>) {
    draft.update((current) => ({ ...current, ...patch }));
    setNotice(null);
    if (status === "published") setStatus("changed");
  }

  async function publish() {
    setPublishing(true);
    try {
      await unwrap(
        api.POST("/api/posts/{id}/publish", { params: { path: { id } }, body: { message } }),
      );
      setStatus("published");
      setMessage("");
      setNotice("已发布，网站会在构建完成后更新");
      window.dispatchEvent(new Event("studio:published"));
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setPublishing(false);
    }
  }

  const badge = STATUS_BADGE[status];
  const canPublish = draft.settled && status !== "published";

  return (
    <div className="flex min-h-dvh">
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-border-subtle bg-canvas px-4">
          <Link
            to="/"
            className="flex items-center gap-1 text-small text-fg-muted hover:text-fg [&_svg]:size-4"
          >
            <ArrowLeft />
            文章
          </Link>
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <span
            aria-live="polite"
            className={cn(
              "truncate text-caption",
              draft.problem ? "text-danger-text" : "text-fg-faint",
            )}
          >
            {notice ?? draft.status}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <IconButton
              label={previewing ? "继续编辑" : "预览"}
              icon={previewing ? <PenLine /> : <Eye />}
              onClick={() => setPreviewing((p) => !p)}
            />
            <IconButton
              label="版本历史"
              icon={<History />}
              aria-pressed={panel === "history"}
              className={cn(panel === "history" && "bg-surface-active text-fg")}
              onClick={() => setPanel((p) => (p === "history" ? null : "history"))}
            />
            <IconButton
              label="文章设置"
              icon={<PanelRight />}
              aria-pressed={panel === "settings"}
              className={cn(panel === "settings" && "bg-surface-active text-fg")}
              onClick={() => setPanel((p) => (p === "settings" ? null : "settings"))}
            />
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="primary"
                  size="sm"
                  className="ml-1"
                  loading={publishing}
                  disabled={!canPublish}
                >
                  发布
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-2 p-3">
                <p className="text-small font-medium">发布这篇文章</p>
                <Input
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="发布说明（可选，记录在版本历史里）"
                  aria-label="发布说明"
                />
                <div className="flex justify-end">
                  <PopoverClose asChild>
                    <Button variant="primary" size="sm" onClick={publish}>
                      确认发布
                    </Button>
                  </PopoverClose>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </header>

        <div className={cn("mx-auto max-w-reading px-4 py-12 md:px-0", previewing && "hidden")}>
          <textarea
            value={post.title}
            onChange={(event) => edit({ title: event.target.value.replace(/\n/g, "") })}
            placeholder="无标题"
            rows={1}
            aria-label="标题"
            className="mb-6 field-sizing-content w-full resize-none bg-transparent text-display font-semibold tracking-tight outline-none placeholder:text-fg-faint"
          />
          <DocEditor
            initialContent={detail.post.doc}
            onChange={(doc: Doc) => edit({ doc })}
            upload={(file) => uploadImage(file, secret.current)}
            onError={setNotice}
          />
        </div>
        {previewing && <Preview title={post.title} doc={post.doc} />}
      </div>

      {panel && (
        <aside className="sticky top-0 h-dvh w-80 shrink-0 overflow-y-auto border-l border-border-subtle bg-surface">
          {panel === "settings" ? (
            <PostSettings
              post={post}
              status={status}
              onChange={edit}
              onRemoved={() => navigate("/")}
              onReload={onReload}
              onNotice={setNotice}
            />
          ) : (
            <HistoryPanel id={id} canRestore={draft.settled} onRestored={onReload} />
          )}
        </aside>
      )}
    </div>
  );
}
