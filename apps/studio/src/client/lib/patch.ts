/** Changes to an object; an optional field set to `undefined` is removed. */
export type Patch<T> = { [K in keyof T]?: T[K] | undefined };

/** `value` with `patch` applied; fields patched to `undefined` are left out of the result. */
export function applyPatch<T extends object>(value: T, patch: Patch<T>): T {
  const next = { ...value } as Record<string, unknown>;
  for (const [key, field] of Object.entries(patch)) {
    if (field === undefined) delete next[key];
    else next[key] = field;
  }
  return next as T;
}
