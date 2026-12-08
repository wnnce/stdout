/**
 * Callers at the HTTP edge (Design 06): `identifyCaller` works out who sent each API request
 * (an API key, the session's author, or nobody) and keeps the session cookie fresh;
 * `requireAccess` is attached to every route by its contract and checks the caller against what
 * the route needs.
 */
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { ACCESS_LABELS, allows, type Caller, type RouteAccess } from "../domain/access";
import { ErrorCode, ForbiddenError, UnauthorizedError } from "../domain/errors";
import type { AccessService } from "../services/access";

declare module "hono" {
  interface ContextVariableMap {
    /** Who sent the request; null when nobody was identified. Set by `identifyCaller`. */
    caller: Caller | null;
  }
}

export const SESSION_COOKIE = "studio_session";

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

/** The key in `Authorization: Bearer <key>`, or null without one. */
export function bearerToken(c: Context): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(c.req.header("authorization") ?? "");
  return match?.[1] ?? null;
}

/** Works out the caller of every API request; a bad API key is refused here (401). */
export function identifyCaller(access: AccessService, options: CookieOptions): MiddlewareHandler {
  return async (c, next) => {
    const session = getCookie(c, SESSION_COOKIE) ?? null;
    const identified = await access.identify({ bearer: bearerToken(c), session });
    if (identified.session === "clear") clearSessionCookie(c);
    else if (identified.session && session) {
      setSessionCookie(c, session, identified.session.renewedUntil, options);
    }
    c.set("caller", identified.caller);
    await next();
  };
}

/** Refuses a caller below `needed`: 401 when nobody was identified, 403 for a key short of it. */
export function assertAccess(caller: Caller | null, needed: RouteAccess): void {
  if (allows(caller, needed)) return;
  // The author may do anything, so a caller refused here is a key, or nobody.
  if (caller?.kind !== "key") throw new UnauthorizedError("请先登录，或在请求头里带上 API Key");
  const message =
    needed === "owner"
      ? "只有作者本人登录后才能操作，API Key 不行"
      : `API Key“${caller.name}”的权限是“${ACCESS_LABELS[caller.access]}”，这里需要“${ACCESS_LABELS[needed]}”`;
  throw new ForbiddenError(message, ErrorCode.INSUFFICIENT_ACCESS);
}

/** The route-level check every contract attaches (see `defineRoute`). */
export function requireAccess(needed: RouteAccess): MiddlewareHandler {
  return async (c, next) => {
    assertAccess(c.get("caller"), needed);
    await next();
  };
}
