/**
 * Schemas for every file under `content/`. The site validates with them at build time, the
 * studio before it commits, and `test/content.test.ts` on every `bun test`.
 */
import type { Doc } from "@blog/document/types";
import { isDoc } from "@blog/document/validate";
import { z } from "zod";
import { treeProblems } from "./categories";
import { SOCIAL_ICONS } from "./social";
import { MAX_TAG_LENGTH, MAX_TAGS } from "./tags";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ID_PATTERN = /^[a-z0-9]{6,32}$/;

const id = z.string().regex(ID_PATTERN);
const slug = z.string().regex(SLUG_PATTERN).max(80);
const isoDate = z.iso.datetime({ offset: true });
const httpUrl = z.url({ protocol: /^https?$/ });
const socialUrl = z.union([
  httpUrl,
  z.string().regex(/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i, "invalid mailto URL"),
]);
const doc = z.custom<Doc>((value) => isDoc(value), { message: "invalid document" });
const tag = z.string().trim().min(1).max(MAX_TAG_LENGTH);

export const socialLinkSchema = z.object({
  label: z.string().trim().min(1).max(40),
  url: socialUrl,
  icon: z.enum(SOCIAL_ICONS).default("link"),
});
export type SocialLink = z.infer<typeof socialLinkSchema>;

export const icpSchema = z.object({
  text: z.string().trim().min(1).max(80),
  url: httpUrl.optional(),
});
export type Icp = z.infer<typeof icpSchema>;

/**
 * `site.json`. Every field has a default, so an instance without the file (a new, empty content
 * repository) builds. The site's address is not content: deployment provides it as `SITE_URL`.
 */
export const siteSchema = z.object({
  title: z.string().min(1).max(80).default("stdout"),
  description: z.string().max(300).default(""),
  author: z.string().max(80).default(""),
  /** Notes are filed by month in this zone; set it before the first note. */
  timezone: z.string().min(1).default("UTC"),
  intro: z.string().max(500).default(""),
  footer: z.string().max(200).default(""),
  icp: icpSchema.nullable().default(null),
  social: z.array(socialLinkSchema).max(20).default([]),
  giscus: z
    .object({
      repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
      repoId: z.string().min(1),
      category: z.string().min(1),
      categoryId: z.string().min(1),
    })
    .nullable()
    .default(null),
  /** Encrypted posts name a group; passwords live in the build's secrets, never here. */
  encryptionGroups: z
    .array(z.object({ id: z.string().regex(SLUG_PATTERN), hint: z.string().max(100).default("") }))
    .default([]),
});
export type Site = z.infer<typeof siteSchema>;

export const linkSchema = z.object({
  name: z.string().min(1).max(60),
  url: httpUrl,
  description: z.string().max(200).default(""),
  avatar: httpUrl.optional(),
});
export const linksSchema = z.array(linkSchema);
export type FriendLink = z.infer<typeof linkSchema>;

export const noticeSchema = z.object({
  id,
  text: z.string().min(1).max(200),
  href: z.string().optional(),
  startsAt: isoDate.optional(),
  endsAt: isoDate.optional(),
});
export const noticesSchema = z.array(noticeSchema);
export type Notice = z.infer<typeof noticeSchema>;

export const pageSchema = z.object({ updatedAt: isoDate, doc });
export type Page = z.infer<typeof pageSchema>;

/**
 * `series.json`: posts that belong together, in publishing order. A post names its series by
 * id, so a series can be renamed (title or slug) without touching its posts.
 */
export const seriesSchema = z.object({
  id,
  slug,
  title: z.string().trim().min(1).max(100),
  description: z.string().max(300).default(""),
});
export const seriesListSchema = z.array(seriesSchema).superRefine((list, ctx) => {
  for (const key of ["id", "slug"] as const) {
    const seen = new Set<string>();
    list.forEach((series, index) => {
      if (seen.has(series[key])) {
        ctx.addIssue({
          code: "custom",
          path: [index, key],
          message: `${key} "${series[key]}" is used by more than one series`,
        });
      }
      seen.add(series[key]);
    });
  }
});
export type Series = z.infer<typeof seriesSchema>;

/**
 * `categories.json` (Design 07): a tree through `parent`, siblings in list order. Posts name
 * their category by id; a private category (or one below it) keeps its posts off the site.
 */
export const categorySchema = z.object({
  id,
  slug,
  name: z.string().trim().min(1).max(40),
  parent: id.nullable().default(null),
  private: z.boolean().default(false),
});
export const categoriesSchema = z.array(categorySchema).superRefine((list, ctx) => {
  for (const key of ["id", "slug"] as const) {
    const seen = new Set<string>();
    list.forEach((category, index) => {
      if (seen.has(category[key])) {
        ctx.addIssue({
          code: "custom",
          path: [index, key],
          message: `${key} "${category[key]}" is used by more than one category`,
        });
      }
      seen.add(category[key]);
    });
  }
  for (const message of treeProblems(list)) ctx.addIssue({ code: "custom", message });
});
export type Category = z.infer<typeof categorySchema>;

export const postSchema = z.object({
  id,
  slug,
  /** Slugs the post was published under before; the site redirects them to the current one. */
  aliases: z.array(slug).default([]),
  title: z.string().trim().min(1).max(200),
  summary: z.string().max(300).default(""),
  tags: z.array(tag).max(MAX_TAGS).default([]),
  publishedAt: isoDate,
  updatedAt: isoDate,
  editHistory: z.array(isoDate).optional(),
  pinned: z.boolean().default(false),
  cover: httpUrl.nullable().default(null),
  comments: z.boolean().default(true),
  encryption: z.object({ group: z.string().regex(SLUG_PATTERN) }).nullable().default(null),
  /** The id of its category in `categories.json`; null: uncategorized (and public). */
  category: id.nullable().default(null),
  /** The id of the series in `series.json` the post belongs to. */
  series: id.nullable().default(null),
  /** Tells readers when the post has gone long without an update. */
  staleNotice: z.boolean().default(true),
  doc,
});
export type Post = z.infer<typeof postSchema>;
export type PostInput = z.input<typeof postSchema>;

export const noteSchema = z.object({
  id,
  createdAt: isoDate,
  editHistory: z.array(isoDate).default([]),
  tags: z.array(tag).max(MAX_TAGS).default([]),
  doc,
});
export type Note = z.infer<typeof noteSchema>;
