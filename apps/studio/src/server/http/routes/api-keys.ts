import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ApiKeyService } from "../../services/api-keys";
import { createApiKeyRoute, deleteApiKeyRoute, listApiKeysRoute } from "../contracts/api-keys";
import { createOpenAPIApp } from "../openapi";

export interface ApiKeyRouteDeps {
  readonly apiKeys: ApiKeyService;
}

export function createApiKeyRouter({ apiKeys }: ApiKeyRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(listApiKeysRoute, async (c) => c.json({ keys: await apiKeys.list() }, 200));

  router.openapi(createApiKeyRoute, async (c) =>
    c.json(await apiKeys.create(c.req.valid("json")), 201),
  );

  router.openapi(deleteApiKeyRoute, async (c) => {
    await apiKeys.revoke(c.req.valid("param").id);
    return c.body(null, 204);
  });

  return router;
}
