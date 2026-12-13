/**
 * Build-time access to `content/`, loaded once. In development the cache is dropped whenever the
 * content watcher in `astro.config.ts` sees a change, so edits show up without a restart.
 * Only the public part is ever handed out: posts in private categories (Design 07) do not
 * exist for the rest of the site.
 */
import { type Content, loadContent, publicContent } from "@blog/content/load";
import {
  type Category,
  categoryPath,
  categoryWithDescendants,
  isPrivateCategory,
  type Post,
  type Series,
  tagSlug,
} from "@blog/content";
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
    cached = loadPublic();
    // A failed load (invalid content) is retried on the next request instead of being cached.
    cached.catch(() => {
      cached = undefined;
    });
  }
  return cached;
}

/** The public part of the content; refuses private posts in a public repository. */
async function loadPublic(): Promise<Content> {
  const content = await loadContent(siteEnv().contentRoot);
  if (siteEnv().publicRepository) {
    const exposed = content.posts.filter((post) =>
      isPrivateCategory(content.categories, post.category),
    );
    if (exposed.length > 0) {
      throw new Error(
        `The content repository is public, so its ${exposed.length} private post(s) can be read by anyone: make the repository private, or move them out of git`,
      );
    }
  }
  return publicContent(content);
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

export interface CategoryEntry {
  category: Category;
  /** From the top level down to this category. */
  path: Category[];
  depth: number;
  /** Posts in it and in its subcategories, newest first. */
  posts: Post[];
}

/**
 * The categories that have posts (in them or below), depth first: each category, then its
 * subcategories, siblings in the order of `categories.json`.
 */
export function categoryIndex(
  categories: readonly Category[],
  posts: readonly Post[],
): CategoryEntry[] {
  const out: CategoryEntry[] = [];
  const visit = (parent: string | null) => {
    for (const category of categories.filter((c) => c.parent === parent)) {
      const ids = categoryWithDescendants(categories, category.id);
      const inside = posts.filter((post) => post.category !== null && ids.has(post.category));
      if (inside.length === 0) continue;
      const path = categoryPath(categories, category.id);
      out.push({ category, path, depth: path.length - 1, posts: inside });
      visit(category.id);
    }
  };
  visit(null);
  return out;
}
