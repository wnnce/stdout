/**
 * What one run deploys, worked out from the settings alone (Design 05 §3.3): names, addresses,
 * which parts are enabled, and what each part still lacks. Pure, so every rule is testable;
 * `main.ts` does the I/O around it. Messages are for the author, in Chinese.
 */

/** Needed for any deploy. */
export const CLOUDFLARE_NAMES = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"] as const;
/** The studio is deployed only when all of these are set: a public studio needs its login. */
export const STUDIO_SECRETS = [
  "STUDIO_OAUTH_CLIENT_ID",
  "STUDIO_OAUTH_CLIENT_SECRET",
  "STUDIO_CONTENT_TOKEN",
] as const;
/** Image uploads need all of these (the bucket's objects publicly readable at MEDIA_BASE_URL). */
export const MEDIA_VARS = ["S3_ENDPOINT", "S3_BUCKET", "MEDIA_BASE_URL"] as const;
export const MEDIA_SECRETS = ["S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;
/** Passed to the studio when set. */
const STUDIO_OPTIONAL_VARS = ["S3_REGION", "S3_PREFIX", "LOG_LEVEL"] as const;

/** Worker names are at most 63 characters; the longest suffix is "-studio". */
const MAX_INSTANCE_LENGTH = 48;
const INSTANCE_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export interface PlanInput {
  readonly values: Readonly<Record<string, string>>;
  readonly repository: string;
  readonly ownerId: string;
  readonly ownerType: string;
  readonly branch: string;
  /** The account's `<name>.workers.dev` subdomain; null when it has none. */
  readonly subdomain: string | null;
}

export interface SitePlan {
  readonly worker: string;
  readonly domain: string | null;
  readonly url: string;
}

export interface StudioPlan {
  readonly worker: string;
  readonly database: string;
  readonly domain: string | null;
  readonly url: string;
  /** The OAuth App's "Authorization callback URL". */
  readonly callbackUrl: string;
  /** Plain variables on the Worker. */
  readonly vars: Readonly<Record<string, string>>;
  /** Secrets on the Worker, by name; their values stay in the settings. */
  readonly secrets: readonly string[];
}

export interface Plan {
  readonly instance: string;
  /** Anything here fails the run before it changes anything. */
  readonly problems: readonly string[];
  readonly site: SitePlan;
  /** Where the studio is, or would be once enabled: the OAuth App needs it first. */
  readonly studioUrl: string;
  /** Null: the studio is not deployed; `studioMissing` says why. */
  readonly studio: StudioPlan | null;
  readonly studioMissing: readonly string[];
  readonly mediaMissing: readonly string[];
  readonly encryption: boolean;
  /** `SITE_ANALYTICS_TOKEN`: the site loads Cloudflare Web Analytics with it; null: off. */
  readonly analyticsToken: string | null;
}

/** The OAuth App's "Authorization callback URL" for a studio at `studioUrl`. */
export function callbackUrl(studioUrl: string): string {
  return `${studioUrl}/api/auth/callback`;
}

/** The instance's name: `INSTANCE_NAME`, or the content repository's name, made name-safe. */
export function instanceName(values: PlanInput["values"], repository: string): string {
  const raw = values.INSTANCE_NAME ?? repository.split("/")[1] ?? "";
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function plan(input: PlanInput): Plan {
  const { values } = input;
  const problems: string[] = [];
  const has = (name: string) => Boolean(values[name]);

  const instance = instanceName(values, input.repository);
  if (!INSTANCE_PATTERN.test(instance) || instance.length > MAX_INSTANCE_LENGTH) {
    problems.push(
      `实例名 "${instance}" 不能用作 Worker 名字：只能有小写字母、数字和连字符，最长 ${MAX_INSTANCE_LENGTH} 个字符。请设置变量 INSTANCE_NAME`,
    );
  }

  const missingCloudflare = CLOUDFLARE_NAMES.filter((name) => !has(name));
  if (missingCloudflare.length > 0) {
    problems.push(`缺少部署必需的 ${missingCloudflare.join("、")}`);
  }

  const domain = (name: "SITE_DOMAIN" | "STUDIO_DOMAIN"): string | null => {
    const value = values[name]?.trim().toLowerCase();
    if (!value) return null;
    if (!DOMAIN_PATTERN.test(value)) {
      problems.push(`${name} 应该只是域名，比如 blog.example.com，不带 https:// 和路径`);
    }
    return value;
  };
  const address = (worker: string, custom: string | null): string => {
    if (custom) return `https://${custom}`;
    if (input.subdomain) return `https://${worker}.${input.subdomain}.workers.dev`;
    return `https://${worker}.<子域名>.workers.dev`;
  };

  const siteWorker = `${instance}-site`;
  const siteDomain = domain("SITE_DOMAIN");
  const studioDomain = domain("STUDIO_DOMAIN");
  const studioMissing = STUDIO_SECRETS.filter((name) => !has(name));
  const studioEnabled = studioMissing.length === 0;

  const needsSubdomain = !siteDomain || (studioEnabled && !studioDomain);
  if (needsSubdomain && !input.subdomain) {
    problems.push(
      "这个 Cloudflare 账户还没有 workers.dev 子域名：在 Cloudflare 后台的 Workers & Pages 里打开一次即可开通，或者设置 SITE_DOMAIN（和 STUDIO_DOMAIN）改用自己的域名",
    );
  }
  const site: SitePlan = {
    worker: siteWorker,
    domain: siteDomain,
    url: address(siteWorker, siteDomain),
  };

  const studioWorker = `${instance}-studio`;
  const studioUrl = address(studioWorker, studioDomain);
  const mediaMissing = [...MEDIA_VARS, ...MEDIA_SECRETS].filter((name) => !has(name));

  let studio: StudioPlan | null = null;
  if (studioEnabled) {
    const userId =
      values.STUDIO_GITHUB_USER_ID ?? (input.ownerType === "User" ? input.ownerId : "");
    if (!/^\d+$/.test(userId)) {
      problems.push(
        "内容仓库属于组织时，要用变量 STUDIO_GITHUB_USER_ID 指定允许登录 studio 的 GitHub 账号（数字 ID）",
      );
    }
    const vars: Record<string, string> = {
      STUDIO_AUTH: "github",
      STUDIO_PUBLIC_URL: studioUrl,
      STUDIO_GITHUB_USER_ID: userId,
      CONTENT_REPO: input.repository,
      CONTENT_BRANCH: input.branch,
      SITE_URL: site.url,
    };
    const secrets: string[] = [...STUDIO_SECRETS];
    if (mediaMissing.length === 0) {
      for (const name of MEDIA_VARS) vars[name] = values[name] ?? "";
      secrets.push(...MEDIA_SECRETS);
    }
    for (const name of STUDIO_OPTIONAL_VARS) {
      const value = values[name];
      if (value) vars[name] = value;
    }
    studio = {
      worker: studioWorker,
      database: `${instance}-studio`,
      domain: studioDomain,
      url: studioUrl,
      callbackUrl: callbackUrl(studioUrl),
      vars,
      secrets,
    };
  }

  return {
    instance,
    problems,
    site,
    studioUrl,
    studio,
    studioMissing,
    mediaMissing,
    encryption: has("ENCRYPTION_GROUPS"),
    analyticsToken: values.SITE_ANALYTICS_TOKEN?.trim() || null,
  };
}
