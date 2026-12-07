import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import { DEPLOY_STATES } from "../../domain/publishing";
import { badRequestResponse, docContract, jsonBody, jsonContent } from "./common";

export const getStatusRoute = createRoute({
  method: "get",
  path: "/status",
  tags: ["System"],
  summary: "Where content goes and how the last site build went",
  responses: {
    200: jsonContent(
      z
        .object({
          store: z.string(),
          repo: z.string(),
          media: z.boolean(),
          deploy: z
            .object({
              state: z.enum(DEPLOY_STATES),
              url: z.string().optional(),
              updatedAt: z.string().optional(),
              commit: z.string().optional(),
            })
            .nullable(),
        })
        .meta({ id: "StudioStatus" }),
      "The status",
    ),
  },
});

export const renderPreviewRoute = createRoute({
  method: "post",
  path: "/preview",
  tags: ["System"],
  summary: "Render a document the way the site does",
  request: { body: jsonBody(z.object({ doc: docContract })) },
  responses: {
    200: jsonContent(
      z
        .object({
          html: z.string(),
          css: z.string(),
          lightTheme: z.string(),
          darkTheme: z.string(),
          wordCount: z.number().int(),
        })
        .meta({ id: "Preview" }),
      "The rendered document",
    ),
    400: badRequestResponse,
  },
});
