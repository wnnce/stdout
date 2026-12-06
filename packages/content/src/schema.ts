/**
 * Schemas for every file under `content/`. The site validates with them at build time, the
 * studio before it commits, and `test/content.test.ts` on every `bun test`.
 */
import { isDoc } from "@blog/document/validate";
import type { Doc } from "@blog/document/types";
import { z } from "zod";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ID_PATTERN = /^[a-z0-9]{6,32}$/;
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 32;

const id = z.string().regex(ID_PATTERN);
const isoDate = z.iso.datetime({ offset: true });
const httpUrl = z.url({ protocol: /^https?$/ });
const doc = z.custom<Doc>((value) => isDoc(value), { message: "invalid document" });
const tag = z.string().trim().min(1).max(MAX_TAG_LENGTH);

export const THEME_MODES = ["single", "select", "light-dark-auto"] as const;

export const siteSchema = z
  .object({
    title: z.string().min(1).max(80),
    description: z.string().max(300),
    author: z.string().min(1).max(80),
    /** Public origin, used for canonical links, the sitemap and feeds. */
    url: httpUrl,
    timezone: z.string().min(1),
    intro: z.string().max(500).default(""),
    footer: z.string().max(200).default(""),
    social: z
      .object({
        github: httpUrl.optional(),
        email: z.email().optional(),
        x: httpUrl.optional(),
      })
      .default({}),
    themes: z.object({
      mode: z.enum(THEME_MODES),
      /** Shiki theme names; the first is the default unless `default` says otherwise. */
      include: z.array(z.string().min(1)).min(1).max(12),
      default: z.string().min(1),
    }),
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
  })
  .superRefine((site, ctx) => {
    const { mode, include, default: def } = site.themes;
    if (!include.includes(def)) {
      ctx.addIssue({ code: "custom", path: ["themes", "default"], message: "not in include" });
    }
    if (mode === "light-dark-auto" && include.length !== 2) {
      ctx.addIssue({
        code: "custom",
        path: ["themes", "include"],
        message: "light-dark-auto needs exactly a light and a dark theme",
      });
    }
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
  tags: z.array(tag).max(MAX_TAGS).default([]),
  doc,
});
export type Note = z.infer<typeof noteSchema>;
