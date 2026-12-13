import { type Doc, EMPTY_DOC } from "@blog/document";
import { isDoc } from "@blog/document/validate";
import { z } from "zod";

/** A document from the editor or the draft table: only its shape is checked here. */
export const docSchema = z.custom<Doc>((value) => isDoc(value), { message: "内容格式无效" });

/**
 * A post as it is edited. Looser than the published file (`postSchema` in `@blog/content`): the
 * title and slug may still be empty or invalid, and `publishedAt` is unset until the first
 * publish. Publishing validates the draft against the published schema.
 */
export const postDraftSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  tags: z.array(z.string()),
  /** Null until first published; may be set by hand to backdate. */
  publishedAt: z.string().nullable(),
  pinned: z.boolean(),
  cover: z.string().nullable(),
  comments: z.boolean(),
  encryption: z.object({ group: z.string() }).nullable(),
  /** Defaults: drafts saved before these fields existed are still read. */
  series: z.string().nullable().default(null),
  staleNotice: z.boolean().default(true),
  doc: docSchema,
});
export type PostDraft = z.infer<typeof postDraftSchema>;

/** `draft`: never published; `published`: no pending edits; `changed`: published with a draft. */
export const POST_STATUSES = ["draft", "published", "changed"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export function emptyPostDraft(id: string): PostDraft {
  return {
    id,
    slug: id,
    title: "",
    summary: "",
    tags: [],
    publishedAt: null,
    pinned: false,
    cover: null,
    comments: true,
    encryption: null,
    series: null,
    staleNotice: true,
    doc: EMPTY_DOC,
  };
}
