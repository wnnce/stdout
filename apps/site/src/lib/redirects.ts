/**
 * The `_redirects` file Cloudflare serves the site with: a renamed post keeps its old slugs
 * (`aliases`), and each one, in every locale, moves permanently to the post's current address.
 */
import type { Post } from "@blog/content";
import { LOCALES } from "../i18n/messages";
import { localePath } from "../i18n/routing";

export function redirectsFile(posts: readonly Post[]): string {
  const rules = posts.flatMap((post) =>
    post.aliases.flatMap((alias) =>
      LOCALES.map(
        (locale) =>
          `${localePath(locale, `/posts/${alias}`)} ${localePath(locale, `/posts/${post.slug}`)} 301`,
      ),
    ),
  );
  return rules.map((rule) => `${rule}\n`).join("");
}
