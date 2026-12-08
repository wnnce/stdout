/**
 * The rules behind the tag input, apart from the component so they can be tested: tags are
 * the same when their slugs are, as on the site and in `normalizeTags`.
 */
import { MAX_TAG_LENGTH, MAX_TAGS, tagSlug } from "@blog/content/tags";
import type { TagCount } from "@/api/types";

export type TagChoice =
  | { readonly kind: "existing"; readonly name: string; readonly posts: number }
  | { readonly kind: "create"; readonly name: string };

/** `tags` with `raw` added, or null when it is empty, already there, or over the limit. */
export function addTag(tags: readonly string[], raw: string): string[] | null {
  if (tags.length >= MAX_TAGS) return null;
  const name = raw.trim().slice(0, MAX_TAG_LENGTH);
  const slug = tagSlug(name);
  if (!slug || tags.some((tag) => tagSlug(tag) === slug)) return null;
  return [...tags, name];
}

/**
 * What the list under the input offers for `query`: tags in use that match it and are not
 * chosen yet (most used first, as given), then creating `query` when no tag in use has its slug.
 */
export function tagChoices(
  tags: readonly string[],
  inUse: readonly TagCount[],
  query: string,
): TagChoice[] {
  if (tags.length >= MAX_TAGS) return [];
  const chosen = new Set(tags.map(tagSlug));
  const typed = query.trim().slice(0, MAX_TAG_LENGTH);
  const typedSlug = tagSlug(typed);
  const lower = typed.toLowerCase();
  const choices: TagChoice[] = [];
  let known = false;
  for (const { name, posts } of inUse) {
    const slug = tagSlug(name);
    if (slug === typedSlug) known = true;
    if (chosen.has(slug)) continue;
    if (!typed || name.toLowerCase().includes(lower) || (typedSlug && slug.includes(typedSlug))) {
      choices.push({ kind: "existing", name, posts });
    }
  }
  if (typedSlug && !known && !chosen.has(typedSlug)) choices.push({ kind: "create", name: typed });
  return choices;
}
