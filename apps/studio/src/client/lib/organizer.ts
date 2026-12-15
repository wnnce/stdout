/**
 * The studio's one organize queue (`organize.ts`), wired to the API, the query cache and the
 * dialogs. The posts page and the editor both move posts through it, so every change of what is
 * on the site gets the same confirmation.
 */
import type { InfiniteData } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api, errorMessage, unwrap } from "@/api/client";
import { keys, type PostListFilters, queryClient, UNCATEGORIZED } from "@/api/queries";
import type { CategoryOverview, OrganizeOperation, PostSummary } from "@/api/types";
import { confirm } from "@/components/ui/ConfirmDialog";
import { notify } from "@/components/ui/Toast";
import {
  categoriesAfter,
  type OrganizeImpact,
  OrganizeQueue,
  type OrganizeStatus,
  overviewAfter,
  pageAfter,
} from "./organize";

type PostPages = InfiniteData<{ items: PostSummary[]; total: number }>;

/** Where a post is, as far as the cached lists know. */
function cachedCategory(postId: string): string | null | undefined {
  for (const [, data] of queryClient.getQueriesData<PostPages>({ queryKey: keys.postLists })) {
    for (const page of data?.pages ?? []) {
      const item = page.items.find((post) => post.id === postId);
      if (item) return item.category;
    }
  }
  return undefined;
}

function show(operations: readonly OrganizeOperation[]): void {
  const overview = queryClient.getQueryData<CategoryOverview>(keys.categories);
  const categories = categoriesAfter(overview?.categories ?? [], operations);
  // Counts first: they need the lists as they were.
  if (overview) {
    queryClient.setQueryData(keys.categories, overviewAfter(overview, operations, cachedCategory));
  }
  for (const [key, data] of queryClient.getQueriesData<PostPages>({ queryKey: keys.postLists })) {
    if (!data) continue;
    const filters = key[2] as PostListFilters | undefined;
    queryClient.setQueryData<PostPages>(key, {
      ...data,
      pages: data.pages.map((page) =>
        pageAfter(page, filters?.category, categories, operations, UNCATEGORIZED),
      ),
    });
  }
}

function names(items: OrganizeImpact["hidden"]): string {
  return items.map((item) => `《${item.title || "无标题"}》`).join("");
}

function confirmImpact(impact: OrganizeImpact): Promise<boolean> {
  const lines = [
    impact.hidden.length > 0 && `会从网站上下线：${names(impact.hidden)}`,
    impact.shown.length > 0 && `会公开到网站上：${names(impact.shown)}`,
    impact.referencing.length > 0 &&
      `这些公开的内容引用了要下线的文章，引用处会显示“文章不可用”：${names(impact.referencing)}`,
  ].filter(Boolean);
  return confirm({
    title: impact.shown.length > 0 ? "确定要公开这些文章吗？" : "确定要让这些文章下线吗？",
    description: lines.join("\n\n"),
    confirmLabel: "确定",
    tone: impact.shown.length > 0 ? "danger" : "default",
  });
}

/** Wait for rapid category/post edits to settle before committing them as one batch. */
const SYNC_DEBOUNCE_MS = 1500;

export const organizer = new OrganizeQueue({
  debounceMs: SYNC_DEBOUNCE_MS,
  send: (operations, confirmVisibility) =>
    unwrap(
      api.POST("/api/categories/operations", {
        body: { operations: [...operations], confirmVisibility },
      }),
    ),
  confirm: confirmImpact,
  show,
  refresh: () => {
    // Not the posts being edited: an editor must not reload under the author.
    void queryClient.invalidateQueries({ queryKey: keys.categories });
    void queryClient.invalidateQueries({ queryKey: keys.postLists });
  },
  fail: (error) => notify.error(errorMessage(error)),
});

// Leaving while changes are still waiting or in flight asks first.
window.addEventListener("beforeunload", (event) => {
  if (organizer.status() !== "idle") event.preventDefault();
});

export function useOrganizeStatus(): OrganizeStatus {
  return useSyncExternalStore(organizer.subscribe, organizer.status);
}
