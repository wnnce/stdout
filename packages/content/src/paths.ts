/** Where each kind of content lives, relative to the repository root. */
export const CONTENT_DIR = "content";

export const SITE_FILE = `${CONTENT_DIR}/site.json`;
export const FORMAT_FILE = `${CONTENT_DIR}/format.json`;
export const LINKS_FILE = `${CONTENT_DIR}/links.json`;
export const NOTICES_FILE = `${CONTENT_DIR}/notices.json`;
export const CATEGORIES_FILE = `${CONTENT_DIR}/categories.json`;
export const SERIES_FILE = `${CONTENT_DIR}/series.json`;
export const ABOUT_FILE = `${CONTENT_DIR}/pages/about.json`;
export const POSTS_DIR = `${CONTENT_DIR}/posts`;
export const NOTES_DIR = `${CONTENT_DIR}/notes`;

export function postFile(id: string): string {
  return `${POSTS_DIR}/${id}.json`;
}

/** Notes are filed by year and month of their creation in the site's time zone. */
export function noteFile(id: string, createdAt: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone,
  }).formatToParts(new Date(createdAt));
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  return `${NOTES_DIR}/${year}/${month}/${id}.json`;
}

/** Serializes content the same way everywhere, so diffs stay small. */
export function serialize(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}
