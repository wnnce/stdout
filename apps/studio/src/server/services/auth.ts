/**
 * Login with GitHub (STUDIO_AUTH=github): only one configured GitHub account gets a session.
 * With STUDIO_AUTH=off there is no login at all, for a trusted network only.
 */
import { randomBytes } from "node:crypto";
import type { Clock } from "../domain/clock";
import { ErrorCode, ForbiddenError, UnauthorizedError } from "../domain/errors";
import type { GitHubOAuth } from "../platform/github-oauth";
import type { Logger } from "../platform/logger";
import type { Session, Sessions } from "../platform/sessions";

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session ends after this long without use... */
export const SESSION_IDLE_MS = 30 * DAY_MS;
/** ...and in any case this long after the login. */
export const SESSION_MAX_MS = 90 * DAY_MS;
/** Using a session renews it at most this often, so most requests write nothing. */
export const SESSION_RENEW_MS = DAY_MS;

export type AuthMode = "github" | "off";

/** Where the OAuth callback lives under the studio's public origin. */
export const CALLBACK_PATH = "/api/auth/callback";

export interface AuthServiceDeps {
  readonly sessions: Sessions;
  /** Null when STUDIO_AUTH=off. */
  readonly github: {
    readonly oauth: Pick<GitHubOAuth, "authorizeUrl" | "user">;
    /** The numeric id of the one account allowed in. */
    readonly allowedUserId: number;
    /** The studio's public origin, e.g. https://studio.example.com. */
    readonly publicUrl: string;
  } | null;
  readonly now: Clock;
  readonly logger: Logger;
}

export class AuthService {
  constructor(private readonly deps: AuthServiceDeps) {}

  get mode(): AuthMode {
    return this.deps.github ? "github" : "off";
  }

  /** A fresh `state` for one login, and the GitHub URL to send the browser to. */
  start(): { state: string; url: string } {
    const github = this.requireGitHub();
    const state = randomBytes(16).toString("base64url");
    return { state, url: github.oauth.authorizeUrl(state, this.callbackUrl()) };
  }

  /**
   * Finishes a login with the code GitHub sent back: a session for the allowed account, or an
   * error. The caller has already checked `state`.
   */
  async finish(code: string): Promise<{ token: string; expiresAt: number }> {
    const github = this.requireGitHub();
    let user: { id: number; login: string };
    try {
      user = await github.oauth.user(code, this.callbackUrl());
    } catch (error) {
      this.deps.logger.warn("login failed", { error });
      throw new UnauthorizedError("GitHub 登录没有完成，请重试", ErrorCode.LOGIN_FAILED);
    }
    if (user.id !== github.allowedUserId) {
      this.deps.logger.warn("login refused", { login: user.login, githubId: user.id });
      throw new ForbiddenError(
        `GitHub 账号 ${user.login} 不能登录这个 studio`,
        ErrorCode.LOGIN_NOT_ALLOWED,
      );
    }
    const now = this.deps.now().getTime();
    await this.deps.sessions.deleteExpired(now);
    const expiresAt = Math.min(now + SESSION_IDLE_MS, now + SESSION_MAX_MS);
    const token = await this.deps.sessions.create({
      githubId: user.id,
      login: user.login,
      createdAt: now,
      renewedAt: now,
      expiresAt,
    });
    this.deps.logger.info("login", { login: user.login });
    return { token, expiresAt };
  }

  /**
   * The session for a token, or null when there is none or it expired. A session used a day or
   * more after its last renewal is renewed: 30 more days, but never past 90 days from the login.
   */
  async authenticate(token: string): Promise<{ session: Session; renewed: boolean } | null> {
    const session = await this.deps.sessions.find(token);
    const now = this.deps.now().getTime();
    if (!session) return null;
    if (session.expiresAt <= now) {
      await this.deps.sessions.delete(token);
      return null;
    }
    if (now - session.renewedAt < SESSION_RENEW_MS) return { session, renewed: false };
    const expiresAt = Math.min(now + SESSION_IDLE_MS, session.createdAt + SESSION_MAX_MS);
    await this.deps.sessions.renew(token, now, expiresAt);
    return { session: { ...session, renewedAt: now, expiresAt }, renewed: true };
  }

  async logout(token: string): Promise<void> {
    await this.deps.sessions.delete(token);
  }

  /** Ends every session, on every device. */
  async logoutEverywhere(): Promise<void> {
    await this.deps.sessions.deleteAll();
    this.deps.logger.info("all sessions ended");
  }

  private callbackUrl(): string {
    return new URL(CALLBACK_PATH, this.requireGitHub().publicUrl).href;
  }

  private requireGitHub(): NonNullable<AuthServiceDeps["github"]> {
    if (!this.deps.github) throw new Error("STUDIO_AUTH=off: there is no login");
    return this.deps.github;
  }
}

/**
 * Where to go after logging in: a path of the studio's own pages, never another site (`//x`),
 * the API, or anything else; "/" otherwise.
 */
export function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  if (next === "/api" || next.startsWith("/api/") || next.startsWith("/login")) return "/";
  return next;
}
