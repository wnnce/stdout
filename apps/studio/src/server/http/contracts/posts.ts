import { z } from "zod";
import { POST_STATUSES, postDraftSchema } from "../../domain/post";
import { COMMIT_PATTERN } from "../../domain/publishing";
import { POST_PAGE_MAX, UNCATEGORIZED } from "../../services/posts";
import {
  badRequestResponse,
  conflictResponse,
  docContract,
  idParamSchema,
  jsonBody,
  jsonContent,
  noContentResponse,
  notFoundResponse,
  tagsSchema,
  defineRoute,
} from "./common";

const TAGS = ["Posts"];
const statusSchema = z.enum(POST_STATUSES);

export const postDraftContract = postDraftSchema
  .extend({ doc: docContract })
  .meta({ id: "PostDraft" });

export const postSummarySchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    title: z.string(),
    status: statusSchema,
    publishedAt: z.string().nullable(),
    editedAt: z.string(),
    pinned: z.boolean(),
    encrypted: z.boolean(),
    tags: tagsSchema,
    category: z.string().nullable(),
    private: z.boolean().meta({ description: "In a private category: never on the site" }),
  })
  .meta({ id: "PostSummary" });

export const postDetailSchema = z
  .object({
    post: postDraftContract,
    status: statusSchema,
    draftUpdatedAt: z.number().int().nullable(),
    aliases: z.array(z.string()).meta({ description: "Old slugs that redirect to the post" }),
    category: z.string().nullable(),
    private: z.boolean(),
  })
  .meta({ id: "PostDetail" });

const revisionSchema = z
  .object({ commit: z.string(), message: z.string(), date: z.string() })
  .meta({ id: "Revision" });

export const listPostsRoute = defineRoute("read", {
  method: "get",
  path: "/posts",
  tags: TAGS,
  summary: "Posts and drafts, most recently edited first",
  request: {
    query: z.object({
      q: z.string().max(100).optional(),
      status: z.enum(["all", ...POST_STATUSES]).optional(),
      category: z
        .string()
        .max(40)
        .optional()
        .meta({ description: `A category id (subcategories included), or "${UNCATEGORIZED}"` }),
      offset: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(POST_PAGE_MAX).optional(),
    }),
  },
  responses: {
    200: jsonContent(
      z.object({ items: z.array(postSummarySchema), total: z.number().int() }),
      "A page of posts",
    ),
    400: badRequestResponse,
  },
});

const tagCountSchema = z
  .object({ name: z.string(), posts: z.number().int().positive() })
  .meta({ id: "TagCount" });

export const listTagsRoute = defineRoute("read", {
  method: "get",
  path: "/tags",
  tags: TAGS,
  summary: "Tags on posts and drafts, most used first",
  responses: {
    200: jsonContent(z.object({ items: z.array(tagCountSchema) }), "Tags in use"),
  },
});

/** Fields a new post may start with, or an edit may change (`PostFields`). */
export const postFieldsContract = postDraftContract
  .pick({ title: true, slug: true, summary: true, tags: true, doc: true })
  .partial()
  .meta({ id: "PostFields" });

const newPostContract = postFieldsContract
  .extend({ category: z.string().nullable().optional() })
  .meta({ id: "NewPost" });

export const createPostRoute = defineRoute("write", {
  method: "post",
  path: "/posts",
  tags: TAGS,
  summary: "Start a new draft, empty but for the fields given",
  request: {
    body: {
      required: false,
      content: { "application/json": { schema: newPostContract } },
    },
  },
  responses: {
    201: jsonContent(
      z.object({ id: z.string(), updatedAt: z.number().int() }),
      "The new post's id and draft timestamp",
    ),
    400: badRequestResponse,
  },
});

export const updatePostRoute = defineRoute("write", {
  method: "patch",
  path: "/posts/{id}",
  tags: TAGS,
  summary: "Change some fields of the post's draft (started from the published post if needed)",
  request: {
    params: idParamSchema,
    body: jsonBody(
      z.object({
        fields: postFieldsContract,
        expectedUpdatedAt: z
          .number()
          .int()
          .nullable()
          .meta({ description: "The draft timestamp last read; null when there was no draft" }),
      }),
    ),
  },
  responses: {
    200: jsonContent(z.object({ updatedAt: z.number().int() }), "The draft's new timestamp"),
    400: badRequestResponse,
    404: notFoundResponse,
    409: conflictResponse,
  },
});

