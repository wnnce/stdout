import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import { POST_STATUSES, postDraftSchema } from "../../domain/post";
import { COMMIT_PATTERN } from "../../domain/publishing";
import { POST_PAGE_MAX } from "../../services/posts";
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
  })
  .meta({ id: "PostSummary" });

export const postDetailSchema = z
  .object({
    post: postDraftContract,
    status: statusSchema,
    draftUpdatedAt: z.number().int().nullable(),
  })
  .meta({ id: "PostDetail" });

const revisionSchema = z
  .object({ commit: z.string(), message: z.string(), date: z.string() })
  .meta({ id: "Revision" });

export const listPostsRoute = createRoute({
  method: "get",
  path: "/posts",
  tags: TAGS,
  summary: "Posts and drafts, most recently edited first",
  request: {
    query: z.object({
      q: z.string().max(100).optional(),
      status: z.enum(["all", ...POST_STATUSES]).optional(),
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

export const createPostRoute = createRoute({
  method: "post",
  path: "/posts",
  tags: TAGS,
  summary: "Start a new, empty draft",
  responses: { 201: jsonContent(z.object({ id: z.string() }), "The new post's id") },
});

export const getPostRoute = createRoute({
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

export const savePostDraftRoute = createRoute({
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

export const discardPostDraftRoute = createRoute({
  method: "delete",
  path: "/posts/{id}/draft",
  tags: TAGS,
  summary: "Drop the draft of a published post",
  request: { params: idParamSchema },
  responses: { 204: noContentResponse, 400: badRequestResponse },
});

export const publishPostRoute = createRoute({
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

export const unpublishPostRoute = createRoute({
  method: "post",
  path: "/posts/{id}/unpublish",
  tags: TAGS,
  summary: "Remove the published file, keeping the post as a draft",
  request: { params: idParamSchema },
  responses: { 204: noContentResponse, 400: badRequestResponse, 409: conflictResponse },
});

export const deletePostRoute = createRoute({
  method: "delete",
  path: "/posts/{id}",
  tags: TAGS,
  summary: "Delete the published file and the draft",
  request: { params: idParamSchema },
  responses: { 204: noContentResponse, 400: badRequestResponse, 409: conflictResponse },
});

export const listPostRevisionsRoute = createRoute({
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

export const restorePostRoute = createRoute({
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
