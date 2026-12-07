import { describe, expect, test } from "bun:test";
import { icpSchema, socialLinkSchema } from "./schema";
import { guessSocialIcon, SOCIAL_ICON_SPECS, SOCIAL_ICONS } from "./social";

describe("social links", () => {
  test("every declared icon has SVG path metadata", () => {
    for (const icon of SOCIAL_ICONS) {
      expect(SOCIAL_ICON_SPECS[icon].paths.length).toBeGreaterThan(0);
      expect(SOCIAL_ICON_SPECS[icon].name.length).toBeGreaterThan(0);
    }
  });

  test("accepts http(s) and mailto URLs and defaults the icon to link", () => {
    expect(socialLinkSchema.parse({ label: "GitHub", url: "https://github.com/a" })).toEqual({
      label: "GitHub",
      url: "https://github.com/a",
      icon: "link",
    });
    expect(
      socialLinkSchema.parse({ label: "Email", url: "mailto:me@example.com", icon: "email" }),
    ).toEqual({
      label: "Email",
      url: "mailto:me@example.com",
      icon: "email",
    });
  });

  test("rejects javascript URLs and malformed mailto links", () => {
    expect(
      socialLinkSchema.safeParse({ label: "XSS", url: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(socialLinkSchema.safeParse({ label: "Bad", url: "mailto:not-an-email" }).success).toBe(
      false,
    );
    expect(socialLinkSchema.safeParse({ label: "   ", url: "https://a.test" }).success).toBe(false);
  });

  test("guesses common platform icons from URLs", () => {
    expect(guessSocialIcon("https://github.com/user")).toBe("github");
    expect(guessSocialIcon("https://x.com/user")).toBe("x");
    expect(guessSocialIcon("mailto:me@example.com")).toBe("email");
    expect(guessSocialIcon("https://space.bilibili.com/123")).toBe("bilibili");
    expect(guessSocialIcon("https://t.me/channel")).toBe("telegram");
    expect(guessSocialIcon("https://example.com")).toBeNull();
  });

  test("validates optional ICP record with text and optional http(s) url", () => {
    expect(icpSchema.parse({ text: "京ICP备12345678号" })).toEqual({ text: "京ICP备12345678号" });
    expect(
      icpSchema.parse({ text: "京ICP备12345678号", url: "https://beian.miit.gov.cn/" }),
    ).toEqual({
      text: "京ICP备12345678号",
      url: "https://beian.miit.gov.cn/",
    });
    expect(icpSchema.safeParse({ text: "   " }).success).toBe(false);
    expect(icpSchema.safeParse({ text: "京ICP备12345678号", url: "javascript:void(0)" }).success).toBe(
      false,
    );
  });
});
