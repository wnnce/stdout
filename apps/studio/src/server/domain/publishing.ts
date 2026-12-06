/** What publishing produces: commits on the content branch, and site builds after them. */

/** A commit id from a client: hex only, so it is safe in API paths and git arguments. */
export const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/;

/** One published version of a content file. */
export interface Revision {
  readonly commit: string;
  readonly message: string;
  readonly date: string;
}

export const DEPLOY_STATES = ["queued", "running", "success", "failure", "unknown"] as const;

/** The latest site build on the content branch. */
export interface DeployStatus {
  readonly state: (typeof DEPLOY_STATES)[number];
  readonly url?: string;
  readonly updatedAt?: string;
  readonly commit?: string;
}
