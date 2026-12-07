import { describe, expect, test } from "bun:test";
import { plan } from "./plan";
import { siteConfig, studioConfig } from "./wrangler";

const values = {
  CLOUDFLARE_API_TOKEN: "cf-secret-token",
  CLOUDFLARE_ACCOUNT_ID: "acct",
  STUDIO_OAUTH_CLIENT_ID: "client-id-secret",
  STUDIO_OAUTH_CLIENT_SECRET: "client-secret-value",
  STUDIO_CONTENT_TOKEN: "github_pat_secret",
  S3_ENDPOINT: "https://s3.test",
  S3_BUCKET: "blog",
  MEDIA_BASE_URL: "https://img.test",
  S3_ACCESS_KEY_ID: "s3-id-secret",
  S3_SECRET_ACCESS_KEY: "s3-key-secret",
};
const base = { repository: "me/blog", ownerId: "42", ownerType: "User", branch: "main" };

describe("wrangler configurations", () => {
  test("workers.dev without a domain; a custom domain route with one", () => {
    const onWorkersDev = siteConfig(plan({ ...base, values, subdomain: "me" }).site);
    expect(onWorkersDev).toMatchObject({
      name: "blog-site",
      workers_dev: true,
      preview_urls: false,
    });
    expect(onWorkersDev).not.toHaveProperty("routes");

    const studio = plan({
      ...base,
      values: { ...values, STUDIO_DOMAIN: "s.example.com" },
      subdomain: "me",
    }).studio;
    if (!studio) throw new Error("studio expected");
    expect(studioConfig(studio, "db-1")).toMatchObject({
      name: "blog-studio",
      workers_dev: false,
      routes: [{ pattern: "s.example.com", custom_domain: true }],
      keep_vars: false,
      d1_databases: [{ binding: "DB", database_name: "blog-studio", database_id: "db-1" }],
    });
  });

  test("no secret value ever lands in a configuration", () => {
    const current = plan({ ...base, values, subdomain: "me" });
    if (!current.studio) throw new Error("studio expected");
    const written = JSON.stringify([siteConfig(current.site), studioConfig(current.studio, "db")]);
    for (const value of Object.values(values).filter((v) => v.includes("secret"))) {
      expect(written).not.toContain(value);
    }
    expect(written).toContain("https://img.test");
  });
});
