/**
 * Everything the studio reads, as TanStack Query options under one key scheme, and the shared
 * client. Lists and settings are cached: switching pages shows them at once and refreshes in the
 * background. Documents being edited (a post, the about page) are always read fresh instead,
 * because an editor that opened on a stale copy would save over newer work.
 */
import type { Doc } from "@blog/document";
import { infiniteQueryOptions, QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "./client";
import type { ContentFile } from "./files";
import type { PostStatus } from "./types";

export const PAGE_SIZE = 30;
/** How long a cached read counts as fresh before a page refreshes it in the background. */
const FRESH_MS = 30_000;
const STATUS_POLL_MS = 60_000;
/** While the site builds, its state is polled faster. */
const STATUS_BUSY_POLL_MS = 10_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: FRESH_MS,
      // A 4xx answer will not change on retry: show it at once.
      retry: (failures, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 2,
    },
  },
});

export type PostFilter = PostStatus | "all";

export const keys = {
  session: ["session"],
  status: ["status"],
  posts: ["posts"],
  postLists: ["posts", "list"],
  /** Under posts: whatever changes a post refreshes the tags in use. */
  tags: ["posts", "tags"],
  /** Under posts, for the same reason: the counts follow the posts. */
  categories: ["posts", "categories"],
  notes: ["notes"],
  noteLists: ["notes", "list"],
  apiKeys: ["api-keys"],
} as const;

export const sessionQuery = queryOptions({
  queryKey: keys.session,
  queryFn: () => unwrap(api.GET("/api/auth/session")),
  staleTime: Number.POSITIVE_INFINITY,
});

export const statusQuery = queryOptions({
  queryKey: keys.status,
  queryFn: () => unwrap(api.GET("/api/status")),
  refetchInterval: (query) => {
    const state = query.state.data?.deploy?.state;
    return state === "queued" || state === "running" ? STATUS_BUSY_POLL_MS : STATUS_POLL_MS;
  },
});

/** A post list's filters; `category` is a category id or `UNCATEGORIZED`, absent for all. */
export interface PostListFilters {
  readonly q: string;
  readonly status: PostFilter;
  readonly category?: string | undefined;
}

/** The `category` filter for posts in no category (the server's `UNCATEGORIZED`). */
export const UNCATEGORIZED = "none";

export function postListQuery(filters: PostListFilters) {
  return infiniteQueryOptions({
    queryKey: [...keys.postLists, filters],
    queryFn: ({ pageParam }) => {
      const query = {
        status: filters.status,
        offset: pageParam,
        limit: PAGE_SIZE,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.category ? { category: filters.category } : {}),
      };
      return unwrap(api.GET("/api/posts", { params: { query } }));
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
}

/** The category tree with how many posts each category holds. */
export const categoriesQuery = queryOptions({
  queryKey: keys.categories,
  queryFn: () => unwrap(api.GET("/api/categories")),
});

/** Tags on posts and drafts, most used first: what the tag input suggests. */
export const tagsQuery = queryOptions({
  queryKey: keys.tags,
  queryFn: () => unwrap(api.GET("/api/tags")),
});

/** The post an editor opens: read fresh on every mount, never kept (see the module comment). */
export function postQuery(id: string) {
  return queryOptions({
    queryKey: [...keys.posts, "detail", id],
    queryFn: () => unwrap(api.GET("/api/posts/{id}", { params: { path: { id } } })),
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
}

export function revisionsQuery(id: string) {
  return queryOptions({
    queryKey: [...keys.posts, "revisions", id],
    queryFn: () => unwrap(api.GET("/api/posts/{id}/revisions", { params: { path: { id } } })),
  });
}

export const noteListQuery = infiniteQueryOptions({
  queryKey: keys.noteLists,
  queryFn: ({ pageParam }) => {
    const query = { limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) };
    return unwrap(api.GET("/api/notes", { params: { query } }));
  },
  initialPageParam: null as string | null,
  getNextPageParam: (last) => last.next ?? undefined,
});

export function noteQuery(id: string) {
  return queryOptions({
    queryKey: [...keys.notes, "detail", id],
    queryFn: () => unwrap(api.GET("/api/notes/{id}", { params: { path: { id } } })),
    staleTime: 0,
  });
}

/** The about page as its editor opens it: fresh on every mount, like a post. */
export const aboutQuery = queryOptions({
  queryKey: ["about"],
  queryFn: () => unwrap(api.GET("/api/about")),
  gcTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: false,
});

export function fileQuery<T>(file: ContentFile<T>) {
  return queryOptions({ queryKey: ["files", file.name], queryFn: () => file.load() });
}

/** The document as the site renders it; the same document always renders the same. */
export function previewQuery(doc: Doc) {
  return queryOptions({
    queryKey: ["preview", doc],
    queryFn: () => unwrap(api.POST("/api/preview", { body: { doc } })),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 60_000,
  });
}

export const apiKeysQuery = queryOptions({
  queryKey: keys.apiKeys,
  queryFn: () => unwrap(api.GET("/api/api-keys")),
});