export const getPostRoute = defineRoute("read", {
  method: "get",
  path: "/posts/{id}",
  tags: TAGS,
  summary: "A post as the editor opens it: its draft if there is one",
  request: { params: idParamSchema },
  responses: {
    200: jsonContent(postDetailSchema, "The post"),
    400: badRequestResponse,
    404: notFoundResponse,
  },
});

export const exportPostRoute = defineRoute("read", {
  method: "get",
  path: "/posts/{id}/markdown",
  tags: TAGS,
  summary: "A post as a Markdown file: its draft if there is one, with front matter",
  request: {
    params: idParamSchema,
    query: z.object({
      html: z.enum(["true", "false"]).optional().meta({
        description:
          "Inline HTML for what Markdown cannot say (default); false: plain Markdown, the content without the styling",
      }),
    }),
  },
  responses: {
    200: jsonContent(
      z.object({ filename: z.string(), markdown: z.string() }).meta({ id: "MarkdownFile" }),
      "The file",
    ),
    400: badRequestResponse,
    404: notFoundResponse,
  },
});

export const savePostDraftRoute = defineRoute("write", {
  method: "put",
  path: "/posts/{id}/draft",
  tags: TAGS,
  summary: "Save the editor's copy",
  request: {
    params: idParamSchema,
    body: jsonBody(
      z.object({ post: postDraftContract, expectedUpdatedAt: z.number().int().nullable() }),
    ),
  },
  responses: {
    200: jsonContent(z.object({ updatedAt: z.number().int() }), "The draft's new timestamp"),
    400: badRequestResponse,
    404: notFoundResponse,
    409: conflictResponse,
  },
});

export const discardPostDraftRoute = defineRoute("write", {
  method: "delete",
  path: "/posts/{id}/draft",
  tags: TAGS,
  summary: "Drop the draft of a published post",
  request: { params: idParamSchema },
  responses: { 204: noContentResponse, 400: badRequestResponse },
});

export const publishPostRoute = defineRoute("publish", {
  method: "post",
  path: "/posts/{id}/publish",
  tags: TAGS,
  summary: "Validate the draft and commit it",
  request: {
    params: idParamSchema,
    body: jsonBody(z.object({ message: z.string().max(200).optional() })),
  },
  responses: {
    200: jsonContent(z.object({ commit: z.string() }), "The commit"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});

export const unpublishPostRoute = defineRoute("publish", {
  method: "post",
  path: "/posts/{id}/unpublish",
  tags: TAGS,
  summary: "Remove the published file, keeping the post as a draft",
  request: { params: idParamSchema },
  responses: { 204: noContentResponse, 400: badRequestResponse, 409: conflictResponse },
});

export const deletePostRoute = defineRoute("publish", {
  method: "delete",
  path: "/posts/{id}",
  tags: TAGS,
  summary: "Delete the published file and the draft",
  request: { params: idParamSchema },
  responses: { 204: noContentResponse, 400: badRequestResponse, 409: conflictResponse },
});

export const listPostRevisionsRoute = defineRoute("read", {
  method: "get",
  path: "/posts/{id}/revisions",
  tags: TAGS,
  summary: "Published versions of a post, newest first",
  request: { params: idParamSchema },
  responses: {
    200: jsonContent(z.object({ revisions: z.array(revisionSchema) }), "The revisions"),
    400: badRequestResponse,
  },
});

export const restorePostRoute = defineRoute("write", {
  method: "post",
  path: "/posts/{id}/restore",
  tags: TAGS,
  summary: "Put a published version into the draft",
  request: {
    params: idParamSchema,
    body: jsonBody(z.object({ commit: z.string().regex(COMMIT_PATTERN) })),
  },
  responses: { 204: noContentResponse, 400: badRequestResponse, 404: notFoundResponse },
});
