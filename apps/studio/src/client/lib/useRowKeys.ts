import { newId } from "@blog/content/id";
import { useState } from "react";

/**
 * Stable React keys for editable rows that have no id of their own (links, encryption groups).
 * Keying by a field the user is typing into would remount the input and lose focus.
 */
export function useRowKeys(initialLength: number) {
  const [keys, setKeys] = useState(() => Array.from({ length: initialLength }, () => newId()));
  return {
    keys,
    added: () => setKeys((current) => [...current, newId()]),
    removed: (index: number) => setKeys((current) => current.filter((_, i) => i !== index)),
  };
}
