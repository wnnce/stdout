import type { OpenAPIHono } from "@hono/zod-openapi";
import type { SettingsService } from "../../services/settings";
import {
  getLinksRoute,
  getNoticesRoute,
  getSiteRoute,
  listThemesRoute,
  saveLinksRoute,
  saveNoticesRoute,
  saveSiteRoute,
} from "../contracts/settings";
import { createOpenAPIApp } from "../openapi";

export interface SettingsRouteDeps {
  readonly settings: SettingsService;
}

export function createSettingsRouter({ settings }: SettingsRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(getSiteRoute, async (c) => c.json(await settings.site(), 200));

  router.openapi(saveSiteRoute, async (c) => {
    const { data, sha } = c.req.valid("json");
    return c.json({ sha: await settings.saveSite(data, sha) }, 200);
  });

  router.openapi(getLinksRoute, async (c) => c.json(await settings.links(), 200));

  router.openapi(saveLinksRoute, async (c) => {
    const { data, sha } = c.req.valid("json");
    return c.json({ sha: await settings.saveLinks(data, sha) }, 200);
  });

  router.openapi(getNoticesRoute, async (c) => c.json(await settings.notices(), 200));

  router.openapi(saveNoticesRoute, async (c) => {
    const { data, sha } = c.req.valid("json");
    return c.json({ sha: await settings.saveNotices(data, sha) }, 200);
  });

  router.openapi(listThemesRoute, (c) => c.json({ themes: settings.themes() }, 200));

  return router;
}
