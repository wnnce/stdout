import { DEFAULT_LOCALE, LOCALES, type Locale } from "./messages";

/** Route param of `[...locale]`: undefined for the default locale, "en" otherwise. */
export type LocaleParam = string | undefined;

export function localeFromParam(param: LocaleParam): Locale {
  if (param === undefined) return DEFAULT_LOCALE;
  if ((LOCALES as readonly string[]).includes(param) && param !== DEFAULT_LOCALE) {
    return param as Locale;
  }
  throw new Error(`Unknown locale: ${param}`);
}

export function localeParam(locale: Locale): LocaleParam {
  return locale === DEFAULT_LOCALE ? undefined : locale;
}

/** `getStaticPaths` entries for every locale, merged with extra params and props. */
export function eachLocale(): { params: { locale: LocaleParam }; props: { locale: Locale } }[] {
  return LOCALES.map((locale) => ({ params: { locale: localeParam(locale) }, props: { locale } }));
}

/** A site path in a locale: `/posts/x` stays as is for zh and becomes `/en/posts/x` for en. */
export function localePath(locale: Locale, path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE) return clean;
  return clean === "/" ? `/${locale}` : `/${locale}${clean}`;
}

/** Strips the locale prefix from a path, giving the zh path. */
export function basePath(path: string): string {
  for (const locale of LOCALES) {
    if (locale === DEFAULT_LOCALE) continue;
    if (path === `/${locale}` || path === `/${locale}/`) return "/";
    if (path.startsWith(`/${locale}/`)) return path.slice(locale.length + 1);
  }
  return path;
}
