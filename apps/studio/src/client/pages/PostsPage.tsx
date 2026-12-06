import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { Ellipsis, Lock, Pin, Plus, Search, SquarePen, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { keys, type PostFilter, postListQuery } from "@/api/queries";
import type { PostSummary } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { PostStatusBadge } from "@/components/PostStatusBadge";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { backlinkWarning } from "@/lib/backlinks";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/date";
import { listItemMotion } from "@/lib/motion";
import { forgetReferences } from "@/lib/references";
import { useSentinel } from "@/lib/useSentinel";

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
  const [typed, setTyped] = useState(q);

  // The URL follows the search box after a pause; going back restores both.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = typed.trim();
      if (next === q) return;
      void navigateList({
        search: (current) => ({ ...(next ? { q: next } : {}), ...pick(current) }),
        replace: true,
      });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, q, navigateList]);

  const create = useMutation({
    mutationFn: () => unwrap(api.POST("/api/posts")),
    onSuccess: ({ id }) => {
      void queryClient.invalidateQueries({ queryKey: keys.postLists });
      void navigate({ to: "/posts/$id", params: { id } });
    },
  });

  return (
    <div className="mx-auto max-w-page px-4 py-8 md:px-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-heading font-semibold">文章</h1>
        <Button
          variant="primary"
          icon={<Plus />}
          loading={create.isPending}
          onClick={() => create.mutate()}
        >
          写文章
        </Button>
      </header>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-faint" />
          <Input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="搜索标题、链接名或标签"
            aria-label="搜索文章"
            className="pl-8"
          />
        </div>
        <fieldset className="flex gap-1">
          <legend className="sr-only">按状态筛选</legend>
          {FILTERS.map((filter) => (
            <Link
              key={filter.value}
              from="/"
              search={{
                ...(q ? { q } : {}),
                ...(filter.value === "all" ? {} : { status: filter.value }),
              }}
              replace
              aria-pressed={status === filter.value}
              className={cn(
                "relative flex h-control-sm items-center rounded-md px-2.5 text-small text-fg-muted transition-colors hover:text-fg",
                status !== filter.value && "hover:bg-surface-hover",
                status === filter.value && "text-fg",
              )}
            >
              {status === filter.value && (
                <motion.span
                  layoutId="post-filter"
                  className="absolute inset-0 rounded-md bg-surface-active"
                  transition={{ duration: 0.2, ease: "easeOut" }}
                />
              )}
              <span className="relative">{filter.label}</span>
            </Link>
          ))}
        </fieldset>
      </div>
      {create.isError && (
        <p className="mb-4 text-small text-danger-text">{errorMessage(create.error)}</p>
      )}
      <PostList q={q} status={status} />
    </div>
  );
}

/** The status filter of a search, without the query (which the caller sets). */
function pick(search: { status?: PostFilter }): { status?: PostFilter } {
  return search.status ? { status: search.status } : {};
}

function PostList({ q, status }: { q: string; status: PostFilter }) {
  const query = useInfiniteQuery(postListQuery({ q, status }));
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
  if (posts.length === 0) {
    return (
      <p className="py-16 text-center text-fg-faint">
        {q || status !== "all" ? "没有符合条件的文章" : "还没有文章，点右上角开始写第一篇。"}
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        <AnimatePresence initial={false}>
          {posts.map(([id, post]) => (
            <motion.li key={id} {...listItemMotion} className="flex items-center gap-1 pr-1">
              <PostRow post={post} />
            </motion.li>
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

function PostRow({ post }: { post: PostSummary }) {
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
    onError: (error) => window.alert(errorMessage(error)),
    onSettled: () => {
      forgetReferences();
      void queryClient.invalidateQueries({ queryKey: keys.posts });
      void queryClient.invalidateQueries({ queryKey: keys.status });
    },
  });

  async function confirmRemove() {
    const warning = await backlinkWarning(post.id);
    const message = `删除《${post.title || "无标题"}》？已发布的版本会从网站上移除，git 历史里仍然保留。${warning}`;
    if (window.confirm(message)) remove.mutate();
  }

  return (
    <>
      <Link
        to="/posts/$id"
        params={{ id: post.id }}
        className="flex min-w-0 flex-1 items-center gap-3 px-2 py-3 transition-colors hover:bg-surface-hover"
      >
        <span className="min-w-0 flex-1 truncate text-body">
          {post.title || <span className="text-fg-faint">无标题</span>}
        </span>
        {post.pinned && <Pin className="size-3.5 text-fg-faint" aria-label="置顶" />}
        {post.encrypted && <Lock className="size-3.5 text-fg-faint" aria-label="加密" />}
        <PostStatusBadge status={post.status} />
        <span className="hidden w-36 shrink-0 text-right text-caption text-fg-faint tabular-nums sm:block">
          {formatTime(post.editedAt)}
        </span>
      </Link>
      <Menu>
        <MenuTrigger asChild>
          <IconButton size="sm" label="更多操作" icon={<Ellipsis />} />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem asChild>
            <Link to="/posts/$id" params={{ id: post.id }}>
              <SquarePen />
              编辑
            </Link>
          </MenuItem>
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
