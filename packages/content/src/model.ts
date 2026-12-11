import type { Post } from "./schema";

/** Legacy files recorded only the last update, which may have been the first publish. */
export function postEditHistory(
  post: Readonly<Pick<Post, "publishedAt" | "updatedAt" | "editHistory">>,
): readonly string[] {
  if (post.editHistory !== undefined) return post.editHistory;
  return Date.parse(post.updatedAt) > Date.parse(post.publishedAt) ? [post.updatedAt] : [];
}

/** `YYYY-MM-DD` of an instant in a time zone. */
export function dayKey(date: Date | string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).format(new Date(date));
}

/** `YYYY-MM` of an instant in a time zone. */
export function monthKey(date: Date | string, timeZone: string): string {
  return dayKey(date, timeZone).slice(0, 7);
}

export interface Group<K, T> {
  key: K;
  items: T[];
}

/** Groups items (already sorted) by a key, keeping the order of first appearance. */
export function groupBy<K, T>(items: readonly T[], key: (item: T) => K): Group<K, T>[] {
  const groups: Group<K, T>[] = [];
  for (const item of items) {
    const k = key(item);
    const last = groups.at(-1);
    if (last && last.key === k) last.items.push(item);
    else groups.push({ key: k, items: [item] });
  }
  return groups;
}

/** A summary from plain text: whitespace collapsed, cut at about `max` characters. */
export function excerpt(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max).trimEnd()}…`;
}
