/**
 * Reads and validates everything under `content/` from disk. Used by the site build and the
 * content tests; the studio reads the same files through the GitHub API instead.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { z } from "zod";
import { isPrivateCategory } from "./categories";
import { CONTENT_FORMAT, formatProblem, formatSchema } from "./format";
import { tagSlug } from "./tags";
import {
  ABOUT_FILE,
  CATEGORIES_FILE,
  FORMAT_FILE,
  LINKS_FILE,
  NOTES_DIR,
  NOTICES_FILE,
  POSTS_DIR,
  SERIES_FILE,
  SITE_FILE,
  noteFile,
  postFile,
} from "./paths";
import {
  type Category,
  categoriesSchema,
  type FriendLink,
  linksSchema,
  type Note,
  type Notice,
  noteSchema,
  noticesSchema,
  type Page,
  type Post,
  pageSchema,
  postSchema,
  type Series,
  seriesListSchema,
  type Site,
  siteSchema,
} from "./schema";

export interface Content {
  site: Site;
  links: FriendLink[];
  notices: Notice[];
  about: Page | null;
  /** All of them, private ones included: the site leaves those out itself. */
  categories: Category[];
  series: Series[];
  /** Newest first, pinned posts not lifted (pages decide). */
  posts: Post[];
  /** Newest first. */
  notes: Note[];
}

export class ContentError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid content:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ContentError";
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function jsonFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => join(entry.parentPath, entry.name))
      .sort();
  } catch {
    return [];
  }
}

/**
 * Loads `content/` under `root` (the content repository's root); every file is optional. Throws
 * `ContentError` listing every problem, or at once when the content's format is newer than
 * `supportedFormat`.
 */
export async function loadContent(
  root: string,
  supportedFormat: number = CONTENT_FORMAT,
): Promise<Content> {
  const problems: string[] = [];

  async function parse<S extends z.ZodType>(path: string, schema: S): Promise<z.output<S> | null> {
    const name = relative(root, path);
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(path, "utf8"));
    } catch (error) {
      problems.push(`${name}: ${error instanceof Error ? error.message : "unreadable"}`);
      return null;
    }
    const result = schema.safeParse(raw);
    if (!result.success) {
      for (const issue of result.error.issues) {
        problems.push(`${name}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
      }
      return null;
    }
    return result.data;
  }

  async function optional<S extends z.ZodType>(
    file: string,
    schema: S,
    fallback: z.output<S> | null,
  ): Promise<z.output<S> | null> {
    const path = join(root, file);
    return (await exists(path)) ? parse(path, schema) : fallback;
  }

  // Checked first: newer content may not even parse with these schemas.
  const format = await optional(FORMAT_FILE, formatSchema, { format: 0 });
  const tooNew = format && formatProblem(format.format, supportedFormat);
  if (tooNew) throw new ContentError([`${FORMAT_FILE}: ${tooNew}`]);
  if (!format) throw new ContentError(problems);

  const site = await optional(SITE_FILE, siteSchema, siteSchema.parse({}));
  const links = await optional(LINKS_FILE, linksSchema, []);
  const notices = await optional(NOTICES_FILE, noticesSchema, []);
  const about = await optional(ABOUT_FILE, pageSchema, null);
  const series = await optional(SERIES_FILE, seriesListSchema, []);
  const categories = await optional(CATEGORIES_FILE, categoriesSchema, []);

  const posts: Post[] = [];
  for (const file of await jsonFiles(join(root, POSTS_DIR))) {
    const post = await parse(file, postSchema);
    if (!post) continue;
    if (relative(root, file) !== postFile(post.id)) {
      problems.push(`${relative(root, file)}: file name must be ${postFile(post.id)}`);
    }
    posts.push(post);
  }

  const notes: Note[] = [];
  for (const file of await jsonFiles(join(root, NOTES_DIR))) {
    const note = await parse(file, noteSchema);
    if (!note) continue;
    if (site && relative(root, file) !== noteFile(note.id, note.createdAt, site.timezone)) {
      problems.push(
        `${relative(root, file)}: file name must be ${noteFile(note.id, note.createdAt, site.timezone)}`,
      );
    }
    notes.push(note);
  }

  // Cross-file rules.
  // A post answers at its slug and redirects from its aliases: each name leads to one post.
  const names = new Map<string, string>();
  const seriesIds = new Set(series?.map((s) => s.id));
  const categoryIds = new Set(categories?.map((c) => c.id));
  for (const post of posts) {
    for (const name of [post.slug, ...post.aliases]) {
      const other = names.get(name);
      if (other) problems.push(`${postFile(post.id)}: slug "${name}" is also used by ${other}`);
      names.set(name, postFile(post.id));
    }
    if (post.category && categories && !categoryIds.has(post.category)) {
      problems.push(`${postFile(post.id)}: category "${post.category}" is not in ${CATEGORIES_FILE}`);
    }
    if (post.series && series && !seriesIds.has(post.series)) {
      problems.push(`${postFile(post.id)}: series "${post.series}" is not in ${SERIES_FILE}`);
    }
    for (const tag of post.tags) {
      if (!tagSlug(tag)) problems.push(`${postFile(post.id)}: tag "${tag}" has no usable characters`);
    }
    if (post.encryption && site) {
      const known = site.encryptionGroups.some((group) => group.id === post.encryption?.group);
      if (!known) {
        problems.push(
          `${postFile(post.id)}: encryption group "${post.encryption.group}" is not in site.json`,
        );
      }
    }
  }
  const ids = new Set<string>();
  for (const item of [...posts, ...notes]) {
    if (ids.has(item.id)) problems.push(`id "${item.id}" is used more than once`);
    ids.add(item.id);
  }

  if (problems.length > 0 || !site || !links || !notices || !series || !categories) {
    throw new ContentError(problems);
  }

  // Offsets may differ between files, so compare instants, not strings.
  posts.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  notes.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { site, links, notices, about, categories, series, posts, notes };
}

/**
 * What the site may show (Design 07): without the posts in private categories, and without the
 * private categories themselves (a category under a private one is private too). Everything
 * the site builds starts from this.
 */
export function publicContent(content: Content): Content {
  const hidden = (id: string | null) => isPrivateCategory(content.categories, id);
  return {
    ...content,
    posts: content.posts.filter((post) => !hidden(post.category)),
    categories: content.categories.filter((category) => !hidden(category.id)),
  };
}
