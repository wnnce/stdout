const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/**
 * A random lowercase base-36 id, used as primary key and default URL slug. Twelve characters give
 * about 62 bits of randomness. Uses Web Crypto, so it runs in Node, Bun and edge runtimes alike.
 */
export function newId(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let id = "";
  for (const byte of bytes) {
    // Modulo makes the first four characters slightly more likely; that does not matter for ids.
    id += ALPHABET[byte % ALPHABET.length];
  }
  return id;
}
