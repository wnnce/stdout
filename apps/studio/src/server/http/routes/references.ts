import type { OpenAPIHono } from "@hono/zod-openapi";
import { MAX_REFERENCE_IDS, type ReferenceService } from "../../services/references";
import {
  listBacklinksRoute,
  resolveReferencesRoute,
  searchReferencesRoute,
} from "../contracts/references";
import { createOpenAPIApp } from "../openapi";

export interface ReferenceRouteDeps {
  readonly references: ReferenceService;
}

export function createReferenceRouter({ references }: ReferenceRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(searchReferencesRoute, async (c) => {
    const { q, limit } = c.req.valid("query");
    return c.json({ items: await references.search(q, limit) }, 200);
  });

  router.openapi(resolveReferencesRoute, async (c) => {
    const ids = c.req.valid("query").ids.split(",").filter(Boolean).slice(0, MAX_REFERENCE_IDS);
    return c.json({ items: await references.resolve(ids) }, 200);
  });

  router.openapi(listBacklinksRoute, async (c) =>
    c.json({ items: await references.backlinks(c.req.valid("param").id) }, 200),
  );

  return router;
}
