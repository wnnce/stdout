import { describe, expect, test } from "bun:test";
import { instanceName, type PlanInput, plan } from "./plan";

const CLOUDFLARE = { CLOUDFLARE_API_TOKEN: "cf-token", CLOUDFLARE_ACCOUNT_ID: "acct" };
const STUDIO = {
  STUDIO_OAUTH_CLIENT_ID: "client",
  STUDIO_OAUTH_CLIENT_SECRET: "secret",
  STUDIO_CONTENT_TOKEN: "github_pat_x",
};
const MEDIA = {
  S3_ENDPOINT: "https://s3.test",
  S3_BUCKET: "blog",
  MEDIA_BASE_URL: "https://img.test",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "key",
};

const input = (values: Record<string, string>, extra: Partial<PlanInput> = {}): PlanInput => ({
  values,
  repository: "me/My_Blog",
  ownerId: "42",
  ownerType: "User",
  branch: "main",
  subdomain: "me",
  ...extra,
});

describe("plan", () => {
  test("only Cloudflare: the site on workers.dev, the studio's missing secrets listed", () => {
    const result = plan(input(CLOUDFLARE));
    expect(result.problems).toEqual([]);
    expect(result.site).toEqual({
      worker: "my-blog-site",
      domain: null,
      url: "https://my-blog-site.me.workers.dev",
    });
    expect(result.studio).toBeNull();
    expect(result.studioMissing).toEqual([
      "STUDIO_OAUTH_CLIENT_ID",
      "STUDIO_OAUTH_CLIENT_SECRET",
      "STUDIO_CONTENT_TOKEN",
    ]);
    // The OAuth App needs the address before the studio exists.
    expect(result.studioUrl).toBe("https://my-blog-studio.me.workers.dev");
    expect(result.encryption).toBe(false);
    expect(result.analyticsToken).toBeNull();
    expect(plan(input({ ...CLOUDFLARE, SITE_ANALYTICS_TOKEN: " t0ken " })).analyticsToken).toBe(
      "t0ken",
    );
  });

  test("without Cloudflare nothing is deployed", () => {
    expect(plan(input({ CLOUDFLARE_ACCOUNT_ID: "acct" })).problems).toEqual([
      "缺少部署必需的 CLOUDFLARE_API_TOKEN",
    ]);
  });

  test("the studio: everything derived, secrets by name only", () => {
    const studio = plan(input({ ...CLOUDFLARE, ...STUDIO, LOG_LEVEL: "debug" })).studio;
    expect(studio).toEqual({
      worker: "my-blog-studio",
      database: "my-blog-studio",
      domain: null,
      url: "https://my-blog-studio.me.workers.dev",
      callbackUrl: "https://my-blog-studio.me.workers.dev/api/auth/callback",
      vars: {
        STUDIO_AUTH: "github",
        STUDIO_PUBLIC_URL: "https://my-blog-studio.me.workers.dev",
        STUDIO_GITHUB_USER_ID: "42",
        CONTENT_REPO: "me/My_Blog",
        CONTENT_BRANCH: "main",
        SITE_URL: "https://my-blog-site.me.workers.dev",
        LOG_LEVEL: "debug",
      },
      secrets: ["STUDIO_OAUTH_CLIENT_ID", "STUDIO_OAUTH_CLIENT_SECRET", "STUDIO_CONTENT_TOKEN"],
    });
    expect(JSON.stringify(studio)).not.toContain("github_pat_x");
  });

  test("part of the studio's secrets: not deployed, the rest listed", () => {
    const result = plan(input({ ...CLOUDFLARE, STUDIO_CONTENT_TOKEN: "t" }));
    expect(result.studio).toBeNull();
    expect(result.studioMissing).toEqual(["STUDIO_OAUTH_CLIENT_ID", "STUDIO_OAUTH_CLIENT_SECRET"]);
  });

  test("an organization's repository must name the account allowed in", () => {
    const org = input({ ...CLOUDFLARE, ...STUDIO }, { ownerType: "Organization" });
    expect(plan(org).problems).toHaveLength(1);
    const named = { ...org, values: { ...org.values, STUDIO_GITHUB_USER_ID: "7" } };
    expect(plan(named).studio?.vars.STUDIO_GITHUB_USER_ID).toBe("7");
  });

  test("custom domains replace workers.dev, which then is not needed", () => {
    const result = plan(
      input(
        {
          ...CLOUDFLARE,
          ...STUDIO,
          SITE_DOMAIN: "Blog.Example.com",
          STUDIO_DOMAIN: "studio.example.com",
        },
        { subdomain: null },
      ),
    );
    expect(result.problems).toEqual([]);
    expect(result.site).toMatchObject({
      domain: "blog.example.com",
      url: "https://blog.example.com",
    });
    expect(result.studio?.vars).toMatchObject({
      STUDIO_PUBLIC_URL: "https://studio.example.com",
      SITE_URL: "https://blog.example.com",
    });
    expect(
      plan(input({ ...CLOUDFLARE, SITE_DOMAIN: "https://blog.example.com/" })).problems,
    ).toEqual(["SITE_DOMAIN 应该只是域名，比如 blog.example.com，不带 https:// 和路径"]);
  });

  test("no workers.dev subdomain and no domain: a problem saying how to fix it", () => {
    const [problem] = plan(input(CLOUDFLARE, { subdomain: null })).problems;
    expect(problem).toContain("workers.dev 子域名");
    expect(problem).toContain("SITE_DOMAIN");
  });

  test("image uploads go to the studio only when complete", () => {
    const full = plan(input({ ...CLOUDFLARE, ...STUDIO, ...MEDIA, S3_PREFIX: "img" }));
    expect(full.mediaMissing).toEqual([]);
    expect(full.studio?.vars).toMatchObject({
      S3_ENDPOINT: "https://s3.test",
      S3_BUCKET: "blog",
      MEDIA_BASE_URL: "https://img.test",
      S3_PREFIX: "img",
    });
    expect(full.studio?.secrets).toContain("S3_SECRET_ACCESS_KEY");

    const partial = plan(input({ ...CLOUDFLARE, ...STUDIO, S3_BUCKET: "blog" }));
    expect(partial.mediaMissing).toContain("S3_ENDPOINT");
    expect(partial.studio?.vars).not.toHaveProperty("S3_BUCKET");
    expect(partial.studio?.secrets).not.toContain("S3_ACCESS_KEY_ID");
  });

  test("instance names: INSTANCE_NAME first, made safe for Worker names", () => {
    expect(instanceName({}, "me/My_Blog.content")).toBe("my-blog-content");
    expect(instanceName({ INSTANCE_NAME: "astro-blog" }, "me/x")).toBe("astro-blog");
    expect(plan(input({ ...CLOUDFLARE, INSTANCE_NAME: "___" })).problems[0]).toContain(
      "INSTANCE_NAME",
    );
    expect(plan(input({ ...CLOUDFLARE, INSTANCE_NAME: "a".repeat(49) })).problems[0]).toContain(
      "最长 48",
    );
  });
});
