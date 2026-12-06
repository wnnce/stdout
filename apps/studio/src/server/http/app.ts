/** The studio's HTTP API: the guard, the routers under `/api`, and the OpenAPI document. */
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Logger } from "../platform/logger";
import type { AboutService } from "../services/about";
import type { MediaService } from "../services/media";
import type { NoteService } from "../services/notes";
import type { PostService } from "../services/posts";
import type { PreviewService } from "../services/preview";
import type { ReferenceService } from "../services/references";
import type { SettingsService } from "../services/settings";
import type { StatusService } from "../services/status";
import { studioGuard } from "./guard";
import { API_PREFIX, createOpenAPIApp, handleError, openAPIDocument } from "./openapi";
import { createAboutRouter } from "./routes/about";
import { createNoteRouter } from "./routes/notes";
import { createPostRouter } from "./routes/posts";
import { createReferenceRouter } from "./routes/references";
import { createSettingsRouter } from "./routes/settings";
import { createSystemRouter } from "./routes/system";

export interface AppDeps {
  readonly posts: PostService;
  readonly notes: NoteService;
  readonly about: AboutService;
  readonly settings: SettingsService;
  readonly media: MediaService;
  readonly preview: PreviewService;
  readonly references: ReferenceService;
  readonly status: StatusService;
  /** Host header values accepted (host or host:port). */
  readonly hosts: readonly string[];
  readonly logger: Logger;
}

export function createApp(deps: AppDeps): OpenAPIHono {
  const app = createOpenAPIApp();
  app.onError((err, c) => handleError(err, c, deps.logger));
  app.use(`${API_PREFIX}/*`, studioGuard(deps.hosts));

  const api = createOpenAPIApp();
  api.route("/", createPostRouter(deps));
  api.route("/", createReferenceRouter(deps));
  api.route("/", createNoteRouter(deps));
  api.route("/", createAboutRouter(deps));
  api.route("/", createSettingsRouter(deps));
  api.route("/", createSystemRouter(deps));
  app.route(API_PREFIX, api);
  app.get(`${API_PREFIX}/openapi.json`, (c) => c.json(openAPIDocument(app)));
  return app;
}
