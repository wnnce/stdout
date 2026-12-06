import { serialize } from "@blog/content";
import type { z } from "zod";
import { describeIssues, ErrorCode, ValidationError } from "../../domain/errors";
import { blobSha, type ContentStore, type FileChange } from "./types";

/** A content file parsed with its schema, and the blob sha it was read at. */
export interface ParsedFile<T> {
  readonly data: T;
  readonly sha: string;
}

/**
 * Reads and validates one JSON file; null when it does not exist. A file that does not match
 * its schema is an error: the author has to fix it (the site build would fail on it too).
 */
export async function readJson<S extends z.ZodType>(
  store: Pick<ContentStore, "read">,
  path: string,
  schema: S,
): Promise<ParsedFile<z.output<S>> | null> {
  const file = await store.read(path);
  if (!file) return null;
  const parsed = schema.safeParse(JSON.parse(file.content));
  if (!parsed.success) {
    throw new ValidationError(`${path}：${describeIssues(parsed.error)}`, ErrorCode.INVALID_CONTENT);
  }
  return { data: parsed.data, sha: file.sha };
}

/** A file change that writes `value` the way every content file is formatted, with its sha. */
export function jsonChange(path: string, value: unknown): FileChange & { sha: string } {
  const content = serialize(value);
  return { path, content, sha: blobSha(content) };
}
