/**
 * Encrypted posts. The build encrypts each post's rendered HTML with a random content key
 * (AES-256-GCM) and wraps that key once per group password. A group password turns into a
 * group key with PBKDF2-SHA256; the salt depends only on the site and the group, so one
 * unlock gives a key that opens every post of that group, and the browser can remember the key
 * instead of the password. Uses Web Crypto only: the same code runs in Bun and in the browser.
 */

export const PBKDF2_ITERATIONS = 600_000;

export interface Slot {
  iv: string;
  wrapped: string;
}

export interface EncryptedPayload {
  v: 1;
  group: string;
  kdf: { name: "PBKDF2-SHA256"; iterations: number; salt: string };
  slots: Slot[];
  iv: string;
  ciphertext: string;
}

// --- base64 without Buffer -------------------------------------------------------------------

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function random(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(new ArrayBuffer(length)));
}

// --- keys --------------------------------------------------------------------------------------

/**
 * The public salt of a group: stable across builds and posts, different per site and group.
 * The prefix is the project's former name, kept on purpose: changing it changes every group key,
 * so every reader's remembered key would stop working.
 */
export async function groupSalt(site: string, group: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`astro-blog:${site}:${group}`),
  );
  return toBase64(new Uint8Array(digest).slice(0, 16));
}

/** Derives the 32-byte group key from a password. Slow on purpose. */
export async function deriveGroupKey(
  password: string,
  salt: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<Uint8Array<ArrayBuffer>> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password.normalize("NFC")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(salt), iterations },
    material,
    256,
  );
  return new Uint8Array(bits);
}

function aesKey(raw: Uint8Array<ArrayBuffer>, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, usages);
}

// --- encrypt / decrypt -----------------------------------------------------------------------

/**
 * Encrypts `plaintext` so that any of `groupKeys` (one per accepted password, all derived with
 * the same salt and iterations) can open it.
 */
export async function encrypt(
  plaintext: string,
  options: {
    group: string;
    salt: string;
    groupKeys: Uint8Array<ArrayBuffer>[];
    iterations?: number;
  },
): Promise<EncryptedPayload> {
  if (options.groupKeys.length === 0) throw new Error("encrypt: no group keys");
  const contentKey = random(32);
  const iv = random(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(contentKey, ["encrypt"]),
    new TextEncoder().encode(plaintext),
  );
  const slots: Slot[] = [];
  for (const groupKey of options.groupKeys) {
    const slotIv = random(12);
    const wrapped = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: slotIv },
      await aesKey(groupKey, ["encrypt"]),
      contentKey,
    );
    slots.push({ iv: toBase64(slotIv), wrapped: toBase64(new Uint8Array(wrapped)) });
  }
  return {
    v: 1,
    group: options.group,
    kdf: {
      name: "PBKDF2-SHA256",
      iterations: options.iterations ?? PBKDF2_ITERATIONS,
      salt: options.salt,
    },
    slots,
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
  };
}

/** Opens a payload with a group key; null when the key fits no slot (wrong password). */
export async function decryptWithKey(
  payload: EncryptedPayload,
  groupKey: Uint8Array<ArrayBuffer>,
): Promise<string | null> {
  const key = await aesKey(groupKey, ["decrypt"]);
  for (const slot of payload.slots) {
    let contentKey: ArrayBuffer;
    try {
      contentKey = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromBase64(slot.iv) },
        key,
        fromBase64(slot.wrapped),
      );
    } catch {
      continue; // GCM authentication failed: not this slot.
    }
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(payload.iv) },
      await aesKey(new Uint8Array(contentKey), ["decrypt"]),
      fromBase64(payload.ciphertext),
    );
    return new TextDecoder().decode(plaintext);
  }
  return null;
}

/** Opens a payload with a password; returns the text and the group key to remember. */
export async function decryptWithPassword(
  payload: EncryptedPayload,
  password: string,
): Promise<{ plaintext: string; groupKey: Uint8Array<ArrayBuffer> } | null> {
  const groupKey = await deriveGroupKey(password, payload.kdf.salt, payload.kdf.iterations);
  const plaintext = await decryptWithKey(payload, groupKey);
  return plaintext === null ? null : { plaintext, groupKey };
}

/** Shortest group password: encrypted posts are public files, open to offline guessing. */
export const MIN_PASSWORD_LENGTH = 12;

export function isPayload(value: unknown): value is EncryptedPayload {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<EncryptedPayload>;
  return (
    p.v === 1 &&
    typeof p.group === "string" &&
    typeof p.iv === "string" &&
    typeof p.ciphertext === "string" &&
    Array.isArray(p.slots) &&
    typeof p.kdf?.salt === "string" &&
    typeof p.kdf.iterations === "number"
  );
}
