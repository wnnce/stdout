import type { Post, Site } from "@blog/content";
import { HTML_LANG, LOCALES, type Locale } from "../i18n/messages";
import { basePath, localePath } from "../i18n/routing";

export function absolute(site: Site, path: string): string {
  return new URL(path, site.url).href;
}

/** hreflang alternates for a page, including x-default (the default locale). */
export function alternates(site: Site, path: string): { hreflang: string; href: string }[] {
  const base = basePath(path);
  return [
    ...LOCALES.map((locale) => ({
      hreflang: HTML_LANG[locale],
      href: absolute(site, localePath(locale, base)),
    })),
    { hreflang: "x-default", href: absolute(site, base) },
  ];
}

export function postJsonLd(site: Site, post: Post, locale: Locale, description: string): string {
  const url = absolute(site, localePath(locale, `/posts/${post.slug}`));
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
