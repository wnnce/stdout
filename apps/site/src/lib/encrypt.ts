/**
 * Build-time encryption of locked posts. Passwords come only from the `ENCRYPTION_GROUPS`
 * environment variable (a GitHub Actions secret in CI): `{"friends": ["password", ...]}`.
 * They are never part of the repository.
 */
import type { Site } from "@blog/content";
import {
  deriveGroupKey,
  type EncryptedPayload,
  encrypt,
  groupSalt,
  MIN_PASSWORD_LENGTH,
  PBKDF2_ITERATIONS,
} from "@blog/crypto";
import { z } from "zod";

/**
 * Used when a group has no password and `BLOG_DEV_PASSWORDS=1` is set (only the `dev` script
 * sets it). Deliberately not tied to `import.meta.env.DEV`, which follows NODE_ENV: a build run
 * with a stray NODE_ENV must fail, never encrypt with a known password.
 */
export const DEV_PASSWORD = "dev-password-only";

const groupsSchema = z.record(
  z.string(),
  z
    .array(
      z.string().min(MIN_PASSWORD_LENGTH, {
        message: `passwords need at least ${MIN_PASSWORD_LENGTH} characters`,
      }),
    )
    .min(1),
);

/** Group passwords from `ENCRYPTION_GROUPS`; throws when it is malformed or a password is weak. */
export function parsePasswords(raw: string | undefined): Record<string, string[]> {
  if (!raw) return {};
  const parsed = groupsSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` (group "${String(issue.path[0])}")` : "";
    throw new Error(
      `ENCRYPTION_GROUPS must be {"group": ["password", ...]}: ${issue?.message ?? "invalid"}${where}`,
    );
  }
  return parsed.data;
}

const keys = new Map<string, Promise<{ salt: string; keys: Uint8Array<ArrayBuffer>[] }>>();

function groupKeys(site: Site, group: string) {
  let entry = keys.get(group);
  if (!entry) {
    entry = (async () => {
      let passwords = parsePasswords(process.env.ENCRYPTION_GROUPS)[group];
      if (!passwords) {
        if (process.env.BLOG_DEV_PASSWORDS !== "1") {
          throw new Error(
            `No password for encryption group "${group}". Set ENCRYPTION_GROUPS, e.g. {"${group}": ["..."]}.`,
          );
        }
        console.warn(`[encrypt] group "${group}" has no password; using "${DEV_PASSWORD}" in dev`);
        passwords = [DEV_PASSWORD];
      }
      const salt = await groupSalt(site.url, group);
      return {
        salt,
        keys: await Promise.all(passwords.map((p) => deriveGroupKey(p, salt, PBKDF2_ITERATIONS))),
      };
    })();
    keys.set(group, entry);
  }
  return entry;
}

/** What an unlocked page receives. */
export interface LockedBody {
  html: string;
  toc: { id: string; level: number; text: string }[];
  wordCount: number;
  readingMinutes: number;
}

export async function lock(site: Site, group: string, body: LockedBody): Promise<EncryptedPayload> {
  const { salt, keys: groupKeysList } = await groupKeys(site, group);
  return encrypt(JSON.stringify(body), { group, salt, groupKeys: groupKeysList });
}
