import { z } from "zod";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** Bind address: the machine's Tailscale IP in production. */
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().default(4322),
    /** Extra Host header values accepted besides HOST (e.g. the MagicDNS name), comma separated. */
    ALLOWED_HOSTS: z.string().default(""),
    DATABASE_PATH: z.string().default("./data/studio.db"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

    /** The site's public origin: links to posts in previews. The deploy action sets it. */
    SITE_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:4321"),

    /** Where content is read from and published to. */
    CONTENT_STORE: z.enum(["github", "local"]).default("local"),
    /**
     * local: the content repository's root, the directory that holds `content/`. Relative paths
     * start at this repository's root; defaults to the examples. Commits with git when it is a
     * repository and LOCAL_GIT_COMMIT=1.
     */
    CONTENT_ROOT: z.string().default("examples"),
    LOCAL_GIT_COMMIT: z.enum(["0", "1"]).default("0"),
    /** github: the content repository, `owner/name`, and its branch. */
    CONTENT_REPO: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/)
      .optional(),
    CONTENT_BRANCH: z.string().default("main"),
    /**
     * github: a fine-grained token with Contents read/write and Actions read on the content
     * repository only. (GitHub reserves the GITHUB_ prefix for secrets, hence the name.)
     */
    STUDIO_CONTENT_TOKEN: z.string().optional(),

    /** Standard S3: any compatible service (AWS, MinIO, R2, ...). */
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().default("auto"),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    /** Public base URL of the bucket's objects, e.g. https://img.example.com */
    MEDIA_BASE_URL: z.url().optional(),
    /** Path prefix inside the bucket. */
    S3_PREFIX: z.string().default("media"),

    /**
     * Login. "github": only the GitHub account STUDIO_GITHUB_USER_ID may use the studio. "off":
     * no login, for a trusted network only. Required in production, so it is always a choice.
     */
    STUDIO_AUTH: z.enum(["github", "off"]).optional(),
    /** The studio's public origin, e.g. https://studio.example.com; the OAuth callback is under it. */
    STUDIO_PUBLIC_URL: z.url({ protocol: /^https?$/ }).optional(),
    /** The numeric id of the one GitHub account allowed in (ids, unlike logins, never change). */
    STUDIO_GITHUB_USER_ID: z.coerce.number().int().positive().optional(),
    /** A GitHub OAuth App whose callback URL is STUDIO_PUBLIC_URL + /api/auth/callback. */
    STUDIO_OAUTH_CLIENT_ID: z.string().optional(),
    STUDIO_OAUTH_CLIENT_SECRET: z.string().optional(),
    /** GitHub's web and API origins (another value only for GitHub Enterprise or tests). */
    GITHUB_URL: z.url().default("https://github.com"),
    GITHUB_API_URL: z.url().default("https://api.github.com"),
  })
  .superRefine((env, ctx) => {
    if (env.CONTENT_STORE === "github" && (!env.STUDIO_CONTENT_TOKEN || !env.CONTENT_REPO)) {
      ctx.addIssue({
        code: "custom",
        message: "CONTENT_STORE=github needs STUDIO_CONTENT_TOKEN and CONTENT_REPO",
      });
    }
    if (env.NODE_ENV === "production" && !env.STUDIO_AUTH) {
      ctx.addIssue({
        code: "custom",
        message: "STUDIO_AUTH must be set in production: github, or off on a trusted network only",
      });
    }
    if (env.STUDIO_AUTH === "github") {
      const missing = (
        [
          "STUDIO_PUBLIC_URL",
          "STUDIO_GITHUB_USER_ID",
          "STUDIO_OAUTH_CLIENT_ID",
          "STUDIO_OAUTH_CLIENT_SECRET",
        ] as const
      ).filter((key) => !env[key]);
      if (missing.length > 0) {
        ctx.addIssue({ code: "custom", message: `STUDIO_AUTH=github needs ${missing.join(", ")}` });
      }
    }
  });

export type Env = z.infer<typeof schema>;

/**
 * The validated configuration. A problem throws an error naming each variable and what is wrong
 * with it, never its value (secrets are among them): a bare ZodError is all a Worker's log shows.
 */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = schema.safeParse(source);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => {
    const name = issue.path.join(".");
    return name ? `${name}: ${issue.message}` : issue.message;
  });
  throw new Error(`invalid configuration: ${problems.join("; ")}`);
}
