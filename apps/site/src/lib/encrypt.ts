/**
 * Build-time encryption of locked posts. Passwords come only from the `ENCRYPTION_GROUPS`
 * environment variable (a GitHub Actions secret in CI), read by `siteEnv()`. They are never part
 * of the repository.
 */
import {
  deriveGroupKey,
  type EncryptedPayload,
  encrypt,
  groupSalt,
  PBKDF2_ITERATIONS,
} from "@blog/crypto";
import type { LockedBody } from "../scripts/contracts";
import { siteEnv } from "./env";

/**
 * Used when a group has no password and `BLOG_DEV_PASSWORDS=1` is set (only the `dev` script
 * sets it). Deliberately not tied to `import.meta.env.DEV`, which follows NODE_ENV: a build run
 * with a stray NODE_ENV must fail, never encrypt with a known password.
 */
export const DEV_PASSWORD = "dev-password-only";

const keys = new Map<string, Promise<{ salt: string; keys: Uint8Array<ArrayBuffer>[] }>>();

function groupKeys(group: string) {
  let entry = keys.get(group);
  if (!entry) {
    entry = (async () => {
      let passwords = siteEnv().passwords[group];
      if (!passwords) {
        if (!siteEnv().devPasswords) {
          throw new Error(
            `No password for encryption group "${group}". Set ENCRYPTION_GROUPS, e.g. {"${group}": ["..."]}.`,
          );
        }
        console.warn(`[encrypt] group "${group}" has no password; using "${DEV_PASSWORD}" in dev`);
        passwords = [DEV_PASSWORD];
      }
      // Bound to the site's origin: the same password gives other keys on another site.
      const salt = await groupSalt(siteEnv().siteUrl, group);
      return {
        salt,
        keys: await Promise.all(passwords.map((p) => deriveGroupKey(p, salt, PBKDF2_ITERATIONS))),
      };
    })();
    keys.set(group, entry);
  }
  return entry;
}

export async function lock(group: string, body: LockedBody): Promise<EncryptedPayload> {
  const { salt, keys: groupKeysList } = await groupKeys(group);
  return encrypt(JSON.stringify(body), { group, salt, groupKeys: groupKeysList });
}
