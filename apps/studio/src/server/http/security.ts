import type { MiddlewareHandler } from "hono";

/**
 * Response headers for a studio reachable from the internet: no sniffing, no framing (against
 * clickjacking), no referrers to other sites, and HSTS once it is served over HTTPS. The CSP
 * keeps to directives that cannot break the editor (no script or style rules).
 */
export function securityHeaders(options: { https: boolean }): MiddlewareHandler {
  return async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "same-origin");
    c.header("X-Frame-Options", "DENY");
    c.header(
      "Content-Security-Policy",
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    );
    if (options.https) c.header("Strict-Transport-Security", "max-age=31536000");
  };
}
