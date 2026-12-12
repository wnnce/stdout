import type { OpenAPIHono } from "@hono/zod-openapi";
import type { NoteService } from "../../services/notes";
import {
  createNoteRoute,
  deleteNoteRoute,
  getNoteRoute,
  listNotesRoute,
  updateNoteRoute,
} from "../contracts/notes";
import { createOpenAPIApp } from "../openapi";

export interface NoteRouteDeps {
  readonly notes: NoteService;
}

export function createNoteRouter({ notes }: NoteRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(listNotesRoute, async (c) => c.json(await notes.list(c.req.valid("query")), 200));

  router.openapi(createNoteRoute, async (c) => {
    const { editHistory: _history, ...note } = await notes.create(c.req.valid("json"));
    return c.json(note, 201);
  });

  router.openapi(getNoteRoute, async (c) => {
    const { editHistory: _history, ...note } = await notes.get(c.req.valid("param").id);
    return c.json(note, 200);
  });

  router.openapi(updateNoteRoute, async (c) => {
    await notes.update(c.req.valid("param").id, c.req.valid("json"));
    return c.body(null, 204);
  });

  router.openapi(deleteNoteRoute, async (c) => {
    await notes.remove(c.req.valid("param").id);
    return c.body(null, 204);
  });

  return router;
}
