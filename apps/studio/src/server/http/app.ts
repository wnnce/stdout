/** The studio's HTTP API: the guard, the routers under `/api`, and the OpenAPI document. */
import type { OpenAPIHono } from "@hono/zod-openapi";
import { NotFoundError } from "../domain/errors";
import type { Logger } from "../platform/logger";
import type { AboutService } from "../services/about";
import type { AuthService } from "../services/auth";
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
import { createAuthRouter } from "./routes/auth";
import { createNoteRouter } from "./routes/notes";
import { createPostRouter } from "./routes/posts";
import { createReferenceRouter } from "./routes/references";
import { createSettingsRouter } from "./routes/settings";
import { createSystemRouter } from "./routes/system";
import { securityHeaders } from "./security";
import { requireSession } from "./session";

export interface AppDeps {
  readonly auth: AuthService;
  /** Cookies are Secure, and HSTS is sent, when the studio's public URL is https. */
  readonly https: boolean;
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
  const cookies = { secure: deps.https };
  app.use("*", securityHeaders({ https: deps.https }));
  app.use(`${API_PREFIX}/*`, studioGuard(deps.hosts));
  app.use(`${API_PREFIX}/*`, requireSession(deps.auth, cookies));

  const api = createOpenAPIApp();
  api.route("/", createAuthRouter({ auth: deps.auth, cookies }));
  api.route("/", createPostRouter(deps));
  api.route("/", createReferenceRouter(deps));
  api.route("/", createNoteRouter(deps));
  api.route("/", createAboutRouter(deps));
  api.route("/", createSettingsRouter(deps));
  api.route("/", createSystemRouter(deps));
  app.route(API_PREFIX, api);
  app.get(`${API_PREFIX}/openapi.json`, (c) => c.json(openAPIDocument(app)));
  // Anything else under /api is a JSON 404, never the client's index.html.
  app.all(`${API_PREFIX}/*`, (c) => {
    throw new NotFoundError(`没有这个接口：${c.req.method} ${c.req.path}`);
  });
  return app;
}
