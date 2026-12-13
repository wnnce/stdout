import { linksSchema, noticesSchema, seriesListSchema, siteSchema } from "@blog/content";
import { z } from "zod";
import type { ZodType } from "zod";
import { badRequestResponse, conflictResponse, jsonBody, jsonContent, defineRoute } from "./common";

const TAGS = ["Settings"];

const shaSchema = z.string().nullable().meta({ description: "Blob sha; null: no file yet" });
const fileSchema = <T extends ZodType>(data: T, name: string) =>
  z.object({ data, sha: shaSchema }).meta({ id: name });
const savedSchema = z.object({ sha: z.string() }).meta({ id: "SavedFile" });

const siteContract = siteSchema.meta({ id: "Site" });
const linksContract = linksSchema.meta({ id: "Links" });
const noticesContract = noticesSchema.meta({ id: "Notices" });
const seriesContract = seriesListSchema.meta({ id: "SeriesList" });

export const getSiteRoute = defineRoute("read", {
  method: "get",
  path: "/site",
  tags: TAGS,
  summary: "content/site.json, or the defaults while there is none",
  responses: {
    200: jsonContent(fileSchema(siteContract, "SiteFile"), "The site settings"),
    400: badRequestResponse,
  },
});

export const saveSiteRoute = defineRoute("publish", {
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

export const getLinksRoute = defineRoute("read", {
  method: "get",
  path: "/links",
  tags: TAGS,
  summary: "content/links.json",
  responses: {
    200: jsonContent(fileSchema(linksContract, "LinksFile"), "The friend links"),
    400: badRequestResponse,
  },
});

export const saveLinksRoute = defineRoute("publish", {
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

export const getNoticesRoute = defineRoute("read", {
  method: "get",
  path: "/notices",
  tags: TAGS,
  summary: "content/notices.json",
  responses: {
    200: jsonContent(fileSchema(noticesContract, "NoticesFile"), "The notices"),
    400: badRequestResponse,
  },
});

export const saveNoticesRoute = defineRoute("publish", {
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

export const getSeriesRoute = defineRoute("read", {
  method: "get",
  path: "/series",
  tags: TAGS,
  summary: "content/series.json",
  responses: {
    200: jsonContent(fileSchema(seriesContract, "SeriesFile"), "The series"),
    400: badRequestResponse,
  },
});

export const saveSeriesRoute = defineRoute("publish", {
  method: "put",
  path: "/series",
  tags: TAGS,
  summary: "Validate and commit content/series.json; a series with published posts stays",
  request: { body: jsonBody(z.object({ data: seriesContract, sha: shaSchema })) },
  responses: {
    200: jsonContent(savedSchema, "Saved"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});
