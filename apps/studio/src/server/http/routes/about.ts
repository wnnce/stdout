import type { OpenAPIHono } from "@hono/zod-openapi";
import type { AboutService } from "../../services/about";
import { getAboutRoute, publishAboutRoute, saveAboutDraftRoute } from "../contracts/about";
import { createOpenAPIApp } from "../openapi";

export interface AboutRouteDeps {
  readonly about: AboutService;
}

export function createAboutRouter({ about }: AboutRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(getAboutRoute, async (c) => c.json(await about.get(), 200));

  router.openapi(saveAboutDraftRoute, async (c) => {
    const { doc, expectedUpdatedAt } = c.req.valid("json");
    return c.json({ updatedAt: await about.saveDraft(doc, expectedUpdatedAt) }, 200);
  });

  router.openapi(publishAboutRoute, async (c) => {
    await about.publish();
    return c.body(null, 204);
  });

  return router;
}
