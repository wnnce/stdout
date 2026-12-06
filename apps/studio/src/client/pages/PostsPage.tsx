import { Lock, Pin, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { api, errorMessage, unwrap } from "@/api/client";
import type { PostStatus, PostSummary } from "@/api/types";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/date";
import { Link, navigate } from "@/lib/router";
import { useInfinite, useSingleFlight } from "@/lib/useInfinite";

const PAGE_SIZE = 30;

const STATUS = {
  draft: { label: "草稿", tone: "neutral" },
  published: { label: "已发布", tone: "success" },
  changed: { label: "有未发布修改", tone: "warning" },
} as const;

const FILTERS: { value: PostStatus | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "draft", label: "草稿" },
  { value: "changed", label: "有未发布修改" },
  { value: "published", label: "已发布" },
];

export function PostsPage() {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState<PostStatus | "all">("all");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Search after typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  async function create() {
    setCreating(true);
    try {
      const { id } = await unwrap(api.POST("/api/posts"));
      navigate(`/posts/${id}`);
    } catch (e) {
      setError(errorMessage(e));
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-page px-4 py-8 md:px-8">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-heading font-semibold">文章</h1>
        <Button variant="primary" icon={<Plus />} loading={creating} onClick={create}>
          写文章
        </Button>
      </header>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-faint" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、链接名或标签"
            aria-label="搜索文章"
            className="pl-8"
          />
        </div>
        <fieldset className="flex gap-1">
          <legend className="sr-only">按状态筛选</legend>
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={status === filter.value}
              onClick={() => setStatus(filter.value)}
              className={cn(
                "h-control-sm cursor-pointer rounded-md px-2.5 text-small text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg",
                status === filter.value && "bg-surface-active text-fg",
              )}
            >
              {filter.label}
            </button>
          ))}
        </fieldset>
      </div>
      {error && <p className="mb-4 text-small text-danger-text">{error}</p>}
      {/* A new key restarts paging whenever the filters change. */}
      <PostList key={`${status}:${debounced}`} q={debounced} status={status} />
    </div>
  );
}

function PostList({ q, status }: { q: string; status: PostStatus | "all" }) {
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = total !== null && posts.length >= total;
  const once = useSingleFlight();

  function loadMore() {
    if (done) return;
    void once(async () => {
      setLoading(true);
      try {
        const query = { status, offset: posts.length, limit: PAGE_SIZE, ...(q ? { q } : {}) };
        const page = await unwrap(api.GET("/api/posts", { params: { query } }));
        setPosts((current) => [
          ...current,
          ...page.items.filter((p) => !current.some((c) => c.id === p.id)),
        ]);
        setTotal(page.total);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    });
  }

  const sentinel = useInfinite(loadMore, !done && !error);

  if (total === 0) {
    return (
      <p className="py-16 text-center text-fg-faint">
        {q || status !== "all" ? "没有符合条件的文章" : "还没有文章，点右上角开始写第一篇。"}
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        {posts.map((post) => (
          <li key={post.id}>
            <Link
              to={`/posts/${post.id}`}
              className="flex items-center gap-3 px-2 py-3 transition-colors hover:bg-surface-hover"
            >
              <span className="min-w-0 flex-1 truncate text-body">
                {post.title || <span className="text-fg-faint">无标题</span>}
              </span>
              {post.pinned && <Pin className="size-3.5 text-fg-faint" aria-label="置顶" />}
              {post.encrypted && <Lock className="size-3.5 text-fg-faint" aria-label="加密" />}
              <Badge tone={STATUS[post.status].tone}>{STATUS[post.status].label}</Badge>
              <span className="hidden w-36 shrink-0 text-right text-caption text-fg-faint tabular-nums sm:block">
                {formatTime(post.editedAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div
        ref={sentinel}
        className="flex items-center justify-between py-4 text-caption text-fg-faint"
      >
        <span>{total !== null && `共 ${total} 篇，已显示 ${posts.length} 篇`}</span>
        {error ? (
          <span className="text-danger-text">{error}</span>
        ) : !done ? (
          <Button size="sm" variant="ghost" loading={loading} onClick={loadMore}>
            加载更多
          </Button>
        ) : null}
      </div>
    </>
  );
}
