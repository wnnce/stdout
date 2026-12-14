/**
 * The OpenAPI side of the HTTP layer: the app factory with the shared validation and error
 * handling, and the contract document the client's types are generated from.
 */
import { OpenAPIHono, type RouteConfig } from "@hono/zod-openapi";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { AppError, ErrorCode } from "../domain/errors";
import type { Logger } from "../platform/logger";
import { docNodeSchema } from "./contracts/common";
import * as contracts from "./contracts/index";

/** Every API route is served under this prefix; contracts declare paths without it. */
export const API_PREFIX = "/api";

/**
 * Maps a thrown error to `{ error: <code>, message }`: an `AppError` with its own status, a
 * Hono `HTTPException` by status, anything else as a logged 500.
 */
export function handleError(err: Error, c: Context, logger: Logger): Response {
  if (err instanceof AppError) {
    const fields = { method: c.req.method, path: c.req.path, status: err.status, code: err.code };
    if (err.status >= 500) logger.error("request failed", { ...fields, error: err });
    else logger.debug("request rejected", { ...fields, message: err.message });
    return c.json({ error: err.code, message: err.message }, err.status);
  }
  if (err instanceof HTTPException) {
    const code = err.status === 400 ? ErrorCode.VALIDATION_ERROR : "http_error";
    return c.json({ error: code, message: err.message }, err.status);
  }
  logger.error("request failed unexpectedly", {
    method: c.req.method,
    path: c.req.path,
    error: err,
  });
  return c.json({ error: ErrorCode.INTERNAL_ERROR, message: "服务器出错了，请查看日志" }, 500);
}

/** An `OpenAPIHono` whose request validation failures are 400 `validation_error` responses. */
export function createOpenAPIApp(): OpenAPIHono {
  return new OpenAPIHono({
    defaultHook: (result, c) => {
      if (result.success) return;
      const issue = result.error.issues[0];
      const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}：` : "";
      const message = issue ? `${where}${issue.message}` : "请求参数无效";
      return c.json({ error: ErrorCode.VALIDATION_ERROR, message }, 400);
    },
  });
}

export type OpenAPIDocument = ReturnType<OpenAPIHono["getOpenAPI31Document"]>;

/** Apps whose shared components are registered: the document is built on every request. */
const documented = new WeakSet<OpenAPIHono>();

/** The OpenAPI document of an app whose routes and shared components are registered. */
export function openAPIDocument(app: OpenAPIHono): OpenAPIDocument {
  if (!documented.has(app)) {
    // `Doc` is validated by `isDoc` and describes its nodes by reference (see `docContract`).
    app.openAPIRegistry.register("DocNode", docNodeSchema);
    app.openAPIRegistry.registerComponent("securitySchemes", "apiKey", {
      type: "http",
      scheme: "bearer",
      description: "An API key from the studio's API Key page (`sk_stdout_…`)",
    });
    documented.add(app);
  }
  return app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: "Blog Studio API",
      version: "1.0.0",
      description:
        "The studio's API: drafts, publishing, notes, settings and uploads. Scripts and agents " +
        "send `Authorization: Bearer <API key>`; each operation's `x-access` is the access level " +
        "it needs (read ⊂ write ⊂ publish; owner is the logged-in author only).",
    },
    security: [{ apiKey: [] }],
  });
}

function isRouteConfig(value: unknown): value is RouteConfig {
  if (typeof value !== "object" || value === null) return false;
  const route = value as Partial<RouteConfig>;
  return (
    typeof route.method === "string" &&
    typeof route.path === "string" &&
    typeof route.responses === "object"
  );
}

/**
 * The API's OpenAPI document straight from the contracts, without building the app or its
 * dependencies. It matches what a running studio serves at `/api/openapi.json`.
 */
export function buildContractDocument(): OpenAPIDocument {
  const app = new OpenAPIHono();
  for (const value of Object.values(contracts)) {
    if (!isRouteConfig(value)) continue;
    // The access check is code, not documentation (`OpenAPIHono.openapi` drops it the same way).
    const { middleware: _check, ...route } = value;
    app.openAPIRegistry.registerPath({ ...route, path: `${API_PREFIX}${route.path}` });
  }
  return openAPIDocument(app);
}
