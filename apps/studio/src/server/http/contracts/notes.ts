import { noteSchema } from "@blog/content";
import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import { NOTE_PAGE_MAX } from "../../services/notes";
import {
  badRequestResponse,
  conflictResponse,
  docContract,
  idParamSchema,
  jsonBody,
  jsonContent,
  noContentResponse,
  notFoundResponse,
  tagsSchema,
} from "./common";

const TAGS = ["Notes"];

export const noteContract = noteSchema.extend({ doc: docContract }).meta({ id: "Note" });

const noteSummarySchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    tags: tagsSchema,
    excerpt: z.string(),
    images: z.number().int(),
  })
  .meta({ id: "NoteSummary" });

const noteInputSchema = z.object({ doc: docContract, tags: tagsSchema.default([]) });

export const listNotesRoute = createRoute({
  method: "get",
  path: "/notes",
  tags: TAGS,
  summary: "A page of notes, newest first",
  request: {
    query: z.object({
      cursor: z.string().max(100).optional(),
      limit: z.coerce.number().int().min(1).max(NOTE_PAGE_MAX).optional(),
    }),
  },
  responses: {
    200: jsonContent(
      z.object({ items: z.array(noteSummarySchema), next: z.string().nullable() }),
      "A page of notes",
    ),
    400: badRequestResponse,
  },
});

export const createNoteRoute = createRoute({
  method: "post",
  path: "/notes",
  tags: TAGS,
  summary: "Publish a new note",
  request: { body: jsonBody(noteInputSchema) },
  responses: {
    201: jsonContent(noteContract, "The new note"),
    400: badRequestResponse,
    409: conflictResponse,
  },
});

export const getNoteRoute = createRoute({
  method: "get",
  path: "/notes/{id}",
  tags: TAGS,
  summary: "One note with its document",
  request: { params: idParamSchema },
  responses: {
    200: jsonContent(noteContract, "The note"),
    400: badRequestResponse,
    404: notFoundResponse,
  },
});

export const updateNoteRoute = createRoute({
  method: "put",
  path: "/notes/{id}",
  tags: TAGS,
  summary: "Replace a note's document and tags",
  request: { params: idParamSchema, body: jsonBody(noteInputSchema) },
  responses: {
    204: noContentResponse,
    400: badRequestResponse,
    404: notFoundResponse,
    409: conflictResponse,
  },
});

export const deleteNoteRoute = createRoute({
  method: "delete",
  path: "/notes/{id}",
  tags: TAGS,
  summary: "Delete a note",
  request: { params: idParamSchema },
  responses: {
    204: noContentResponse,
    400: badRequestResponse,
    404: notFoundResponse,
    409: conflictResponse,
  },
});
