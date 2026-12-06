import { en } from "./en";
import { zh } from "./zh";

type Widen<T> = { -readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** The shape every locale implements; `zh` is the reference. */
export type Messages = Widen<typeof zh>;

export const LOCALES = ["zh", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "zh";

/** BCP 47 tags for `<html lang>`, hreflang, dates and Giscus. */
export const HTML_LANG: Record<Locale, string> = { zh: "zh-CN", en: "en" };

export const MESSAGES: Record<Locale, Messages> = { zh, en };

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = {
  [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>>;
}[keyof T];
export type MessageKey = Paths<Messages>;

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function lookup(messages: Messages, key: string): string {
  let value: unknown = messages;
  for (const part of key.split(".")) value = (value as Record<string, unknown>)[part];
  if (typeof value !== "string") throw new Error(`Missing message: ${key}`);
  return value;
}

/** `t("post.readingTime", { minutes: 3 })` for one locale. */
export function translator(locale: Locale): Translate {
  return (key, values) =>
    lookup(MESSAGES[locale], key).replace(/\{(\w+)\}/g, (match, name: string) =>
      values && name in values ? String(values[name]) : match,
    );
}
