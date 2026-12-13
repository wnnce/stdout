/**
 * The site's environment, read and validated in one place. Build-time code and
 * `astro.config.ts` take their settings from `siteEnv()`; nothing else reads `process.env`.
 */
import { resolve } from "node:path";
import { MIN_PASSWORD_LENGTH } from "@blog/crypto";
import { z } from "zod";

const passwordsSchema = z.record(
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
  const parsed = passwordsSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` (group "${String(issue.path[0])}")` : "";
    throw new Error(
      `ENCRYPTION_GROUPS must be {"group": ["password", ...]}: ${issue?.message ?? "invalid"}${where}`,
    );
  }
  return parsed.data;
}

const schema = z.object({
  /**
   * The content repository's root, the directory that holds `content/`. Relative paths start at
   * this repository's root; defaults to the examples.
   */
  CONTENT_ROOT: z.string().optional(),
  /** The site's public origin (canonical links, sitemap, feed); the deploy action sets it. */
  SITE_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:4321"),
  /** `{"group": ["password", ...]}`, a GitHub Actions secret in CI. */
  ENCRYPTION_GROUPS: z.string().optional(),
  /** "1" only in the `dev` script: groups without a password use the dev password. */
  BLOG_DEV_PASSWORDS: z.enum(["0", "1"]).default("0"),
  HOST: z.string().default("localhost"),
  PORT: z.coerce.number().int().positive().default(4321),
  /** Extra names for the dev server, e.g. a Tailscale MagicDNS name: "host,host.tailnet.ts.net". */
  ALLOWED_HOSTS: z.string().default(""),
  /** Where rendered OG cards are kept between builds (CI restores it with actions/cache). */
  OG_CACHE_DIR: z.string().optional(),
  /** The site's Cloudflare Web Analytics token; without it no analytics script is loaded. */
  SITE_ANALYTICS_TOKEN: z.string().optional(),
  /**
   * Whether the content repository is private, as the deploy action knows it from the event;
   * unset (or empty, for an event without a repository) when unknown.
   */
  CONTENT_REPOSITORY_PRIVATE: z.enum(["true", "false", ""]).optional(),
});

export interface SiteEnv {
  readonly contentRoot: string;
  /** Origin without a trailing slash, e.g. https://blog.example.com */
  readonly siteUrl: string;
  readonly passwords: Readonly<Record<string, readonly string[]>>;
  readonly devPasswords: boolean;
  readonly host: string;
  readonly port: number;
  readonly allowedHosts: readonly string[];
  readonly ogCacheDir: string;
  readonly analyticsToken: string | null;
  /** The content repository is public: private posts in it would be readable by anyone. */
  readonly publicRepository: boolean;
}

/** Parses an environment; `cwd` is where the site runs (`apps/site`). */
export function parseSiteEnv(
  source: Record<string, string | undefined>,
  cwd: string = process.cwd(),
): SiteEnv {
  const env = schema.parse(source);
  return {
    contentRoot: resolve(cwd, "../..", env.CONTENT_ROOT ?? "examples"),
    siteUrl: new URL(env.SITE_URL).origin,
    passwords: parsePasswords(env.ENCRYPTION_GROUPS),
    devPasswords: env.BLOG_DEV_PASSWORDS === "1",
    host: env.HOST,
    port: env.PORT,
    allowedHosts: env.ALLOWED_HOSTS.split(",")
      .map((name) => name.trim())
      .filter(Boolean),
    ogCacheDir: env.OG_CACHE_DIR ?? resolve(cwd, "node_modules/.cache/og"),
    analyticsToken: env.SITE_ANALYTICS_TOKEN?.trim() || null,
    publicRepository: env.CONTENT_REPOSITORY_PRIVATE === "false",
  };
}

let current: SiteEnv | undefined;

/** This process's environment, parsed on first use. */
export function siteEnv(): SiteEnv {
  current ??= parseSiteEnv(process.env);
  return current;
}
