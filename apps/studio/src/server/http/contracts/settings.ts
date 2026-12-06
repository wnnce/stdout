import { linksSchema, noticesSchema, siteSchema } from "@blog/content";
import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import type { ZodType } from "zod";
import {
  badRequestResponse,
  conflictResponse,
  jsonBody,
  jsonContent,
  notFoundResponse,
} from "./common";

const TAGS = ["Settings"];

const shaSchema = z.string().nullable().meta({ description: "Blob sha; null: no file yet" });
const fileSchema = <T extends ZodType>(data: T, name: string) =>
  z.object({ data, sha: shaSchema }).meta({ id: name });
const savedSchema = z.object({ sha: z.string() }).meta({ id: "SavedFile" });

const siteContract = siteSchema.meta({ id: "Site" });
const linksContract = linksSchema.meta({ id: "Links" });
const noticesContract = noticesSchema.meta({ id: "Notices" });

export const getSiteRoute = createRoute({
  method: "get",
  path: "/site",
  tags: TAGS,
  summary: "content/site.json",
  responses: {
    200: jsonContent(fileSchema(siteContract, "SiteFile"), "The site settings"),
    400: badRequestResponse,
    404: notFoundResponse,
  },
});

export const saveSiteRoute = createRoute({
  method: "put",
  path: "/site",
  tags: TAGS,
  summary: "Validate and commit content/site.json",
  request: { body: jsonBody(z.object({ data: siteContract, sha: shaSchema })) },
  responses: {
    200: jsonContent(savedSchema, "Saved"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});

export const getLinksRoute = createRoute({
  method: "get",
  path: "/links",
  tags: TAGS,
  summary: "content/links.json",
  responses: {
    200: jsonContent(fileSchema(linksContract, "LinksFile"), "The friend links"),
    400: badRequestResponse,
  },
});

export const saveLinksRoute = createRoute({
  method: "put",
  path: "/links",
  tags: TAGS,
  summary: "Validate and commit content/links.json",
  request: { body: jsonBody(z.object({ data: linksContract, sha: shaSchema })) },
  responses: {
    200: jsonContent(savedSchema, "Saved"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});

export const getNoticesRoute = createRoute({
  method: "get",
  path: "/notices",
  tags: TAGS,
  summary: "content/notices.json",
  responses: {
    200: jsonContent(fileSchema(noticesContract, "NoticesFile"), "The notices"),
    400: badRequestResponse,
  },
});

export const saveNoticesRoute = createRoute({
  method: "put",
  path: "/notices",
  tags: TAGS,
  summary: "Validate and commit content/notices.json",
  request: { body: jsonBody(z.object({ data: noticesContract, sha: shaSchema })) },
  responses: {
    200: jsonContent(savedSchema, "Saved"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});

export const listThemesRoute = createRoute({
  method: "get",
  path: "/themes",
  tags: TAGS,
  summary: "Code themes the site can use",
  responses: {
    200: jsonContent(
      z.object({
        themes: z.array(
          z
            .object({ id: z.string(), name: z.string(), type: z.enum(["light", "dark"]) })
            .meta({ id: "ThemeInfo" }),
        ),
      }),
      "The themes",
    ),
  },
});
