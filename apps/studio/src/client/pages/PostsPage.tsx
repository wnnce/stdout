import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  Ellipsis,
  Folder,
  FolderInput,
  Lock,
  Pin,
  Plus,
  Search,
  ShieldOff,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { api, errorMessage, unwrap } from "@/api/client";
import {
  categoriesQuery,
  keys,
  type PostFilter,
  postListQuery,
  UNCATEGORIZED,
} from "@/api/queries";
import type { Category, PostSummary } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { PostStatusBadge } from "@/components/PostStatusBadge";
import { useSidebarSlot } from "@/components/SidebarSlot";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { confirm } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/Menu";
import { notify } from "@/components/ui/Toast";
import { backlinkWarning } from "@/lib/backlinks";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";
import { organizer } from "@/lib/organizer";
import { forgetReferences } from "@/lib/references";
import { useSentinel } from "@/lib/useSentinel";
import { categoryChoices, type DragData } from "./posts/categories";
import { CategoryTree, PrivateMark } from "./posts/CategoryTree";

const route = getRouteApi("/");

/** Searching starts once typing pauses this long. */
const SEARCH_DELAY_MS = 250;

const FILTERS: { value: PostFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "draft", label: "草稿" },
  { value: "changed", label: "有未发布修改" },
  { value: "published", label: "已发布" },
];

