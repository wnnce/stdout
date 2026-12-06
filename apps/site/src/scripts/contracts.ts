/**
 * Data the build hands to browser scripts. The build (layouts, `lib/`) and the scripts both
 * import these types, so a change on one side fails the type check on the other.
 */

/** What a locked post decrypts to: everything the page shows only after unlocking. */
export interface LockedBody {
  readonly html: string;
  /** The table of contents, rendered like `Toc.astro`; empty when there is none. */
  readonly tocHtml: string;
  readonly wordCount: number;
  readonly readingMinutes: number;
}

/** The site's themes, written to `window.__theme` by the layout before the first paint. */
export interface ThemeConfig {
  readonly mode: "single" | "select" | "light-dark-auto";
  /** The default theme id. */
  readonly fallback: string;
  readonly ids: readonly string[];
  readonly types: Readonly<Record<string, "light" | "dark">>;
  /** `light-dark-auto`: the theme for each system preference. */
  readonly light: string;
  readonly dark: string;
}
