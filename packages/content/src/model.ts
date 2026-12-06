import { MAX_TAG_LENGTH, MAX_TAGS } from "./schema";

/** URL slug for a tag name: lowercase, letters of any script and digits, single dashes. */
export function tagSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** Trims, drops empties and duplicates (by slug), caps length and count. */
export function normalizeTags(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = raw.trim().slice(0, MAX_TAG_LENGTH);
    const slug = tagSlug(name);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    result.push(name);
    if (result.length === MAX_TAGS) break;
  }
  return result;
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
