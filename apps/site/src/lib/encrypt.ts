/**
 * Build-time encryption of locked posts. Passwords come only from the `ENCRYPTION_GROUPS`
 * environment variable (a GitHub Actions secret in CI), read by `siteEnv()`. They are never part
 * of the repository.
 */
import type { Site } from "@blog/content";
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

function groupKeys(site: Site, group: string) {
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

export async function lock(site: Site, group: string, body: LockedBody): Promise<EncryptedPayload> {
  const { salt, keys: groupKeysList } = await groupKeys(site, group);
  return encrypt(JSON.stringify(body), { group, salt, groupKeys: groupKeysList });
}
