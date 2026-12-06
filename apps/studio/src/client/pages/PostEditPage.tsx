import type { Doc } from "@blog/document";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft, Eye, History, PenLine, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { keys, postQuery } from "@/api/queries";
import type { PostDetail, PostDraft, PostStatus } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { PostStatusBadge } from "@/components/PostStatusBadge";
import { DocumentSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { DocEditor } from "@/editor/Editor";
import { cn } from "@/lib/cn";
import { forgetReferences } from "@/lib/references";
import { uploadImage } from "@/lib/upload";
import { useDraft } from "@/lib/useDraft";
import { HistoryPanel } from "./post/HistoryPanel";
import { PostSettings } from "./post/PostSettings";
import { Preview } from "./post/Preview";

const route = getRouteApi("/posts/$id");

type Panel = "settings" | "history";

/** Wide enough (Tailwind's 2xl) for the editor and the side panel next to each other. */
const WIDE_QUERY = "(min-width: 96rem)";

export function PostEditPage() {
  const { id } = route.useParams();
  // Bumped after a restore or discard: the loader remounts and reads the post again.
  const [generation, setGeneration] = useState(0);
  return (
    <PostLoader key={`${id}:${generation}`} id={id} onReload={() => setGeneration((g) => g + 1)} />
  );
}

function PostLoader({ id, onReload }: { id: string; onReload: () => void }) {
  const query = useQuery(postQuery(id));
  if (query.isError) {
    return (
      <div className="mx-auto max-w-reading px-4 py-12">
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </div>
    );
  }
  // The editor starts from this visit's own read, never from an older copy (see postQuery).
  if (!query.isFetchedAfterMount || !query.data) {
    return (
      <div className="mx-auto max-w-reading px-4 pt-24 md:px-0">
        <DocumentSkeleton />
      </div>
    );
  }
  return <Editor detail={query.data} onReload={onReload} />;
}

function Editor({ detail, onReload }: { detail: PostDetail; onReload: () => void }) {
  const id = detail.post.id;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<PostStatus>(detail.status);
  const [panel, setPanel] = useState<Panel | null>(() =>
    window.matchMedia(WIDE_QUERY).matches ? "settings" : null,
  );
  const [previewing, setPreviewing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const draft = useDraft<PostDraft>(detail.post, detail.draftUpdatedAt, async (post, expected) => {
    const { updatedAt } = await unwrap(
      api.PUT("/api/posts/{id}/draft", {
        params: { path: { id } },
        body: { post, expectedUpdatedAt: expected },
      }),
    );
    void queryClient.invalidateQueries({ queryKey: keys.postLists });
    return updatedAt;
  });
  const post = draft.value;
  // Uploads of locked posts get unguessable names; the editor reads the flag at upload time.
  const secret = useRef(post.encryption !== null);
  secret.current = post.encryption !== null;

  const publish = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/api/posts/{id}/publish", { params: { path: { id } }, body: { message } })),
    onSuccess: () => {
      setStatus("published");
      setMessage("");
      setNotice("已发布，网站会在构建完成后更新");
      forgetReferences();
      void queryClient.invalidateQueries({ queryKey: keys.posts });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  function edit(patch: Partial<PostDraft>) {
    draft.update((current) => ({ ...current, ...patch }));
    setNotice(null);
    if (status === "published") setStatus("changed");
  }

  const toggle = (next: Panel) => setPanel((current) => (current === next ? null : next));
  const canPublish = draft.settled && status !== "published";

  return (
    <div className={cn("transition-[padding] duration-200", panel && "2xl:pr-80")}>
      <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b border-border-subtle bg-canvas px-4">
        <Link
          to="/"
          className="flex items-center gap-1 text-small text-fg-muted hover:text-fg [&_svg]:size-4"
        >
          <ArrowLeft />
          <span className="hidden sm:inline">文章</span>
        </Link>
        <PostStatusBadge status={status} />
        <span
          aria-live="polite"
          className={cn(
            "min-w-0 truncate text-caption",
            draft.problem ? "text-danger-text" : "text-fg-faint",
          )}
        >
          {notice ?? draft.status}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <HeaderButton
            icon={previewing ? <PenLine /> : <Eye />}
            label={previewing ? "编辑" : "预览"}
            onClick={() => setPreviewing((p) => !p)}
          />
          <HeaderButton
            icon={<History />}
            label="历史"
            pressed={panel === "history"}
            onClick={() => toggle("history")}
          />
          <HeaderButton
            icon={<SlidersHorizontal />}
            label="设置"
            pressed={panel === "settings"}
            onClick={() => toggle("settings")}
          />
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="primary"
                size="sm"
                className="ml-1"
                loading={publish.isPending}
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
                  <Button variant="primary" size="sm" onClick={() => publish.mutate()}>
                    确认发布
                  </Button>
                </PopoverClose>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      {/* Hidden, not unmounted, while previewing: the editor keeps its state and history. */}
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
      <AnimatePresence>
        {previewing && (
          <motion.div
            key="preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18 }}
          >
            <Preview title={post.title} doc={post.doc} />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {panel && (
          <motion.aside
            key="panel"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            aria-label={panel === "settings" ? "文章设置" : "版本历史"}
            className="fixed inset-y-0 right-0 z-30 flex w-80 max-w-full flex-col border-l border-border-subtle bg-surface shadow-popover 2xl:shadow-none"
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border-subtle px-4">
              <h2 className="text-body font-semibold">
                {panel === "settings" ? "文章设置" : "版本历史"}
              </h2>
              <IconButton size="sm" label="关闭" icon={<X />} onClick={() => setPanel(null)} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {panel === "settings" ? (
                <PostSettings
                  post={post}
                  status={status}
                  onChange={edit}
                  onReload={onReload}
                  onNotice={setNotice}
                />
              ) : (
                <HistoryPanel id={id} canRestore={draft.settled} onRestored={onReload} />
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

function HeaderButton({
  icon,
  label,
  pressed,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={icon}
      aria-pressed={pressed}
      title={label}
      className={cn(pressed && "bg-surface-active text-fg")}
      onClick={onClick}
    >
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
