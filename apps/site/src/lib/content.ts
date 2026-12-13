/**
 * Build-time access to `content/`, loaded once. In development the cache is dropped whenever the
 * content watcher in `astro.config.ts` sees a change, so edits show up without a restart.
 */
import { type Content, loadContent } from "@blog/content/load";
import { type Post, type Series, tagSlug } from "@blog/content";
import { siteEnv } from "./env";

let cached: Promise<Content> | undefined;
let cachedVersion = 0;

/**
 * Bumped by the dev server's content watcher on every change under `content/`; always 0 in a
 * build. Caches of anything derived from content include it in their keys.
 */
export function contentVersion(): number {
  return (globalThis as { __blogContentVersion?: number }).__blogContentVersion ?? 0;
}

export function getContent(): Promise<Content> {
  const version = contentVersion();
  if (!cached || version !== cachedVersion) {
    cachedVersion = version;
    cached = loadContent(siteEnv().contentRoot);
    // A failed load (invalid content) is retried on the next request instead of being cached.
    cached.catch(() => {
      cached = undefined;
    });
  }
  return cached;
}

export interface TagEntry {
  slug: string;
  name: string;
  posts: Post[];
}

/** Tags by slug with their posts, most used first. */
export function tagIndex(posts: readonly Post[]): TagEntry[] {
  const tags = new Map<string, TagEntry>();
  for (const post of posts) {
    for (const name of post.tags) {
      const slug = tagSlug(name);
      const entry = tags.get(slug) ?? { slug, name, posts: [] };
      entry.posts.push(post);
      tags.set(slug, entry);
    }
  }
  return [...tags.values()].sort(
    (a, b) => b.posts.length - a.posts.length || a.name.localeCompare(b.name),
  );
}

/** Pinned posts, then the rest; each group keeps the given order (newest first from the loader). */
export function homeOrder(posts: readonly Post[]): { pinned: Post[]; rest: Post[] } {
  return { pinned: posts.filter((p) => p.pinned), rest: posts.filter((p) => !p.pinned) };
}

export interface SeriesEntry {
  series: Series;
  /** In publishing order: the first part first. */
  posts: Post[];
}

/** Each series that has posts, in the order of `series.json`. */
export function seriesIndex(series: readonly Series[], posts: readonly Post[]): SeriesEntry[] {
  return series
    .map((entry) => ({
      series: entry,
      posts: posts
        .filter((post) => post.series === entry.id)
        .sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt)),
    }))
    .filter((entry) => entry.posts.length > 0);
}
