import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Unpublished work. Published content lives in git; a draft is the editor's copy of one
 * content file plus the blob sha it was based on, so publishing can detect a file that changed
 * elsewhere in the meantime.
 */
export const drafts = sqliteTable("drafts", {
  /** `post:<id>` or `about`. */
  key: text("key").primaryKey(),
  /** JSON: the full post (or page) as it would be written. */
  data: text("data").notNull(),
  /** Blob sha of the file the draft started from; null for something never published. */
  baseSha: text("base_sha"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type DraftRow = typeof drafts.$inferSelect;

/**
 * Summaries of published content files keyed by path, valid while the blob sha matches. Lists
 * read each file once per version instead of on every request (one GitHub API call per file).
 * A pure cache: deleting the table only makes the next listing slower.
 */
export const contentIndex = sqliteTable("content_index", {
  path: text("path").primaryKey(),
  sha: text("sha").notNull(),
  /** JSON: the summary for this kind of file. */
  data: text("data").notNull(),
});

/**
 * Login sessions (STUDIO_AUTH=github). Only a hash of each token is stored: the database alone
 * does not let anyone in. `expiresAt` slides with use, up to 90 days after `createdAt`.
 */
export const sessions = sqliteTable("sessions", {
  /** SHA-256 of the session token, hex. */
  tokenHash: text("token_hash").primaryKey(),
  githubId: integer("github_id").notNull(),
  login: text("login").notNull(),
  createdAt: integer("created_at").notNull(),
  renewedAt: integer("renewed_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export type SessionRow = typeof sessions.$inferSelect;
