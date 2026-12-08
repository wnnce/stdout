import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import type { AccessLevel } from "../domain/access";
import type { Db } from "./db/db";
import { type ApiKeyRow, apiKeys } from "./db/schema";

/** Every key starts with this, so a leaked one is easy to recognize (in logs, in a repository). */
export const API_KEY_PREFIX = "sk_stdout_";
/** How much of a key the list shows. */
const SHOWN_CHARS = API_KEY_PREFIX.length + 4;

/** An API key as the rest of the studio sees it: never the key itself, nor its hash. */
export interface StoredApiKey {
  readonly id: string;
  readonly name: string;
  readonly access: AccessLevel;
  readonly prefix: string;
  readonly createdAt: number;
  readonly expiresAt: number | null;
  readonly lastUsedAt: number | null;
}

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * The API key table. Keys are `sk_stdout_` and 32 random bytes; the table keeps only their hashes.
 * Expiry rules belong to `ApiKeyService`, which passes the times in.
 */
export class ApiKeys {
  constructor(private readonly db: Db) {}

  /** Stores a new key and returns it (the only time it exists) with the prefix the list shows. */
  async create(
    key: Omit<StoredApiKey, "prefix" | "lastUsedAt">,
  ): Promise<{ secret: string; prefix: string }> {
    const secret = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
    const prefix = secret.slice(0, SHOWN_CHARS);
    await this.db
      .insert(apiKeys)
      .values({ ...key, prefix, tokenHash: hash(secret), lastUsedAt: null })
      .run();
    return { secret, prefix };
  }

  async find(token: string): Promise<StoredApiKey | null> {
    const row = await this.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.tokenHash, hash(token)))
      .get();
    return row ? toKey(row) : null;
  }

  /** Newest first. */
  async list(): Promise<StoredApiKey[]> {
    const rows = await this.db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt)).all();
    return rows.map(toKey);
  }

  /** Whether there was such a key. */
  async delete(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(apiKeys)
      .where(eq(apiKeys.id, id))
      .returning({ id: apiKeys.id })
      .all();
    return deleted.length > 0;
  }

  /** Records a use at `at`, unless one was recorded after `since` (so most uses write nothing). */
  async touch(id: string, at: number, since: number): Promise<void> {
    await this.db
      .update(apiKeys)
      .set({ lastUsedAt: at })
      .where(and(eq(apiKeys.id, id), or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, since))))
      .run();
  }
}

function toKey(row: ApiKeyRow): StoredApiKey {
  const { tokenHash: _hash, ...key } = row;
  return key;
}
