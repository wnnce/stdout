import { api, unwrap } from "@/api/client";
import type { Backlink } from "@/api/types";

const LISTED = 5;

/**
 * The warning added to "unpublish" and "delete" confirmations: who references the post and what
 * they will show afterwards. Empty when nothing references it.
 */
export function describeBacklinks(items: readonly Backlink[]): string {
  if (items.length === 0) return "";
  const names = items
    .slice(0, LISTED)
    .map((item) => (item.kind === "post" ? `《${item.title}》` : `随记“${item.title}”`))
    .join("、");
  const more = items.length > LISTED ? ` 等 ${items.length} 处` : "";
  return `\n\n${names}${more}引用了这篇文章，那里会显示为“文章不可用”。`;
}

/** Who references the post, for confirmations; informational, so a failure adds nothing. */
export async function backlinkWarning(id: string): Promise<string> {
  const backlinks = await unwrap(
    api.GET("/api/posts/{id}/backlinks", { params: { path: { id } } }),
  ).catch(() => null);
  return describeBacklinks(backlinks?.items ?? []);
}
