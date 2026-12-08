import { ID_PATTERN } from "@blog/content";
import { z } from "zod";
import { ACCESS_LEVELS } from "../../domain/access";
import { API_KEY_NAME_MAX } from "../../services/api-keys";
import {
  badRequestResponse,
  defineRoute,
  jsonBody,
  jsonContent,
  noContentResponse,
  notFoundResponse,
} from "./common";

const TAGS = ["API keys"];

export const apiKeySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    access: z.enum(ACCESS_LEVELS),
    prefix: z.string().meta({ description: "The key's first characters, to tell keys apart" }),
    createdAt: z.string(),
    expiresAt: z.string().nullable().meta({ description: "Null: never expires" }),
    lastUsedAt: z.string().nullable(),
    expired: z.boolean(),
  })
  .meta({ id: "ApiKey" });

export const listApiKeysRoute = defineRoute("owner", {
  method: "get",
  path: "/api-keys",
  tags: TAGS,
  summary: "The API keys, newest first (never the keys themselves)",
  responses: {
    200: jsonContent(z.object({ keys: z.array(apiKeySchema) }), "The API keys"),
  },
});

export const createApiKeyRoute = defineRoute("owner", {
  method: "post",
  path: "/api-keys",
  tags: TAGS,
  summary: "Create an API key; the response is the only time the key is shown",
  request: {
    body: jsonBody(
      z
        .object({
          name: z.string().max(API_KEY_NAME_MAX),
          access: z.enum(ACCESS_LEVELS),
          expiresAt: z.iso
            .datetime({ offset: true })
            .nullable()
            .optional()
            .meta({ description: "When it stops working; null: never; absent: in 90 days" }),
        })
        .meta({ id: "NewApiKey" }),
    ),
  },
  responses: {
    201: jsonContent(
      z.object({ key: apiKeySchema, secret: z.string() }).meta({ id: "CreatedApiKey" }),
      "The new key's details, and the key itself",
    ),
    400: badRequestResponse,
  },
});

export const deleteApiKeyRoute = defineRoute("owner", {
  method: "delete",
  path: "/api-keys/{id}",
  tags: TAGS,
  summary: "Revoke an API key: it stops working at once",
  request: { params: z.object({ id: z.string().regex(ID_PATTERN) }) },
  responses: { 204: noContentResponse, 404: notFoundResponse },
});
