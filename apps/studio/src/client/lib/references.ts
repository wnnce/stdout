/**
 * Titles of referenced posts for the editor. Every reference in a document asks at once when the
 * editor opens; asks made in the same tick go out as one request. Results are kept for the
 * page's lifetime and forgotten after a publish (`forgetReferences`), when titles may have changed.
 */
import { api, unwrap } from "@/api/client";
import type { ReferableItem, ResolvedReference } from "@/api/types";

const known = new Map<string, Promise<ResolvedReference>>();
let batch: Map<string, (reference: ResolvedReference) => void> | null = null;

function flush(ids: Map<string, (reference: ResolvedReference) => void>): void {
  const unavailable = (id: string): ResolvedReference => ({ id, title: null, slug: null });
  unwrap(api.GET("/api/post-refs", { params: { query: { ids: [...ids.keys()].join(",") } } }))
    .then(
      ({ items }) => new Map(items.map((item) => [item.id, item])),
      () => new Map<string, ResolvedReference>(),
    )
    .then((found) => {
      for (const [id, settle] of ids) settle(found.get(id) ?? unavailable(id));
    });
}

/** The published title and slug of a referenced post; both null when it is not available. */
export function resolveReference(id: string): Promise<ResolvedReference> {
  let reference = known.get(id);
  if (!reference) {
    if (!batch) {
      const current = new Map<string, (reference: ResolvedReference) => void>();
      batch = current;
      queueMicrotask(() => {
        batch = null;
        flush(current);
      });
    }
    const pending = batch;
    reference = new Promise((settle) => pending.set(id, settle));
    known.set(id, reference);
  }
  return reference;
}

/** A post just picked from the search: its title is known, no request needed. */
export function rememberReference(item: ReferableItem): void {
  known.set(item.id, Promise.resolve({ id: item.id, title: item.title, slug: item.slug }));
}

/** Drops every known title: after a publish, a delete or an unpublish they may have changed. */
export function forgetReferences(): void {
  known.clear();
}
