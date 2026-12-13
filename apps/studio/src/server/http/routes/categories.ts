import type { OpenAPIHono } from "@hono/zod-openapi";
import type { OrganizeService } from "../../services/organize";
import { getCategoriesRoute, organizeRoute } from "../contracts/categories";
import { createOpenAPIApp } from "../openapi";

export interface CategoryRouteDeps {
  readonly organize: OrganizeService;
}

export function createCategoryRouter({ organize }: CategoryRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(getCategoriesRoute, async (c) => c.json(await organize.overview(), 200));

  router.openapi(organizeRoute, async (c) => {
    const { operations, confirmVisibility } = c.req.valid("json");
    return c.json(await organize.apply(operations, { confirmVisibility }), 200);
  });

  return router;
}
