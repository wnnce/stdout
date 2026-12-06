import type { MiddlewareHandler } from "hono";
import { ErrorCode } from "../domain/errors";

/**
 * The studio has no login: it listens only on the Tailscale address. Two checks still matter
 * because a browser on the tailnet also visits other sites:
 *   - Host must be one of ours (stops DNS rebinding);
 *   - browsers send Origin on writes, and it must be one of our hosts too;
 *   - writes need the `X-Studio: 1` header, which a cross-site page cannot send without a CORS
 *     preflight the studio never answers (stops cross-site request forgery).
 */
export function studioGuard(hosts: readonly string[]): MiddlewareHandler {
  return async (c, next) => {
    const forbidden = (message: string) => c.json({ error: ErrorCode.FORBIDDEN, message }, 403);
    if (!hosts.includes(c.req.header("host") ?? "")) return forbidden("unknown host");
    const origin = c.req.header("origin");
    if (origin && !hosts.includes(URL.parse(origin)?.host ?? "")) {
      return forbidden("cross-origin request");
    }
    if (c.req.method !== "GET" && c.req.header("x-studio") !== "1") {
      return forbidden("missing X-Studio header");
    }
    await next();
  };
}
