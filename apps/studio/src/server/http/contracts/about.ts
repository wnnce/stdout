import { z } from "zod";
import {
  badRequestResponse,
  conflictResponse,
  docContract,
  jsonBody,
  jsonContent,
  noContentResponse,
  defineRoute,
} from "./common";

const TAGS = ["About"];

export const getAboutRoute = defineRoute("read", {
  method: "get",
  path: "/about",
  tags: TAGS,
  summary: "The about page as the editor opens it: its draft if there is one",
  responses: {
    200: jsonContent(
      z
        .object({
          doc: docContract,
          draftUpdatedAt: z.number().int().nullable(),
          published: z.boolean(),
        })
        .meta({ id: "AboutPage" }),
      "The about page",
    ),
    400: badRequestResponse,
  },
});

export const saveAboutDraftRoute = defineRoute("write", {
  method: "put",
  path: "/about/draft",
  tags: TAGS,
  summary: "Save the editor's copy",
  request: {
    body: jsonBody(z.object({ doc: docContract, expectedUpdatedAt: z.number().int().nullable() })),
  },
  responses: {
    200: jsonContent(z.object({ updatedAt: z.number().int() }), "The draft's new timestamp"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});

export const publishAboutRoute = defineRoute("publish", {
  method: "post",
  path: "/about/publish",
  tags: TAGS,
  summary: "Commit the draft",
  responses: { 204: noContentResponse, 400: badRequestResponse, 409: conflictResponse },
});
