/**
 * Schemas for every file under `content/`. The site validates with them at build time, the
 * studio before it commits, and `test/content.test.ts` on every `bun test`.
 */
import type { Doc } from "@blog/document/types";
import { isDoc } from "@blog/document/validate";
import { z } from "zod";
import { SOCIAL_ICONS } from "./social";
import { MAX_TAG_LENGTH, MAX_TAGS } from "./tags";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ID_PATTERN = /^[a-z0-9]{6,32}$/;

const id = z.string().regex(ID_PATTERN);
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

export const postSchema = z.object({
  id,
  slug: z.string().regex(SLUG_PATTERN).max(80),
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
