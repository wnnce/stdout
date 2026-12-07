import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import { badRequestResponse, jsonContent, unavailableResponse } from "./common";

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
      z.object({ url: z.string() }).meta({ id: "UploadedMedia" }),
      "The image's public URL",
    ),
    400: badRequestResponse,
    503: unavailableResponse,
  },
});
