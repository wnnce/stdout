import type { z } from "zod";

export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 500 | 503;

/** Machine-readable error codes; the client tells failures apart by these, never by message. */
export const ErrorCode = {
  VALIDATION_ERROR: "validation_error",
  /** No valid session: the client sends the author to the login page. */
  UNAUTHORIZED: "unauthorized",
  FORBIDDEN: "forbidden",
  TOO_MANY_REQUESTS: "too_many_requests",
  NOT_FOUND: "not_found",
  CONFLICT: "conflict",
  INTERNAL_ERROR: "internal_error",
  SERVICE_UNAVAILABLE: "service_unavailable",

  POST_NOT_FOUND: "post_not_found",
  NOTE_NOT_FOUND: "note_not_found",
  REVISION_NOT_FOUND: "revision_not_found",
  /** A content file in the store does not match its schema. */
  INVALID_CONTENT: "invalid_content",
  /** The draft was saved elsewhere (another tab) since the editor loaded it. */
  DRAFT_CONFLICT: "draft_conflict",
  /** A content file changed in the store since it was read. */
  CONTENT_CONFLICT: "content_conflict",
  /** The content was written by a newer version of the studio (`content/format.json`). */
  CONTENT_FORMAT_TOO_NEW: "content_format_too_new",
  MEDIA_DISABLED: "media_disabled",
  /** Published content may reference only published posts. */
  UNPUBLISHED_REFERENCE: "unpublished_reference",
  /** A GitHub account other than the configured one tried to log in. */
  LOGIN_NOT_ALLOWED: "login_not_allowed",
  /** The login with GitHub did not complete (state mismatch, code exchange failed, ...). */
  LOGIN_FAILED: "login_failed",
  /** The `Authorization: Bearer` value is not an API key the studio knows (or it was revoked). */
  INVALID_API_KEY: "invalid_api_key",
  API_KEY_EXPIRED: "api_key_expired",
  API_KEY_NOT_FOUND: "api_key_not_found",
  /** The caller is identified but its access level is below what the route or tool needs. */
  INSUFFICIENT_ACCESS: "insufficient_access",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * A failure the caller should see, with its HTTP status and a code. The HTTP layer maps it to
 * `{ error: code, message }`; messages are shown to the author as they are, so they are Chinese.
 */
export class AppError extends Error {
  constructor(
    readonly status: HttpErrorStatus,
    readonly code: ErrorCodeValue,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.VALIDATION_ERROR) {
    super(400, code, message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.UNAUTHORIZED) {
    super(401, code, message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.TOO_MANY_REQUESTS) {
    super(429, code, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.FORBIDDEN) {
    super(403, code, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.NOT_FOUND) {
    super(404, code, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.CONFLICT) {
    super(409, code, message);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message: string, code: ErrorCodeValue = ErrorCode.SERVICE_UNAVAILABLE) {
    super(503, code, message);
  }
}

/** Content files changed in the store since the caller read them; nothing was written. */
export class ContentConflictError extends ConflictError {
  constructor(readonly paths: readonly string[]) {
    super(`文件在别处被修改过：${paths.join("、")}。请刷新后重试`, ErrorCode.CONTENT_CONFLICT);
  }
}

/** The content's format is newer than this code knows; writing could drop what it does not. */
export class ContentFormatError extends ConflictError {
  constructor(
    readonly found: number,
    readonly supported: number,
  ) {
    super(
      `内容格式是 ${found}，这个版本的 studio 只支持到 ${supported}。请先升级博客的代码再发布`,
      ErrorCode.CONTENT_FORMAT_TOO_NEW,
    );
  }
}

/** Zod issues as one line for the author: `path：message；path：message`. */
export function describeIssues(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "内容"}：${i.message}`).join("；");
}
