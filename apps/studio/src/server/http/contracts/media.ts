import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import { badRequestResponse, jsonContent, unavailableResponse } from "./common";

const dimension = z.coerce.number().int().positive().optional();

export const uploadMediaRoute = createRoute({
  method: "post",
  path: "/media",
  tags: ["Media"],
  summary: "Upload an image to object storage",
  request: {
    body: {
      required: true,
      content: {
        "multipart/form-data": {
          schema: z.object({
            file: z.file().meta({ type: "string", format: "binary" }),
            width: dimension,
            height: dimension,
            private: z
              .enum(["1"])
              .optional()
              .meta({ description: "1: an unguessable name, for images of locked posts" }),
          }),
        },
      },
    },
  },
  responses: {
    201: jsonContent(
      z
        .object({
          url: z.string(),
          width: z.number().int().nullable(),
          height: z.number().int().nullable(),
        })
        .meta({ id: "UploadedImage" }),
      "The image's public URL",
    ),
    400: badRequestResponse,
    503: unavailableResponse,
  },
});
