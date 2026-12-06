import type { Post } from "@blog/content";
import { postRefs } from "@blog/document";

/**
 * For each post, the posts that reference it, newest first (the order of `posts`). Locked posts
 * are left out as sources: that a locked post mentions another one is part of its secret text.
 * A post referencing itself does not count.
 */
export function backlinks(posts: readonly Post[]): ReadonlyMap<string, Post[]> {
  // Every post page asks; the content (and so this array) is the same for a whole build.
  const known = computed.get(posts);
  if (known) return known;
  const index = new Map<string, Post[]>();
  for (const source of posts) {
    if (source.encryption !== null) continue;
    for (const target of postRefs(source.doc)) {
      if (target === source.id) continue;
      index.set(target, [...(index.get(target) ?? []), source]);
    }
  }
  computed.set(posts, index);
  return index;
}

const computed = new WeakMap<readonly Post[], ReadonlyMap<string, Post[]>>();
