import { createHash, randomBytes } from "node:crypto";
import { eq, lte } from "drizzle-orm";
import type { Db } from "./db/db";
import { type SessionRow, sessions } from "./db/schema";

/** A login session as the rest of the studio sees it. */
export interface Session {
  readonly githubId: number;
  readonly login: string;
  readonly createdAt: number;
  readonly renewedAt: number;
  readonly expiresAt: number;
}

/** The SHA-256 of a session token, which is all the table keeps. */
function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * The session table. Tokens are random 32-byte strings handed to the browser; the table keeps
 * only their hashes. Expiry rules belong to `AuthService`, which passes the times in.
 */
export class Sessions {
  constructor(private readonly db: Db) {}

  /** Stores a new session and returns its token. */
  async create(session: Session): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.db
      .insert(sessions)
      .values({ tokenHash: hash(token), ...session })
      .run();
    return token;
  }

  async find(token: string): Promise<Session | null> {
    const row = await this.db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, hash(token)))
      .get();
    return row ? toSession(row) : null;
  }

  async renew(token: string, renewedAt: number, expiresAt: number): Promise<void> {
    await this.db
      .update(sessions)
      .set({ renewedAt, expiresAt })
      .where(eq(sessions.tokenHash, hash(token)))
      .run();
  }

  async delete(token: string): Promise<void> {
    await this.db
      .delete(sessions)
      .where(eq(sessions.tokenHash, hash(token)))
      .run();
  }

  async deleteAll(): Promise<void> {
    await this.db.delete(sessions).run();
  }

  /** Drops sessions that expired at or before `now`. */
  async deleteExpired(now: number): Promise<void> {
    await this.db.delete(sessions).where(lte(sessions.expiresAt, now)).run();
  }
}

function toSession(row: SessionRow): Session {
  const { tokenHash: _hash, ...session } = row;
  return session;
}
