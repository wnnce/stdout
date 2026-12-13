import { z } from "zod";
import { MAX_REFERENCE_IDS, REFERENCE_SEARCH_MAX } from "../../services/references";
import { badRequestResponse, idParamSchema, jsonContent, defineRoute } from "./common";

const TAGS = ["References"];

const referableSchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    title: z.string(),
    publishedAt: z.string(),
    private: z.boolean(),
  })
  .meta({ id: "ReferableItem" });

const resolvedSchema = z
  .object({ id: z.string(), title: z.string().nullable(), slug: z.string().nullable() })
  .meta({ id: "ResolvedReference" });

const backlinkSchema = z
  .object({
    kind: z.enum(["post", "note"]),
    id: z.string(),
    title: z.string(),
    date: z.string(),
  })
  .meta({ id: "Backlink" });

export const searchReferencesRoute = defineRoute("read", {
  method: "get",
  path: "/post-refs/search",
  tags: TAGS,
  summary: "Published posts to reference, matching a query",
  request: {
    query: z.object({
      q: z.string().max(100).optional(),
      limit: z.coerce.number().int().min(1).max(REFERENCE_SEARCH_MAX).optional(),
    }),
  },
  responses: {
    200: jsonContent(z.object({ items: z.array(referableSchema) }), "Matching posts"),
    400: badRequestResponse,
  },
});

export const resolveReferencesRoute = defineRoute("read", {
  method: "get",
  path: "/post-refs",
  tags: TAGS,
  summary: "Titles of referenced posts; null for posts that are not published",
  request: {
    query: z.object({
      ids: z
        .string()
        .min(1)
        .max(MAX_REFERENCE_IDS * 33)
        .meta({ description: "Post ids, comma separated" }),
    }),
  },
  responses: {
    200: jsonContent(z.object({ items: z.array(resolvedSchema) }), "One item per id"),
    400: badRequestResponse,
  },
});

export const listBacklinksRoute = defineRoute("read", {
  method: "get",
  path: "/posts/{id}/backlinks",
  tags: TAGS,
  summary: "Published posts and notes that reference a post",
  request: { params: idParamSchema },
  responses: {
    200: jsonContent(z.object({ items: z.array(backlinkSchema) }), "Newest first"),
    400: badRequestResponse,
  },
});