export function PostsPage() {
  const search = route.useSearch();
  const navigateList = route.useNavigate();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const q = search.q ?? "";
  const status = search.status ?? "all";
  const category = search.category;
  const [typed, setTyped] = useState(q);
  const [treeOpen, setTreeOpen] = useState(false);
  // In the app sidebar when it shows; otherwise above the list, folded.
  const sidebar = useSidebarSlot();
  const categories = useQuery(categoriesQuery).data?.categories ?? [];
  const selectedName =
    category === undefined
      ? "全部文章"
      : category === UNCATEGORIZED
        ? "未分类"
        : (categories.find((c) => c.id === category)?.name ?? "全部文章");
  const choose = (next: string | undefined) => {
    setTreeOpen(false);
    void navigateList({
      search: {
        ...(q ? { q } : {}),
        ...(status !== "all" ? { status } : {}),
        ...(next ? { category: next } : {}),
      },
      replace: true,
    });
  };

  // The URL follows the search box after a pause; going back restores both.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = typed.trim();
      if (next === q) return;
      void navigateList({
        search: (current) => ({
          ...(next ? { q: next } : {}),
          ...pick(current),
          ...(category ? { category } : {}),
        }),
        replace: true,
      });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, q, category, navigateList]);

  // A new post starts in the category being looked at.
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/posts", {
          body: category && category !== UNCATEGORIZED ? { category } : {},
        }),
      ),
    onSuccess: ({ id }) => {
      void queryClient.invalidateQueries({ queryKey: keys.postLists });
      void navigate({ to: "/posts/$id", params: { id } });
    },
    onError: (error) => notify.error(errorMessage(error)),
  });

  return (
    <PageContainer>
      <PageHeader
        title="文章"
        description="管理草稿与已发布文章，保存自动进入本地草稿，发布后提交到仓库。"
        actions={
          <Button
            variant="primary"
            icon={<Plus />}
            loading={create.isPending}
            onClick={() => create.mutate()}
          >
            写文章
          </Button>
        }
      />

      {sidebar ? (
        createPortal(
          <div className="mt-1 mb-2 ml-3 border-l border-border-subtle pl-1.5">
            <CategoryTree selected={category} onSelect={choose} postsLink={sidebar.postsLink} />
          </div>,
          sidebar.slot,
        )
      ) : (
        <div className="mb-5">
          <button
            type="button"
            aria-expanded={treeOpen}
            onClick={() => setTreeOpen(!treeOpen)}
            className="flex w-full cursor-pointer items-center justify-between rounded-md border border-border-subtle px-3 py-2 text-small text-fg-muted outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <span className="flex items-center gap-2">
              <Folder className="size-4" />
              {selectedName}
            </span>
            <ChevronDown className={cn("size-4 transition-transform", treeOpen && "rotate-180")} />
          </button>
          {treeOpen && (
            <div className="mt-2">
              <CategoryTree selected={category} onSelect={choose} />
            </div>
          )}
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <StatusTabs q={q} status={status} category={category} />

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint" />
          <Input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="搜索标题、链接名或标签"
            aria-label="搜索文章"
            className={cn("pl-9", typed && "pr-8")}
          />
          {typed && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setTyped("")}
              className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-fg-faint transition-colors outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <PostList
        key={`${q}|${status}|${category ?? ""}`}
        q={q}
        status={status}
        category={category}
        categories={categories}
      />
    </PageContainer>
  );
}

/** The status filter of a search, without the query (which the caller sets). */
function pick(search: { status?: PostFilter }): { status?: PostFilter } {
  return search.status ? { status: search.status } : {};
}

function StatusTabs({
  q,
  status,
  category,
}: {
  q: string;
  status: PostFilter;
  category: string | undefined;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    animate: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = (animate: boolean) => {
      const active = container.querySelector<HTMLElement>(`[data-filter="${status}"]`);
      if (!active) return;
      const left = active.offsetLeft;
      const width = active.offsetWidth;
      setIndicator((prev) =>
        prev && prev.left === left && prev.width === width
          ? prev
          : { left, width, animate: animate && prev !== null },
      );
    };

    measure(true);
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, [status]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="按状态筛选"
      className="relative flex items-center gap-6 border-b border-border-subtle"
    >
      {FILTERS.map((filter) => {
        const active = status === filter.value;
        return (
          <Link
            key={filter.value}
            from="/"
            search={{
              ...(q ? { q } : {}),
              ...(filter.value === "all" ? {} : { status: filter.value }),
              ...(category ? { category } : {}),
            }}
            replace
            role="tab"
            aria-selected={active}
            data-filter={filter.value}
            className={cn(
              "relative inline-flex items-center py-2 text-small whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
              active ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {filter.label}
          </Link>
        );
      })}
      {indicator && (
        <motion.span
          aria-hidden
          initial={false}
          animate={{ x: indicator.left, width: indicator.width }}
          transition={
            indicator.animate ? { type: "spring", stiffness: 420, damping: 34 } : { duration: 0 }
          }
          className="pointer-events-none absolute -bottom-px left-0 h-0.5 rounded-full bg-fg"
        />
      )}
    </div>
  );
}

function PostList({
  q,
  status,
  category,
  categories,
}: {
  q: string;
  status: PostFilter;
  category: string | undefined;
  categories: readonly Category[];
}) {
  const query = useInfiniteQuery(postListQuery({ q, status, category }));
  // The list is keyed by its filters: changing them starts a new selection.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };
  const sentinel = useSentinel(loadMore, query.hasNextPage);

  if (query.isPending) return <ListSkeleton rows={8} />;
  // A failed "load more" keeps the pages already shown; only a failed first load replaces them.
  if (!query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  // Offset paging can repeat a post that moved between pages: show each once.
  const posts = [...new Map(query.data.pages.flatMap((p) => p.items).map((p) => [p.id, p]))];
  const total = query.data.pages.at(-1)?.total ?? posts.length;
  const ids = posts.map(([id]) => id);
  const chosen = ids.filter((id) => selected.has(id));

  /** Plain: just this one; Ctrl/⌘: toggles it; Shift: everything from the last one chosen. */
  const select = (id: string, mode: "toggle" | "range") => {
    if (mode === "range" && anchor !== null && ids.includes(anchor)) {
      const [from, to] = [ids.indexOf(anchor), ids.indexOf(id)].sort((a, b) => a - b);
      setSelected(new Set([...selected, ...ids.slice(from, (to ?? 0) + 1)]));
      return;
    }
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
    setAnchor(id);
  };
  const moveChosen = (target: string | null) => {
    void organizer.enqueue([{ type: "movePosts", ids: chosen, category: target }]);
    setSelected(new Set());
  };

  if (posts.length === 0) {
    return (
      <p className="border-t border-border-subtle py-16 text-center text-small text-fg-faint">
        {q || status !== "all" || category
          ? "没有符合条件的文章"
          : "还没有文章，点右上角开始写第一篇。"}
      </p>
    );
  }
  return (
    <>
      {chosen.length > 0 && (
        <div className="mb-2 flex items-center gap-3 rounded-md bg-surface px-3 py-1.5 text-small">
          <span className="text-fg">{`已选 ${chosen.length} 篇`}</span>
          <MoveMenu categories={categories} onMove={moveChosen}>
            <Button size="xs" variant="ghost" icon={<FolderInput />}>
              移动到…
            </Button>
          </MoveMenu>
          <Button
            size="xs"
            variant="ghost"
            className="ml-auto"
            onClick={() => setSelected(new Set())}
          >
            取消选择
          </Button>
          <span className="hidden text-caption text-fg-faint md:inline">
            也可以直接拖到左边的分类
          </span>
        </div>
      )}
      <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        <AnimatePresence initial={false}>
          {posts.map(([id, post]) => (
            <PostItem
              key={id}
              post={post}
              categories={categories}
              selected={selected.has(id)}
              dragIds={selected.has(id) ? chosen : [id]}
              onSelect={(mode) => select(id, mode)}
            />
          ))}
        </AnimatePresence>
      </ul>
      <div
        ref={sentinel}
        className="flex items-center justify-between py-4 text-caption text-fg-faint"
      >
        <span>{`共 ${total} 篇，已显示 ${posts.length} 篇`}</span>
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

/** A "move to" menu: the category tree, and "no category". */
function MoveMenu({
  categories,
  onMove,
  children,
}: {
  categories: readonly Category[];
  onMove: (category: string | null) => void;
  children: ReactNode;
}) {
  return (
    <Menu>
      <MenuTrigger asChild>{children}</MenuTrigger>
      <MenuContent align="start" className="max-h-80 overflow-y-auto">
        <MoveItems categories={categories} onMove={onMove} />
      </MenuContent>
    </Menu>
  );
}

function MoveItems({
  categories,
  onMove,
}: {
  categories: readonly Category[];
  onMove: (category: string | null) => void;
}) {
  return (
    <>
      {categoryChoices(categories).map((choice) => (
        <MenuItem key={choice.category.id} onSelect={() => onMove(choice.category.id)}>
          <span
            className="flex min-w-0 items-center gap-2"
            style={{ paddingLeft: `${choice.depth * 0.875}rem` }}
          >
            <Folder />
            <span className="truncate">{choice.category.name}</span>
            {choice.private && (
              <PrivateMark own={choice.category.private} inherited={choice.inherited} />
            )}
          </span>
        </MenuItem>
      ))}
      {categories.length > 0 && <MenuSeparator />}
      <MenuItem onSelect={() => onMove(null)}>
        <ShieldOff />
        移出分类
      </MenuItem>
    </>
  );
}

/** A row of the list: selectable, and draggable onto the category tree. */
function PostItem({
  post,
  categories,
  selected,
  dragIds,
  onSelect,
}: {
  post: PostSummary;
  categories: readonly Category[];
  selected: boolean;
  dragIds: readonly string[];
  onSelect: (mode: "toggle" | "range") => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const [dragging, setDragging] = useState(false);
  const ids = dragIds.join(",");

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return draggable({
      element,
      getInitialData: (): DragData => ({ kind: "posts", ids: ids.split(",") }),
      onGenerateDragPreview: ({ nativeSetDragImage }) => {
        setCustomNativeDragPreview({
          nativeSetDragImage,
          getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
          render: ({ container }) => {
            const count = ids.split(",").length;
            const label = document.createElement("div");
            label.className =
              "rounded-md bg-accent px-2.5 py-1 text-small font-medium text-on-accent shadow-popover";
            label.textContent = count === 1 ? post.title || "无标题" : `${count} 篇文章`;
            container.append(label);
          },
        });
      },
      onDragStart: () => setDragging(true),
      onDrop: () => setDragging(false),
    });
  }, [ids, post.title]);

  return (
    <motion.li
      ref={ref}
      {...listItemMotion}
      className={cn(
        "group flex items-center gap-3 px-2 py-3.5 transition-colors duration-150",
        selected ? "bg-accent/10" : "hover:bg-surface-hover/55",
        dragging && "opacity-50",
      )}
    >
      <input
        type="checkbox"
        aria-label={`选择《${post.title || "无标题"}》`}
        checked={selected}
        onChange={() => undefined}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(event.shiftKey ? "range" : "toggle");
        }}
        className={cn(
          "size-4 shrink-0 cursor-pointer accent-accent transition-opacity",
          selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
        )}
      />
      <PostRow post={post} categories={categories} onSelect={onSelect} />
    </motion.li>
  );
}

function PostRow({
  post,
  categories,
  onSelect,
}: {
  post: PostSummary;
  categories: readonly Category[];
  onSelect: (mode: "toggle" | "range") => void;
}) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/posts/{id}", { params: { path: { id: post.id } } })),
    // The row leaves at once (and animates out); a failure brings the list back.
    onMutate: () => {
      queryClient.setQueriesData<InfiniteData<{ items: PostSummary[]; total: number }>>(
        { queryKey: keys.postLists },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.filter((item) => item.id !== post.id),
              total: page.total - 1,
            })),
          },
      );
    },
    onSuccess: () => notify.success("文章已删除"),
    onError: (error) => notify.error(errorMessage(error)),
    onSettled: () => {
      forgetReferences();
      void queryClient.invalidateQueries({ queryKey: keys.posts });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
  });

  async function confirmRemove() {
    const warning = await backlinkWarning(post.id);
    const ok = await confirm({
      title: `删除《${post.title || "无标题"}》？`,
      description: `已发布的版本会从网站上移除，git 历史里仍然保留。${warning}`,
      confirmLabel: "删除文章",
      tone: "danger",
    });
    if (ok) remove.mutate();
  }

  // Ctrl/⌘ and Shift choose rows instead of opening the post in another tab or window.
  const chooseInstead = (event: MouseEvent) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey) return;
    event.preventDefault();
    onSelect(event.shiftKey ? "range" : "toggle");
  };

  const categoryName = categories.find((c) => c.id === post.category)?.name;
  const hasMeta = Boolean(post.slug) || post.tags.length > 0 || Boolean(categoryName);

  return (
    <>
      <Link
        to="/posts/$id"
        params={{ id: post.id }}
        onClick={chooseInstead}
        draggable={false}
        className="flex min-w-0 flex-1 items-center gap-4 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="truncate text-body font-medium text-fg">
              {post.title || <span className="font-normal text-fg-faint italic">无标题</span>}
            </span>
            {post.pinned && <Pin className="size-3.5 shrink-0 text-fg-faint" aria-label="置顶" />}
            {post.encrypted && (
              <Lock className="size-3.5 shrink-0 text-fg-faint" aria-label="加密" />
            )}
            {post.private && (
              <span className="shrink-0 rounded-sm bg-muted px-1.5 text-caption text-fg-muted">
                私密
              </span>
            )}
          </div>
          {hasMeta && (
            <div className="flex flex-wrap items-center gap-2 text-caption text-fg-faint">
              {categoryName && (
                <span className="flex items-center gap-1">
                  <Folder className="size-3" aria-hidden />
                  {categoryName}
                </span>
              )}
              {post.slug && <span className="font-mono">/posts/{post.slug}</span>}
              {post.tags.slice(0, 4).map((tag) => (
                <span key={tag}>#{tag}</span>
              ))}
              {post.tags.length > 4 && <span>+{post.tags.length - 4}</span>}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <PostStatusBadge status={post.status} />
          <span className="hidden w-32 text-right text-caption text-fg-faint tabular-nums sm:block">
            {formatTime(post.editedAt)}
          </span>
        </div>
      </Link>
      <Menu>
        <MenuTrigger asChild>
          <IconButton
            size="sm"
            label="更多操作"
            icon={<Ellipsis />}
            className="opacity-60 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem asChild>
            <Link to="/posts/$id" params={{ id: post.id }}>
              <SquarePen />
              编辑
            </Link>
          </MenuItem>
          <MenuSub>
            <MenuSubTrigger>
              <FolderInput />
              移动到
            </MenuSubTrigger>
            <MenuSubContent className="max-h-80 overflow-y-auto">
              <MoveItems
                categories={categories}
                onMove={(target) =>
                  void organizer.enqueue([{ type: "movePosts", ids: [post.id], category: target }])
                }
              />
            </MenuSubContent>
          </MenuSub>
          <MenuSeparator />
          <MenuItem danger onSelect={() => void confirmRemove()}>
            <Trash2 />
            删除文章
          </MenuItem>
        </MenuContent>
      </Menu>
    </>
  );
}
