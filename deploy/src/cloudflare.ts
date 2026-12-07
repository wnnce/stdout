/**
 * The few Cloudflare API calls wrangler does not make for us: the account's workers.dev
 * subdomain (to know the addresses before deploying) and finding or creating the studio's D1
 * database (its id goes into the generated wrangler configuration, and migrations run before the
 * Worker is deployed).
 */

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const API = "https://api.cloudflare.com/client/v4";

interface Envelope<T> {
  readonly success: boolean;
  readonly errors?: readonly { readonly code: number; readonly message: string }[];
  readonly result: T;
}

export class CloudflareError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "CloudflareError";
  }
}

export class Cloudflare {
  constructor(
    private readonly token: string,
    private readonly accountId: string,
    // A wrapper, not `fetch` itself, so tests can pass a fake.
    private readonly fetcher: Fetch = (input, init) => fetch(input, init),
  ) {}

  /** The account's `<name>.workers.dev` subdomain, or null when it has not set one up. */
  async workersSubdomain(): Promise<string | null> {
    const response = await this.call<{ subdomain?: string } | null>("GET", "/workers/subdomain");
    if (response === null) return null;
    return response.subdomain || null;
  }

  /** The id of the D1 database `name`, created when it does not exist yet. */
  async ensureDatabase(name: string): Promise<{ readonly id: string; readonly created: boolean }> {
    const found =
      (await this.call<{ uuid: string; name: string }[]>(
        "GET",
        `/d1/database?name=${encodeURIComponent(name)}`,
      )) ?? [];
    const existing = found.find((database) => database.name === name);
    if (existing) return { id: existing.uuid, created: false };
    const created = await this.call<{ uuid: string }>("POST", "/d1/database", { name });
    if (!created?.uuid) throw new CloudflareError(500, `D1 database ${name} was not created`);
    return { id: created.uuid, created: true };
  }

  /** One account-scoped call; null on 404. Other failures throw with Cloudflare's messages. */
  private async call<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    const response = await this.fetcher(`${API}/accounts/${this.accountId}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.status === 404) return null;
    const envelope = (await response.json().catch(() => null)) as Envelope<T> | null;
    if (!response.ok || !envelope?.success) {
      const reasons = envelope?.errors?.map((e) => `${e.code} ${e.message}`).join("; ");
      throw new CloudflareError(
        response.status,
        `Cloudflare ${method} ${path} failed (${response.status})${reasons ? `: ${reasons}` : ""}`,
      );
    }
    return envelope.result;
  }
}
