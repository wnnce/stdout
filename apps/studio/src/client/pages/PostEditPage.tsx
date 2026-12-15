import { categoryPath, isPrivateCategory } from "@blog/content/categories";
import type { Doc } from "@blog/document";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Download,
  EyeOff,
  Eye,
  Folder,
  History,
  Lock,
  PenLine,
  Pin,
  SlidersHorizontal,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { categoriesQuery, keys, postQuery } from "@/api/queries";
import type { PostDetail, PostDraft, PostFields, PostStatus } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { PostStatusBadge } from "@/components/PostStatusBadge";
import { DocumentSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/Menu";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { SidePanel } from "@/components/ui/SidePanel";
import { notify } from "@/components/ui/Toast";
import { DocEditor, type EditorHandle } from "@/editor/Editor";
import { cn } from "@/lib/cn";
import { downloadText } from "@/lib/download";
import { organizer } from "@/lib/organizer";
import { forgetReferences } from "@/lib/references";
import { uploadImage } from "@/lib/upload";
import { withJsonField } from "@/lib/autosave";
import { useAutosave } from "@/lib/useAutosave";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { HistoryPanel } from "./post/HistoryPanel";
import { PostOutline } from "./post/Outline";
import { PostSettings } from "./post/PostSettings";
import { Preview } from "./post/Preview";

const route = getRouteApi("/posts/$id");

type Panel = "settings" | "history";

/** Wide enough (Tailwind's xl) for the editor and the inspector side by side. */
const WIDE_QUERY = "(min-width: 80rem)";

const OUTLINE_STORAGE_KEY = "studio:outline-docked";

/** Whether the outline column is shown on wide screens; it is, until folded away. */
function readOutlineDocked(): boolean {
  try {
    return window.localStorage.getItem(OUTLINE_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeOutlineDocked(docked: boolean): void {
  try {
    window.localStorage.setItem(OUTLINE_STORAGE_KEY, docked ? "1" : "0");
  } catch {
    // Storage may be unavailable in private mode.
  }
}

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
      <div className="mx-auto max-w-reading px-6 py-12">
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </div>
    );
  }
  // The editor starts from this visit's own read, never from an older copy (see postQuery).
  if (!query.isFetchedAfterMount || !query.data) {
    return (
      <div className="mx-auto max-w-reading px-8 pt-24 sm:px-12">
        <DocumentSkeleton />
      </div>
    );
  }
  return <Editor detail={query.data} onReload={onReload} />;
}

function withoutDoc({ doc: _doc, ...fields }: PostDraft): PostFields {
  return fields;
}

function Editor({ detail, onReload }: { detail: PostDetail; onReload: () => void }) {
  const id = detail.post.id;
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<PostStatus>(detail.status);
  // Not part of the draft (Design 07): changing it moves the post at once.
  const [category, setCategory] = useState(detail.category);
  const categories = useQuery(categoriesQuery).data?.categories ?? [];
  const path = categoryPath(categories, category);
  const isPrivate = isPrivateCategory(categories, category);
  const [panel, setPanel] = useState<Panel | null>(() =>
    window.matchMedia(WIDE_QUERY).matches ? "settings" : null,
  );
  // The document shown while previewing, read from the editor when the preview opens.
  const [preview, setPreview] = useState<Doc | null>(null);
  const previewing = preview !== null;
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [editor, setEditor] = useState<EditorHandle | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  // Wide screens remember whether the column is shown; narrow ones open the drawer when asked.
  const [outlineDocked, setOutlineDocked] = useState(readOutlineDocked);
  const [outlineDrawer, setOutlineDrawer] = useState(false);
  const outlineOpen = wide ? outlineDocked : outlineDrawer;
  // The fields render (inputs, settings); the document lives in the editor and is read to save.
  const [post, setPost] = useState<PostFields>(() => withoutDoc(detail.post));
  const draft = useAutosave({
    updatedAt: detail.draftUpdatedAt,
    content: () =>
      withJsonField(
        JSON.stringify(post),
        "doc",
        editor ? editor.json() : JSON.stringify(detail.post.doc),
      ),
    send: async (content, expected) => {
      const { updatedAt } = await unwrap(
        api.PUT("/api/posts/{id}/draft", {
          params: { path: { id } },
          // The body is built from `content`, the document's JSON text reused block by block;
          // this value only satisfies the types.
          body: { post: { ...post, doc: detail.post.doc }, expectedUpdatedAt: expected },
          bodySerializer: () =>
            withJsonField(`{"post":${content}}`, "expectedUpdatedAt", String(expected)),
        }),
      );
      void queryClient.invalidateQueries({ queryKey: keys.postLists });
      // Marked stale, not refetched: the open settings panel would refetch on every autosave,
      // and this post's own tags are already in its input.
      void queryClient.invalidateQueries({ queryKey: keys.tags, refetchType: "none" });
      return updatedAt;
    },
  });
  // Uploads of locked posts get unguessable names; the editor reads the flag at upload time.
  const locked = post.encryption !== null;
  const secret = useRef(locked);
  useEffect(() => {
    secret.current = locked;
  }, [locked]);

  const publish = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/api/posts/{id}/publish", { params: { path: { id } }, body: { message } })),
    onSuccess: () => {
      setStatus("published");
      setMessage("");
      notify.success("已发布，网站会在构建完成后更新");
      forgetReferences();
      void queryClient.invalidateQueries({ queryKey: keys.posts });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
    onError: (error) => notify.error(errorMessage(error)),
  });

  // Saved first, so the file is what the editor shows: the server exports the saved draft.
  const exportFile = useMutation({
    // Offline, fail at once instead of waiting with a spinner for the connection to return.
    networkMode: "always",
    mutationFn: async (html: boolean) => {
      if (!(await draft.flush())) throw new Error("草稿还没保存");
      return unwrap(
        api.GET("/api/posts/{id}/markdown", {
          params: { path: { id }, query: html ? {} : { html: "false" } },
        }),
      );
    },
    onSuccess: ({ filename, markdown }) => {
      downloadText(filename, markdown, "text/markdown;charset=utf-8");
      notify.success(`已导出 ${filename}`);
    },
    onError: (error) => notify.error(`导出失败：${errorMessage(error)}`),
  });

  function edit(patch: Partial<PostFields>) {
    setPost((current) => ({ ...current, ...patch }));
    draft.edit();
    if (status === "published") setStatus("changed");
  }

  /** The editor changed the document: recorded, read only when saving or previewing. */
  function editDoc() {
    draft.edit();
    if (status === "published") setStatus("changed");
  }

  /** Publishes once everything is saved: the server publishes the saved draft. */
  async function publishSaved() {
    if (await draft.flush()) publish.mutate();
  }

  function move(next: string | null) {
    const before = category;
    setCategory(next);
    void organizer.enqueue([{ type: "movePosts", ids: [id], category: next }]).then((applied) => {
      if (!applied) setCategory(before);
    });
  }

  const toggle = (next: Panel) => setPanel((current) => (current === next ? null : next));

  function setOutlineOpen(open: boolean) {
    if (!wide) {
      setOutlineDrawer(open);
      return;
    }
    setOutlineDocked(open);
    writeOutlineDocked(open);
  }
  // Images still uploading are not in the draft yet.
  const canPublish = !uploading && !draft.problem?.conflict && status !== "published";

  return (
    <div className={cn("transition-[padding] duration-200", panel && "xl:pr-84")}>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-border-subtle bg-canvas/95 px-4 backdrop-blur-sm">
        <Link
          to="/"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-small text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4"
        >
          <ArrowLeft />
          <span className="hidden sm:inline">文章</span>
        </Link>
        <span aria-hidden className="h-4 w-px shrink-0 bg-border-subtle" />
        <PostStatusBadge status={status} />
        {/* Saving is silent; only a failed save shows here (and as a notice). */}
        <span aria-live="polite" className="min-w-0 truncate text-caption text-danger-text">
          {draft.problem?.message}
        </span>

        <div className="ml-auto flex items-center gap-1">
          <HeaderButton
            icon={previewing ? <PenLine /> : <Eye />}
            label={previewing ? "编辑" : "预览"}
            pressed={previewing}
            onClick={() => setPreview(previewing || !editor ? null : editor.read())}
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
          <Menu modal={false}>
            <MenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                icon={<Download />}
                title="导出"
                loading={exportFile.isPending}
                className="data-[state=open]:bg-surface-hover data-[state=open]:text-fg"
              >
                <span className="hidden sm:inline">导出</span>
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={() => exportFile.mutate(true)}>导出 Markdown</MenuItem>
              <MenuItem onSelect={() => exportFile.mutate(false)}>导出纯 Markdown</MenuItem>
            </MenuContent>
          </Menu>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="primary"
                size="sm"
                className="ml-1.5"
                loading={publish.isPending}
                disabled={!canPublish}
              >
                {isPrivate ? "保存" : "发布"}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-3 p-4">
              <div className="space-y-0.5">
                <p className="text-small font-semibold text-fg">
                  {isPrivate ? "保存到仓库（不公开）" : "发布这篇文章"}
                </p>
                <p className="text-caption text-fg-muted">
                  {isPrivate
                    ? "这篇文章在私密分类里：会提交到内容仓库，但不会出现在网站上。"
                    : "本次发布将提交到内容仓库并触发站点更新。"}
                </p>
              </div>
              <Input
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="发布说明（可选，记录在版本历史里）"
                aria-label="发布说明"
              />
              <div className="flex justify-end gap-2">
                <PopoverClose asChild>
                  <Button variant="ghost" size="sm">
                    取消
                  </Button>
                </PopoverClose>
                <PopoverClose asChild>
                  <Button variant="primary" size="sm" onClick={() => void publishSaved()}>
                    {isPrivate ? "保存" : "确认发布"}
                  </Button>
                </PopoverClose>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      <div className="flex">
        <PostOutline
          editor={editor}
          docked={wide}
          open={outlineOpen}
          available={!previewing}
          onOpenChange={setOutlineOpen}
        />
        <div className="min-w-0 flex-1">
          {/* Hidden, not unmounted, while previewing: the editor keeps its state and history. */}
          <div className={cn("mx-auto max-w-reading px-8 py-12 sm:px-12", previewing && "hidden")}>
            {isPrivate && (
              <p className="mb-6 flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-small text-fg-muted">
                <EyeOff className="size-4 shrink-0" />
                {`这篇文章在私密分类“${path.map((c) => c.name).join(" / ")}”里，不会公开`}
              </p>
            )}
            <textarea
              value={post.title}
              onChange={(event) => edit({ title: event.target.value.replace(/\n/g, "") })}
              placeholder="无标题"
              rows={1}
              aria-label="标题"
              className="mb-3 field-sizing-content w-full resize-none bg-transparent text-display font-bold tracking-tight text-fg outline-none placeholder:text-fg-faint/60"
            />

            <button
              type="button"
              onClick={() => setPanel("settings")}
              className="mb-8 flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-subtle pb-4 text-left text-caption text-fg-faint transition-colors outline-none hover:text-fg-muted focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              {path.length > 0 && (
                <span className="inline-flex items-center gap-1 text-fg-muted">
                  <Folder className="size-3" />
                  {path.map((c) => c.name).join(" / ")}
                </span>
              )}
              <span className="font-mono">/posts/{post.slug || "未设置链接名"}</span>
              {post.tags.length > 0 ? (
                post.tags.map((tag) => <span key={tag}>#{tag}</span>)
              ) : (
                <span>添加标签…</span>
              )}
              {post.pinned && (
                <span className="inline-flex items-center gap-1 text-fg-muted">
                  <Pin className="size-3" />
                  置顶
                </span>
              )}
              {post.encryption && (
                <span className="inline-flex items-center gap-1 text-warning-text">
                  <Lock className="size-3" />
                  {post.encryption.group}
                </span>
              )}
            </button>

            <DocEditor
              initialContent={detail.post.doc}
              onChange={editDoc}
              upload={(file) => uploadImage(file, secret.current)}
              onError={(msg) => notify.error(msg)}
              onUploadingChange={setUploading}
              onReady={setEditor}
            />
          </div>

          <AnimatePresence>
            {preview !== null && (
              <motion.div
                key="preview"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={{ duration: 0.16 }}
              >
                <Preview title={post.title} doc={preview} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <SidePanel
        open={panel !== null}
        title={panel === "settings" ? "文章设置" : "版本历史"}
        onClose={() => setPanel(null)}
      >
        {panel === "settings" ? (
          <PostSettings
            post={post}
            status={status}
            aliases={detail.aliases}
            category={category}
            onCategoryChange={move}
            onChange={edit}
            onReload={onReload}
          />
        ) : panel === "history" ? (
          <HistoryPanel
            id={id}
            canRestore={!uploading}
            beforeRestore={draft.flush}
            onRestored={onReload}
          />
        ) : null}
      </SidePanel>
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
      className={cn(pressed && "bg-surface-hover text-fg")}
      onClick={onClick}
    >
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
