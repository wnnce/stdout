import type { Post, Site } from "@blog/content";
import { HTML_LANG, LOCALES, type Locale } from "../i18n/messages";
import { basePath, localePath } from "../i18n/routing";
import { siteEnv } from "./env";

/** A site path as an absolute URL on the site's origin (`SITE_URL`). */
export function absolute(path: string, origin: string = siteEnv().siteUrl): string {
  return new URL(path, origin).href;
}

/** hreflang alternates for a page, including x-default (the default locale). */
export function alternates(
  path: string,
  origin: string = siteEnv().siteUrl,
): { hreflang: string; href: string }[] {
  const base = basePath(path);
  return [
    ...LOCALES.map((locale) => ({
      hreflang: HTML_LANG[locale],
      href: absolute(localePath(locale, base), origin),
    })),
    { hreflang: "x-default", href: absolute(base, origin) },
  ];
}

export function postJsonLd(
  site: Site,
  post: Post,
  locale: Locale,
  description: string,
  origin: string = siteEnv().siteUrl,
): string {
  const url = absolute(localePath(locale, `/posts/${post.slug}`), origin);
  const data = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: { "@type": "Person", name: site.author },
    mainEntityOfPage: url,
    url,
    keywords: post.tags.join(", "),
    inLanguage: HTML_LANG[locale],
    ...(post.cover ? { image: post.cover } : {}),
  };
  // Escape "<" so the JSON cannot close the script element.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
