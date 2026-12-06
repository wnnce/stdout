/** The settings files, each loaded and saved as a whole, guarded by its blob sha. */
import { api, unwrap } from "./client";
import type { Links, Notices, Site } from "./types";

export interface ContentFile<T> {
  load(): Promise<{ data: T; sha: string | null }>;
  /** Commits the file; returns its new sha. */
  save(data: T, sha: string | null): Promise<{ sha: string }>;
}

export const siteFile: ContentFile<Site> = {
  load: () => unwrap(api.GET("/api/site")),
  save: (data, sha) => unwrap(api.PUT("/api/site", { body: { data, sha } })),
};

export const linksFile: ContentFile<Links> = {
  load: () => unwrap(api.GET("/api/links")),
  save: (data, sha) => unwrap(api.PUT("/api/links", { body: { data, sha } })),
};

export const noticesFile: ContentFile<Notices> = {
  load: () => unwrap(api.GET("/api/notices")),
  save: (data, sha) => unwrap(api.PUT("/api/notices", { body: { data, sha } })),
};
