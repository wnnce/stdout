import type { OpenAPIHono } from "@hono/zod-openapi";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { AppError, ErrorCode } from "../../domain/errors";
import { type AuthService, safeNext } from "../../services/auth";
import {
  callbackRoute,
  getSessionRoute,
  loginRoute,
  logoutEverywhereRoute,
  logoutRoute,
} from "../contracts/auth";
import { createOpenAPIApp } from "../openapi";
import { rateLimit } from "../rate-limit";
import {
  type CookieOptions,
  clearSessionCookie,
  SESSION_COOKIE,
  setSessionCookie,
} from "../session";

/** Holds a login's `state` and where to go after it, between /login and /callback. */
const STATE_COOKIE = "studio_oauth";
const STATE_MAX_AGE_S = 600;
/** Login attempts allowed per minute, for everyone together. */
const LOGINS_PER_MINUTE = 30;

export interface AuthRouteDeps {
  readonly auth: AuthService;
  readonly cookies: CookieOptions;
}

export function createAuthRouter({ auth, cookies }: AuthRouteDeps): OpenAPIHono {
  const router = createOpenAPIApp();
  const limit = rateLimit({ limit: LOGINS_PER_MINUTE, windowMs: 60_000 });
  router.use("/auth/login", limit);
  router.use("/auth/callback", limit);

  router.openapi(getSessionRoute, async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    const found = auth.mode === "github" && token ? await auth.authenticate(token) : null;
    const user = found ? { login: found.session.login, githubId: found.session.githubId } : null;
    return c.json({ mode: auth.mode, user }, 200);
  });

  router.openapi(loginRoute, (c) => {
    const next = safeNext(c.req.valid("query").next);
    if (auth.mode === "off") return c.redirect(next, 302);
    const { state, url } = auth.start();
    setCookie(c, STATE_COOKIE, `${state}:${encodeURIComponent(next)}`, {
      path: "/api/auth",
      httpOnly: true,
      secure: cookies.secure,
      // GitHub's redirect back is a cross-site navigation: Strict would drop the cookie.
      sameSite: "Lax",
      maxAge: STATE_MAX_AGE_S,
    });
    return c.redirect(url, 302);
  });

  router.openapi(callbackRoute, async (c) => {
    if (auth.mode === "off") return c.redirect("/", 302);
    const { code, state } = c.req.valid("query");
    const [expected = "", encodedNext = ""] = (getCookie(c, STATE_COOKIE) ?? "").split(":");
    deleteCookie(c, STATE_COOKIE, { path: "/api/auth" });
    const failed = (reason: string) => c.redirect(`/login?error=${reason}`, 302);
    if (!code || !state || !expected || state !== expected) return failed(ErrorCode.LOGIN_FAILED);
    try {
      const { token, expiresAt } = await auth.finish(code);
      setSessionCookie(c, token, expiresAt, cookies);
      return c.redirect(safeNext(decodeURIComponent(encodedNext)), 302);
    } catch (error) {
      if (error instanceof AppError) return failed(error.code);
      throw error;
    }
  });

  router.openapi(logoutRoute, async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token && auth.mode === "github") await auth.logout(token);
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  router.openapi(logoutEverywhereRoute, async (c) => {
    if (auth.mode === "github") await auth.logoutEverywhere();
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  return router;
}
