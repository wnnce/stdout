import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ExportService } from "../../services/export";
import type { PostService } from "../../services/posts";
import {
  createPostRoute,
  deletePostRoute,
  discardPostDraftRoute,
  exportPostRoute,
  getPostRoute,
  listPostRevisionsRoute,
  listPostsRoute,
  listTagsRoute,
  publishPostRoute,
  restorePostRoute,
  savePostDraftRoute,
  unpublishPostRoute,
  updatePostRoute,
} from "../contracts/posts";
import { createOpenAPIApp } from "../openapi";

export interface PostRouteDeps {
  readonly posts: PostService;
  readonly exporter: ExportService;
}

export function createPostRouter({ posts, exporter }: PostRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(listPostsRoute, async (c) => c.json(await posts.list(c.req.valid("query")), 200));

  router.openapi(listTagsRoute, async (c) => c.json({ items: await posts.tags() }, 200));

  router.openapi(createPostRoute, async (c) => {
    const { category, ...fields } = c.req.valid("json") ?? {};
    return c.json(await posts.create(fields, category ?? null), 201);
  });

  router.openapi(updatePostRoute, async (c) => {
    const { fields, expectedUpdatedAt } = c.req.valid("json");
    const updatedAt = await posts.update(c.req.valid("param").id, fields, expectedUpdatedAt);
    return c.json({ updatedAt }, 200);
  });

  router.openapi(getPostRoute, async (c) => c.json(await posts.get(c.req.valid("param").id), 200));

  router.openapi(exportPostRoute, async (c) => {
    const { id } = c.req.valid("param");
    const html = c.req.valid("query").html !== "false";
    return c.json(await exporter.post(id, { html }), 200);
  });

  router.openapi(savePostDraftRoute, async (c) => {
    const { id } = c.req.valid("param");
    const { post, expectedUpdatedAt } = c.req.valid("json");
    return c.json({ updatedAt: await posts.saveDraft(id, post, expectedUpdatedAt) }, 200);
  });

  router.openapi(discardPostDraftRoute, async (c) => {
    await posts.discardDraft(c.req.valid("param").id);
    return c.body(null, 204);
  });

  router.openapi(publishPostRoute, async (c) => {
    const { id } = c.req.valid("param");
    return c.json({ commit: await posts.publish(id, c.req.valid("json").message) }, 200);
  });

  router.openapi(unpublishPostRoute, async (c) => {
    await posts.unpublish(c.req.valid("param").id);
    return c.body(null, 204);
  });

  router.openapi(deletePostRoute, async (c) => {
    await posts.remove(c.req.valid("param").id);
    return c.body(null, 204);
  });

  router.openapi(listPostRevisionsRoute, async (c) =>
    c.json({ revisions: await posts.revisions(c.req.valid("param").id) }, 200),
  );

  router.openapi(restorePostRoute, async (c) => {
    await posts.restore(c.req.valid("param").id, c.req.valid("json").commit);
    return c.body(null, 204);
  });

  return router;
}
