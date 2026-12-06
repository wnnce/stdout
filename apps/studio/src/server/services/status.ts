/** What the studio publishes to and how the last site build went, for the header badge. */
import type { DeployStatus } from "../domain/publishing";
import type { ContentStore } from "../platform/content/types";
import type { Logger } from "../platform/logger";
import type { MediaService } from "./media";

export interface StudioStatus {
  /** `github` or `local`. */
  readonly store: string;
  /** The repository (github) or directory (local) content goes to. */
  readonly repo: string;
  readonly media: boolean;
  /** Null when the store has no builds (local) or the build status could not be read. */
  readonly deploy: DeployStatus | null;
}

export interface StatusServiceDeps {
  readonly store: Pick<ContentStore, "deployStatus">;
  readonly target: { readonly store: string; readonly repo: string };
  readonly media: Pick<MediaService, "enabled">;
  readonly logger: Logger;
}

export class StatusService {
  constructor(private readonly deps: StatusServiceDeps) {}

  async status(): Promise<StudioStatus> {
    const deploy = await this.deps.store.deployStatus().catch((error: unknown) => {
      // The badge is informational: a failing build API must not break the page.
      this.deps.logger.warn("deploy status unavailable", { error });
      return null;
    });
    return { ...this.deps.target, media: this.deps.media.enabled, deploy };
  }
}
