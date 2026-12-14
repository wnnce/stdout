/**
 * The content format version (Design 05). Instances pin or follow released versions of this
 * code, so content written by a newer version can meet an older one. Older content is always
 * read (fields have defaults; structural changes are upgraded on read), but newer content must
 * be refused: an older studio would drop the fields it does not know when it saves.
 *
 * Bump `CONTENT_FORMAT` with every change to the schemas in `schema.ts`, in at least a minor
 * release. The studio records the version in `content/format.json` when it publishes; a missing
 * file is version 0.
 */
import { z } from "zod";

/**
 * 1: posts and notes gained `editHistory`.
 * 2: posts gained `aliases`, `category`, `series` and `staleNotice`; `categories.json` and
 * `series.json` were added.
 * 3: table cells in documents gained `align`, and readers see stored column widths (Design 08).
 */
export const CONTENT_FORMAT = 3;

export const formatSchema = z.object({ format: z.number().int().nonnegative() });

/** Why content in `found` cannot be used by code that knows `supported`; null when it can. */
export function formatProblem(found: number, supported: number = CONTENT_FORMAT): string | null {
  if (found <= supported) return null;
  return `content format ${found} is newer than this version supports (${supported}): upgrade the blog's code`;
}
