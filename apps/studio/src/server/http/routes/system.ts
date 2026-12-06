import type { OpenAPIHono } from "@hono/zod-openapi";
import type { MediaService } from "../../services/media";
import type { PreviewService } from "../../services/preview";
import type { StatusService } from "../../services/status";
import { uploadMediaRoute } from "../contracts/media";
import { getStatusRoute, renderPreviewRoute } from "../contracts/system";
import { createOpenAPIApp } from "../openapi";

export interface SystemRouteDeps {
  readonly status: StatusService;
  readonly preview: PreviewService;
  readonly media: MediaService;
}

/** Status, preview rendering and uploads: helpers the editor uses beside the content. */
export function createSystemRouter(deps: SystemRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();

  router.openapi(getStatusRoute, async (c) => c.json(await deps.status.status(), 200));

  router.openapi(renderPreviewRoute, async (c) =>
    c.json(await deps.preview.render(c.req.valid("json").doc), 200),
  );

  router.openapi(uploadMediaRoute, async (c) => {
    const form = c.req.valid("form");
    const image = await deps.media.upload({
      bytes: new Uint8Array(await form.file.arrayBuffer()),
      width: form.width ?? null,
      height: form.height ?? null,
      secret: form.private === "1",
    });
    return c.json(image, 201);
  });

  return router;
}
