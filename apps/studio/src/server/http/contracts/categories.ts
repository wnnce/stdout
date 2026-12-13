import { categorySchema, ID_PATTERN } from "@blog/content";
import { z } from "zod";
import { MAX_MOVED_POSTS } from "../../services/organize";
import { badRequestResponse, conflictResponse, defineRoute, jsonBody, jsonContent } from "./common";

const TAGS = ["Categories"];
/** Most operations one batch carries; the studio sends far fewer. */
const MAX_OPERATIONS = 100;

const id = z.string().regex(ID_PATTERN);
const categoryContract = categorySchema.meta({ id: "Category" });
const index = z.number().int().min(0).meta({ description: "Position among the new siblings" });

const operationSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("createCategory"),
      id,
      name: z.string(),
      slug: z.string(),
      parent: id.nullable(),
      index,
    }),
    z.object({
      type: z.literal("updateCategory"),
      id,
      name: z.string().optional(),
      slug: z.string().optional(),
      private: z.boolean().optional(),
    }),
    z.object({ type: z.literal("moveCategory"), id, parent: id.nullable(), index }),
    z.object({ type: z.literal("deleteCategory"), id }),
    z.object({
      type: z.literal("movePosts"),
      ids: z.array(id).min(1).max(MAX_MOVED_POSTS),
      category: id.nullable(),
    }),
  ])
  .meta({ id: "OrganizeOperation" });

const itemSchema = z.object({ id: z.string(), title: z.string() }).meta({ id: "OrganizedItem" });

const resultSchema = z
  .discriminatedUnion("status", [
    z.object({
      status: z.literal("applied"),
      commit: z.string().nullable().meta({ description: "Null: only drafts moved" }),
      categories: z.array(categoryContract),
    }),
    z.object({
      status: z.literal("confirm"),
      impact: z.object({
        hidden: z.array(itemSchema).meta({ description: "Published posts leaving the site" }),
        shown: z.array(itemSchema).meta({ description: "Published posts appearing on it" }),
        referencing: z
          .array(itemSchema)
          .meta({ description: "Public posts and notes referencing a hidden post" }),
      }),
    }),
  ])
  .meta({ id: "OrganizeResult" });

export const getCategoriesRoute = defineRoute("read", {
  method: "get",
  path: "/categories",
  tags: TAGS,
  summary: "The category tree and how many posts (drafts included) each category holds",
  responses: {
    200: jsonContent(
      z
        .object({
          categories: z.array(categoryContract),
          counts: z.record(z.string(), z.number().int()).meta({
            description: "Posts in each category itself, subcategories not counted",
          }),
          uncategorized: z.number().int(),
          total: z.number().int(),
        })
        .meta({ id: "CategoryOverview" }),
      "The categories",
    ),
    400: badRequestResponse,
  },
});

export const organizeRoute = defineRoute("publish", {
  method: "post",
  path: "/categories/operations",
  tags: TAGS,
  summary:
    "Apply operations to categories and posts, all or none, in one commit; changes of what is on the site need confirmVisibility",
  request: {
    body: jsonBody(
      z.object({
        operations: z.array(operationSchema).min(1).max(MAX_OPERATIONS),
        confirmVisibility: z.boolean().default(false),
      }),
    ),
  },
  responses: {
    200: jsonContent(resultSchema, "Applied, or what needs confirming first"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});
