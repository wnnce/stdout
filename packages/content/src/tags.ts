/**
 * Tag rules shared by the schemas, the site and the studio (its browser code too): no
 * dependencies, so importing them does not pull in zod or the content schemas.
 */

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 32;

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
