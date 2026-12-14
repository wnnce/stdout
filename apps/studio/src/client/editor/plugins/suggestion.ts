/**
 * Suggestions: "/" opens the block menu, "[[" the post reference search. The plugin only finds
 * the trigger and the query before the cursor; the menus are React overlays (`ui/`), which get
 * the arrow keys and Enter through the controller while open. Escape dismisses a suggestion until
 * the cursor leaves it.
 */
import { Plugin, PluginKey, type EditorState } from "prosemirror-state";
import type { EditorController } from "../controller";

export type SuggestionTrigger = "/" | "[[";

export interface Suggestion {
  readonly trigger: SuggestionTrigger;
  /** The trigger and query, as a document range (replaced by what is picked). */
  readonly from: number;
  readonly to: number;
  readonly query: string;
}

interface SuggestionPluginState {
  readonly active: Suggestion | null;
  /** The start of a suggestion dismissed with Escape. */
  readonly dismissed: number | null;
}

export const suggestionKey = new PluginKey<SuggestionPluginState>("suggestion");

/** Longest query a "/" menu follows; longer text is just text. */
const MAX_SLASH_QUERY = 20;

/**
 * "/" at the start, after a space or after a character that is not part of a word, path or URL
 * (so "a/b" and "https://" do not open the menu, but Chinese text followed by "/" does).
 */
const SLASH = new RegExp(`(?:^|[^A-Za-z0-9:/.\\]])\\/([^\\s/]{0,${MAX_SLASH_QUERY}})$`);
const REFERENCE = /\[\[([^[\]\n]*)$/;

function find(state: EditorState): Suggestion | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, null, "￼");
  const reference = REFERENCE.exec(before);
  if (reference) {
    const query = reference[1] ?? "";
    return { trigger: "[[", from: $from.pos - query.length - 2, to: $from.pos, query };
  }
  const slash = SLASH.exec(before);
  if (slash) {
    const query = slash[1] ?? "";
    return { trigger: "/", from: $from.pos - query.length - 1, to: $from.pos, query };
  }
  return null;
}

export function suggestionPlugin(controller: EditorController): Plugin<SuggestionPluginState> {
  return new Plugin<SuggestionPluginState>({
    key: suggestionKey,
    state: {
      init: () => ({ active: null, dismissed: null }),
      apply(tr, value, _old, state) {
        let dismissed =
          tr.getMeta(suggestionKey) === "dismiss" ? (value.active?.from ?? null) : value.dismissed;
        if (dismissed !== null) dismissed = tr.mapping.map(dismissed);
        const found = find(state);
        if (!found) return { active: null, dismissed: null };
        if (found.from === dismissed) return { active: null, dismissed };
        return { active: found, dismissed: null };
      },
    },
    props: {
      handleKeyDown(view, event) {
        const active = suggestionKey.getState(view.state)?.active;
        if (!active || event.isComposing) return false;
        if (event.key === "Escape") {
          view.dispatch(view.state.tr.setMeta(suggestionKey, "dismiss"));
          return true;
        }
        return controller.suggestionKeys?.(event) ?? false;
      },
    },
  });
}

/** The open suggestion, if any. */
export function activeSuggestion(state: EditorState): Suggestion | null {
  return suggestionKey.getState(state)?.active ?? null;
}
