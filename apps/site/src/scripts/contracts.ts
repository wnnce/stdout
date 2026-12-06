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

/** The ids of the two themes, written to `window.__theme` by the layout before the first paint. */
export interface ThemeConfig {
  readonly light: string;
  readonly dark: string;
}
