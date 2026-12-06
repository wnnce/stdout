import { HTML_LANG, type Locale } from "../i18n/messages";

export function formatDate(
  date: string,
  locale: Locale,
  timeZone: string,
  style: "long" | "short" | "month" | "time" = "long",
): string {
  const options: Record<typeof style, Intl.DateTimeFormatOptions> = {
    long: { year: "numeric", month: "long", day: "numeric" },
    short: { year: "numeric", month: "2-digit", day: "2-digit" },
    month: { year: "numeric", month: "long" },
    time: { hour: "2-digit", minute: "2-digit", hour12: false },
  };
  return new Intl.DateTimeFormat(HTML_LANG[locale], { ...options[style], timeZone }).format(
    new Date(date),
  );
}

/** `MM-DD` for list rows. */
export function monthDay(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { month: "2-digit", day: "2-digit", timeZone })
    .format(new Date(date))
    .replace("/", "-");
}
