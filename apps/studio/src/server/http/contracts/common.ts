import { ID_PATTERN } from "@blog/content";
import { createRoute, type RouteConfig } from "@hono/zod-openapi";
import { type ZodType, z } from "zod";
import type { Doc } from "@blog/document";
import { isDoc } from "@blog/document/validate";
import { ROUTE_ACCESS, type RouteAccess } from "../../domain/access";
import { requireAccess } from "../auth";

export const errorResponseSchema = z
  .object({
    error: z.string().meta({ description: "Machine-readable error code" }),
    message: z.string().meta({ description: "What went wrong, for the author (Chinese)" }),
  })
  .meta({ id: "ErrorResponse" });

export function jsonContent<T extends ZodType>(schema: T, description: string) {
  return { description, content: { "application/json": { schema } } } as const;
}

export function jsonBody<T extends ZodType>(schema: T) {
  return { required: true, content: { "application/json": { schema } } } as const;
}

export const noContentResponse = { description: "Done, no body" } as const;
export const badRequestResponse = jsonContent(errorResponseSchema, "Invalid input or content");
export const notFoundResponse = jsonContent(errorResponseSchema, "No such resource");
export const conflictResponse = jsonContent(
  errorResponseSchema,
  "Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new)",
);
export const unavailableResponse = jsonContent(errorResponseSchema, "Not configured");

const attrsSchema = z.record(z.string(), z.unknown());

/** One node of a ProseMirror document. */
export const docNodeSchema = z
  .object({
    type: z.string(),
    attrs: attrsSchema.optional(),
    get content() {
      return z.array(docNodeSchema).optional();
    },
    marks: z.array(z.object({ type: z.string(), attrs: attrsSchema.optional() })).optional(),
    text: z.string().optional(),
  })
  .meta({ id: "DocNode" });

/**
 * A whole document: a `doc` node at the root. The shape is described for the generated types;
 * `isDoc` adds the limits (depth, size) every stored document must keep.
 */
export const docContract = z
  .custom<Doc>((value) => isDoc(value), { message: "内容格式无效" })
  .meta({
    id: "Doc",
    type: "object",
    properties: {
      type: { type: "string", enum: ["doc"] },
      attrs: { type: "object", additionalProperties: {} },
      content: { type: "array", items: { $ref: "#/components/schemas/DocNode" } },
    },
    required: ["type"],
  });

export const idParamSchema = z.object({
  id: z.string().regex(ID_PATTERN).meta({ description: "A post or note id" }),
});

export const tagsSchema = z.array(z.string()).readonly();

export const unauthorizedResponse = jsonContent(
  errorResponseSchema,
  "Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired)",
);
export const forbiddenResponse = jsonContent(
  errorResponseSchema,
  "The API key's access level is below what this route needs (insufficient_access)",
);

/**
 * A route that needs `access` (Design 06). The level is part of the contract: it appears in the
 * OpenAPI document as `x-access` with the 401 and 403 it implies, and the check runs before the
 * request is even validated.
 */
export function defineRoute<const R extends RouteConfig>(access: RouteAccess, config: R) {
  const responses =
    access === "public"
      ? config.responses
      : { ...config.responses, 401: unauthorizedResponse, 403: forbiddenResponse };
  return createRoute({
    ...config,
    responses,
    "x-access": access,
    middleware: requireAccess(access),
  });
}

/** The access level a contract declares (`defineRoute`), or undefined for one that does not. */
export function routeAccess(route: object): RouteAccess | undefined {
  const declared: unknown = Reflect.get(route, "x-access");
  return ROUTE_ACCESS.find((level) => level === declared);
}
