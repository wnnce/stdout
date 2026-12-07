/**
 * What the deploy action is given, read from the step's environment in one place: the calling
 * repository's secrets and variables (`toJSON(secrets)`, `toJSON(vars)`), facts about that
 * repository from the GitHub context, and where things are on the runner. Nothing else in
 * `deploy/` reads `process.env`.
 */
import { z } from "zod";

const record = z
  .string()
  .default("{}")
  .transform((raw, ctx) => {
    const parsed = z.record(z.string(), z.unknown()).safeParse(JSON.parse(raw || "{}"));
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "must be a JSON object" });
      return z.NEVER;
    }
    // Only string values: `toJSON(secrets)` holds nothing else, and blanks count as unset.
    return Object.fromEntries(
      Object.entries(parsed.data).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "",
      ),
    );
  });

const schema = z.object({
  BLOG_SECRETS: record,
  BLOG_VARS: record,
  /** `owner/name` of the content repository (the caller). */
  GITHUB_REPOSITORY: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  GITHUB_REPOSITORY_OWNER_ID: z.string().default(""),
  /** `User` or `Organization`, from `github.event.repository.owner.type`. */
  BLOG_OWNER_TYPE: z.string().default(""),
  BLOG_DEFAULT_BRANCH: z.string().min(1).default("main"),
  BLOG_DRY_RUN: z.enum(["true", "false"]).default("false"),
  /** The content repository's checkout, the directory that holds `content/`. */
  BLOG_CONTENT_ROOT: z.string().min(1),
  /** This repository's code (the action's own directory). */
  GITHUB_ACTION_PATH: z.string().min(1),
  RUNNER_TEMP: z.string().min(1),
  GITHUB_STEP_SUMMARY: z.string().optional(),
  GITHUB_ENV: z.string().optional(),
  GITHUB_OUTPUT: z.string().optional(),
});

export interface Settings {
  /** Secrets and variables together; a name may be set in either. */
  readonly values: Readonly<Record<string, string>>;
  readonly repository: string;
  readonly ownerId: string;
  readonly ownerType: string;
  readonly branch: string;
  readonly dryRun: boolean;
  readonly contentRoot: string;
  readonly codeRoot: string;
  readonly tempDir: string;
  readonly summaryFile: string | null;
  readonly envFile: string | null;
  readonly outputFile: string | null;
}

/** Parses the step's environment. The error names each bad variable, never a value. */
export function readSettings(source: Record<string, string | undefined>): Settings {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`invalid action environment: ${problems.join("; ")}`);
  }
  const env = parsed.data;
  return {
    values: { ...env.BLOG_VARS, ...env.BLOG_SECRETS },
    repository: env.GITHUB_REPOSITORY,
    ownerId: env.GITHUB_REPOSITORY_OWNER_ID,
    ownerType: env.BLOG_OWNER_TYPE,
    branch: env.BLOG_DEFAULT_BRANCH,
    dryRun: env.BLOG_DRY_RUN === "true",
    contentRoot: env.BLOG_CONTENT_ROOT,
    codeRoot: env.GITHUB_ACTION_PATH,
    tempDir: env.RUNNER_TEMP,
    summaryFile: env.GITHUB_STEP_SUMMARY ?? null,
    envFile: env.GITHUB_ENV ?? null,
    outputFile: env.GITHUB_OUTPUT ?? null,
  };
}
