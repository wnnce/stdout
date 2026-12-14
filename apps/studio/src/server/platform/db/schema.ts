import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { AccessLevel } from "../../domain/access";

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
  /**
   * JSON: what listings show of the draft (a post's title, slug, tags…), written with `data` so
   * a listing never reads the documents. Null for drafts that are not listed (the about page).
   */
  summary: text("summary"),
  /** Blob sha of the file the draft started from; null for something never published. */
  baseSha: text("base_sha"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type DraftRow = typeof drafts.$inferSelect;

/**
 * The category of each post that exists only as a draft (Design 07). A published post keeps its
 * category in its file; categories are not part of drafts, so moving a post never touches an
 * editor's copy.
 */
export const postCategories = sqliteTable("post_categories", {
  postId: text("post_id").primaryKey(),
  categoryId: text("category_id").notNull(),
});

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

/**
 * API keys (Design 06): for scripts and agents, over REST and MCP. Like sessions, only a hash of
 * each key is stored; the key itself is shown to the author once, when it is created.
 */
export const apiKeys = sqliteTable("api_keys", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  access: text("access").$type<AccessLevel>().notNull(),
  /** The key's first characters, to tell keys apart in the list. */
  prefix: text("prefix").notNull(),
  /** SHA-256 of the key, hex. */
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: integer("created_at").notNull(),
  /** Null: never expires. */
  expiresAt: integer("expires_at"),
  lastUsedAt: integer("last_used_at"),
});

export type ApiKeyRow = typeof apiKeys.$inferSelect;
