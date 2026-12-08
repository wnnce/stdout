import type { MiddlewareHandler } from "hono";
import { ErrorCode } from "../domain/errors";
import { bearerToken } from "./auth";

/**
 * Checks every API request passes, before anyone is identified (`auth.ts` comes after):
 *   - Host must be one of ours (stops DNS rebinding);
 * and, because the author's browser also visits other sites, for requests a browser may send on
 * its own (no `Authorization: Bearer`):
 *   - browsers send Origin on writes, and it must be one of our hosts too;
 *   - writes need the `X-Studio: 1` header, which a cross-site page cannot send without a CORS
 *     preflight the studio never answers (stops cross-site request forgery).
 * A request with a Bearer key cannot be forged across sites: a page cannot add that header
 * without the same preflight, and the browser never adds it by itself.
 */
export function studioGuard(hosts: readonly string[]): MiddlewareHandler {
  return async (c, next) => {
    const forbidden = (message: string) => c.json({ error: ErrorCode.FORBIDDEN, message }, 403);
    if (!hosts.includes(c.req.header("host") ?? "")) return forbidden("unknown host");
    if (bearerToken(c) !== null) return next();
    const origin = c.req.header("origin");
    if (origin && !hosts.includes(URL.parse(origin)?.host ?? "")) {
      return forbidden("cross-origin request");
    }
    if (c.req.method !== "GET" && c.req.header("x-studio") !== "1") {
      return forbidden(
        "missing X-Studio header (scripts and agents send Authorization: Bearer <API key>)",
      );
    }
    await next();
  };
}
