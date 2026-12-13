import { describe, expect, test } from "bun:test";
import { plan } from "./plan";
import { summary } from "./summary";

const base = {
  repository: "me/blog",
  ownerId: "42",
  ownerType: "User",
  branch: "main",
  subdomain: "me",
};
const CLOUDFLARE = { CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a" };
const STUDIO = {
  STUDIO_OAUTH_CLIENT_ID: "c",
  STUDIO_OAUTH_CLIENT_SECRET: "s",
  STUDIO_CONTENT_TOKEN: "p",
};

describe("summary", () => {
  test("problems stop the run and say where to set things", () => {
    const text = summary(plan({ ...base, values: {} }), { dryRun: false });
    expect(text).toContain("**没有部署**");
    expect(text).toContain("CLOUDFLARE_API_TOKEN");
    expect(text).toContain("Settings → Secrets and variables → Actions");
  });

  test("a site without a studio: the exact OAuth addresses to enable it", () => {
    const text = summary(plan({ ...base, values: CLOUDFLARE }), {
      dryRun: false,
      deployed: { site: true, studio: false },
    });
    expect(text).toContain("| 阅读端 | 已部署 | https://blog-site.me.workers.dev |");
    expect(text).toContain("未启用：缺少 `STUDIO_OAUTH_CLIENT_ID`");
    expect(text).toContain("https://blog-studio.me.workers.dev/api/auth/callback");
    expect(text).not.toContain("启用图片上传");
    expect(text).toContain("| 访问统计 | 未开启：在变量里设置 `SITE_ANALYTICS_TOKEN` 即可开启 | |");
    const tracked = summary(
      plan({ ...base, values: { ...CLOUDFLARE, SITE_ANALYTICS_TOKEN: "x" } }),
      {
        dryRun: false,
      },
    );
    expect(tracked).toContain("| 访问统计 | 已开启（Cloudflare Web Analytics） | |");
  });

  test("a deployed studio: its callback, the media hint, and a token that cannot reach", () => {
    const text = summary(plan({ ...base, values: { ...CLOUDFLARE, ...STUDIO } }), {
      dryRun: false,
      deployed: { site: true, studio: true },
      tokenReaches: false,
    });
    expect(text).toContain("| studio | 已部署 | https://blog-studio.me.workers.dev |");
    expect(text).toContain("回调地址应为 `https://blog-studio.me.workers.dev/api/auth/callback`");
    expect(text).toContain("`STUDIO_CONTENT_TOKEN` 访问不了本仓库");
    expect(text).toContain("启用图片上传");
  });

  test("a failed studio deploy shows as failed", () => {
    const text = summary(plan({ ...base, values: { ...CLOUDFLARE, ...STUDIO } }), {
      dryRun: false,
      deployed: { site: true, studio: false },
    });
    expect(text).toContain("| studio | 失败 |");
  });
});
