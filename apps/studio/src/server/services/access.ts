/**
 * Working out who made a request (Design 06): an API key when one is presented, else the
 * session's author, else, with login off, anyone as the author. The HTTP layer then checks the
 * caller against what the route or MCP tool needs (`allows` in `domain/access`).
 */
import type { Caller } from "../domain/access";
import type { ApiKeyService } from "./api-keys";
import type { AuthService } from "./auth";

export interface Credentials {
  /** The `Authorization: Bearer` value, if any. */
  readonly bearer: string | null;
  /** The session cookie, if any. */
  readonly session: string | null;
}

export interface Identified {
  /** Null: nobody (only public routes are open to them). */
  readonly caller: Caller | null;
  /** What to do with the session cookie: give it a new lifetime, drop it, or leave it. */
  readonly session: { readonly renewedUntil: number } | "clear" | null;
}

export interface AccessServiceDeps {
  readonly auth: Pick<AuthService, "mode" | "authenticate">;
  readonly keys: Pick<ApiKeyService, "verify">;
}

export class AccessService {
  constructor(private readonly deps: AccessServiceDeps) {}

  /**
   * The caller behind these credentials. A key wins over a session and counts even with login
   * off, so its limits can be tried out; a bad key is refused rather than ignored.
   */
  async identify(credentials: Credentials): Promise<Identified> {
    if (credentials.bearer !== null) {
      return { caller: await this.deps.keys.verify(credentials.bearer), session: null };
    }
    if (this.deps.auth.mode === "off") {
      return { caller: { kind: "author", user: null }, session: null };
    }
    if (credentials.session === null) return { caller: null, session: null };
    const found = await this.deps.auth.authenticate(credentials.session);
    if (!found) return { caller: null, session: "clear" };
    const { login, githubId } = found.session;
    return {
      caller: { kind: "author", user: { login, githubId } },
      session: found.renewed ? { renewedUntil: found.session.expiresAt } : null,
    };
  }
}
