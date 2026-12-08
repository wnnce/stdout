/**
 * API keys (Design 06): the author creates them for scripts and agents, each with a name, an
 * access level and an expiry. The key is returned once, at creation; afterwards only its prefix.
 */
import { newId } from "@blog/content";
import type { AccessLevel, Caller } from "../domain/access";
import type { Clock } from "../domain/clock";
import { ErrorCode, NotFoundError, UnauthorizedError, ValidationError } from "../domain/errors";
import type { ApiKeys, StoredApiKey } from "../platform/api-keys";
import type { Logger } from "../platform/logger";

const DAY_MS = 24 * 60 * 60 * 1000;
/** A key lives this long when its creator says nothing else. */
export const API_KEY_DEFAULT_MS = 90 * DAY_MS;
/** Uses of a key are recorded at most this often, so most requests write nothing. */
export const API_KEY_TOUCH_MS = 60 * 60 * 1000;
export const API_KEY_NAME_MAX = 60;

export interface ApiKeyInfo {
  readonly id: string;
  readonly name: string;
  readonly access: AccessLevel;
  /** The key's first characters, as shown in the list. */
  readonly prefix: string;
  readonly createdAt: string;
  /** Null: never expires. */
  readonly expiresAt: string | null;
  readonly lastUsedAt: string | null;
  readonly expired: boolean;
}

export interface NewApiKey {
  readonly name: string;
  readonly access: AccessLevel;
  /** When it stops working (ISO date-time); null: never; absent: in 90 days. */
  readonly expiresAt?: string | null | undefined;
}

export interface ApiKeyServiceDeps {
  readonly keys: ApiKeys;
  readonly now: Clock;
  readonly logger: Logger;
}

export class ApiKeyService {
  constructor(private readonly deps: ApiKeyServiceDeps) {}

  /** A new key: its details, and the key itself, which is never shown again. */
  async create(input: NewApiKey): Promise<{ key: ApiKeyInfo; secret: string }> {
    const name = input.name.trim();
    if (!name) throw new ValidationError("请给 API Key 起个名字");
    if (name.length > API_KEY_NAME_MAX) {
      throw new ValidationError(`名字不能超过 ${API_KEY_NAME_MAX} 个字`);
    }
    const now = this.deps.now().getTime();
    const expiresAt = this.expiry(input.expiresAt, now);
    const stored = { id: newId(), name, access: input.access, createdAt: now, expiresAt };
    const { secret, prefix } = await this.deps.keys.create(stored);
    this.deps.logger.info("api key created", { id: stored.id, name, access: input.access });
    return { key: this.info({ ...stored, prefix, lastUsedAt: null }, now), secret };
  }

  async list(): Promise<ApiKeyInfo[]> {
    const now = this.deps.now().getTime();
    return (await this.deps.keys.list()).map((key) => this.info(key, now));
  }

  async revoke(id: string): Promise<void> {
    if (!(await this.deps.keys.delete(id))) {
      throw new NotFoundError("没有这个 API Key", ErrorCode.API_KEY_NOT_FOUND);
    }
    this.deps.logger.info("api key revoked", { id });
  }

  /** The caller a key stands for; an unknown or expired key is refused. */
  async verify(secret: string): Promise<Caller> {
    const key = await this.deps.keys.find(secret);
    if (!key) throw new UnauthorizedError("API Key 无效或已撤销", ErrorCode.INVALID_API_KEY);
    const now = this.deps.now().getTime();
    if (key.expiresAt !== null && key.expiresAt <= now) {
      throw new UnauthorizedError(`API Key“${key.name}”已过期`, ErrorCode.API_KEY_EXPIRED);
    }
    // Checked here so a recently used key costs one read; touch's own guard covers races.
    const since = now - API_KEY_TOUCH_MS;
    if (key.lastUsedAt === null || key.lastUsedAt < since) {
      await this.deps.keys.touch(key.id, now, since);
    }
    return { kind: "key", keyId: key.id, name: key.name, access: key.access };
  }

  private expiry(value: string | null | undefined, now: number): number | null {
    if (value === null) return null;
    if (value === undefined) return now + API_KEY_DEFAULT_MS;
    const at = Date.parse(value);
    if (Number.isNaN(at)) throw new ValidationError("过期时间格式无效");
    if (at <= now) throw new ValidationError("过期时间必须在将来");
    return at;
  }

  private info(key: StoredApiKey, now: number): ApiKeyInfo {
    const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
    return {
      id: key.id,
      name: key.name,
      access: key.access,
      prefix: key.prefix,
      createdAt: new Date(key.createdAt).toISOString(),
      expiresAt: iso(key.expiresAt),
      lastUsedAt: iso(key.lastUsedAt),
      expired: key.expiresAt !== null && key.expiresAt <= now,
    };
  }
}
