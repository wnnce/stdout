import { resolve } from "node:path";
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

    /** Where content is read from and published to. */
    CONTENT_STORE: z.enum(["github", "local"]).default("local"),
    /** local: the repository root that holds `content/`; commits with git when it is a repo. */
    LOCAL_ROOT: z.string().default(resolve(import.meta.dir, "../../../../..")),
    LOCAL_GIT_COMMIT: z.enum(["0", "1"]).default("0"),
    /** github: a fine-grained token with Contents (and Actions read) on this one repository. */
    GITHUB_TOKEN: z.string().optional(),
    GITHUB_REPO: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/)
      .optional(),
    GITHUB_BRANCH: z.string().default("main"),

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
  })
  .superRefine((env, ctx) => {
    if (env.CONTENT_STORE === "github" && (!env.GITHUB_TOKEN || !env.GITHUB_REPO)) {
      ctx.addIssue({
        code: "custom",
        message: "CONTENT_STORE=github needs GITHUB_TOKEN and GITHUB_REPO",
      });
    }
  });

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  return schema.parse(source);
}
