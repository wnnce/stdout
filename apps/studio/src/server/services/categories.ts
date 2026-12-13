/**
 * `categories.json` (Design 07), read by everything that needs to know which posts are private.
 * It is written only by `OrganizeService`, together with the posts it moves.
 */
import { CATEGORIES_FILE, type Category, categoriesSchema, isPrivateCategory } from "@blog/content";
import { readJson } from "../platform/content/files";
import type { ContentStore } from "../platform/content/types";
import type { SettingsFile } from "./settings";

export interface CategoryServiceDeps {
  readonly store: Pick<ContentStore, "read">;
}

export class CategoryService {
  constructor(private readonly deps: CategoryServiceDeps) {}

  /** The categories, or none while the file does not exist. */
  async list(): Promise<SettingsFile<Category[]>> {
    return (
      (await readJson(this.deps.store, CATEGORIES_FILE, categoriesSchema)) ?? {
        data: [],
        sha: null,
      }
    );
  }

  /** Tells whether a category keeps its posts off the site; reads the file once. */
  async privacy(): Promise<(categoryId: string | null) => boolean> {
    const { data } = await this.list();
    return (categoryId) => isPrivateCategory(data, categoryId);
  }
}
