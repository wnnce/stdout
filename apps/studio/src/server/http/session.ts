import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { ErrorCode } from "../domain/errors";
import type { AuthService } from "../services/auth";

export const SESSION_COOKIE = "studio_session";

/** API paths reachable without a session: the login flow itself and the login state. */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  "/api/auth/session",
  "/api/auth/login",
  "/api/auth/callback",
  "/api/auth/logout",
]);

export interface CookieOptions {
  /** Only over HTTPS: true when the studio's public URL is https. */
  readonly secure: boolean;
}

/** Sets the session cookie to live until `expiresAt` (ms since the epoch). */
export function setSessionCookie(
  c: Context,
  token: string,
  expiresAt: number,
  options: CookieOptions,
): void {
  setCookie(c, SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: options.secure,
    // The studio's own pages make every API call, so the cookie never needs to cross sites.
    sameSite: "Strict",
    maxAge: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
  });
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

/**
 * With STUDIO_AUTH=github, every API request outside `PUBLIC_PATHS` needs a live session; a
 * session renewed by this request gets a fresh cookie lifetime.
 */
export function requireSession(auth: AuthService, options: CookieOptions): MiddlewareHandler {
  return async (c, next) => {
    if (auth.mode === "off" || PUBLIC_PATHS.has(c.req.path)) return next();
    const token = getCookie(c, SESSION_COOKIE);
    const found = token ? await auth.authenticate(token) : null;
    if (!token || !found) {
      if (token) clearSessionCookie(c);
      return c.json({ error: ErrorCode.UNAUTHORIZED, message: "请先登录" }, 401);
    }
    if (found.renewed) setSessionCookie(c, token, found.session.expiresAt, options);
    await next();
  };
}
