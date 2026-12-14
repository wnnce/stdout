import type { Command, EditorState } from "prosemirror-state";
import { useEffect, useRef, useState } from "react";
import { api, unwrap } from "@/api/client";
import type { ReferableItem } from "@/api/types";
import { formatTime } from "@/lib/date";
import { rememberReference } from "@/lib/references";
import { type BlockCommand, filterBlockCommands } from "../blocks";
import { sequence } from "../commands";
import { type EditorController, shallowEqual, useEditorValue } from "../controller";
import { activeSuggestion, type Suggestion } from "../plugins/suggestion";
import { nodeTypes } from "../schema";
import { Floating, virtualAnchor } from "./Floating";
import { SuggestionList, type SuggestionListHandle } from "./SuggestionList";

/** How long the reference search waits for typing to pause. */
const SEARCH_DELAY_MS = 150;

const selectSuggestion = (state: EditorState): Suggestion | null => activeSuggestion(state);

function deleteRange(from: number, to: number): Command {
  return (state, dispatch) => {
    dispatch?.(state.tr.delete(from, to));
    return true;
  };
}

/** Forwards the editor's arrow keys and Enter to the open list. */
function useListKeys(controller: EditorController) {
  const list = useRef<SuggestionListHandle>(null);
  useEffect(() => {
    controller.setSuggestionKeys((event) => list.current?.onKeyDown(event) ?? false);
    return () => controller.setSuggestionKeys(null);
  }, [controller]);
  return list;
}

function BlockMenu({
  controller,
  suggestion,
}: {
  controller: EditorController;
  suggestion: Suggestion;
}) {
  const list = useListKeys(controller);
  const items = filterBlockCommands(suggestion.query);
  function pick(item: BlockCommand) {
    const view = controller.view;
    if (!view) return;
    sequence(deleteRange(suggestion.from, suggestion.to), item.command(controller))(
      view.state,
      view.dispatch,
      view,
    );
    view.focus();
  }
  return (
    <SuggestionList
      ref={list}
      items={items}
      command={pick}
      label="插入块"
      empty="没有匹配的块"
      keyOf={(item) => item.key}
      renderItem={(item) => {
        const Icon = item.icon;
        return (
          <>
            <Icon className="size-4 shrink-0 text-fg-faint group-data-[selected]:text-fg" />
            {item.title}
          </>
        );
      }}
    />
  );
}

function ReferenceMenu({
  controller,
  suggestion,
}: {
  controller: EditorController;
  suggestion: Suggestion;
}) {
  const list = useListKeys(controller);
  const [items, setItems] = useState<ReferableItem[]>([]);
  const query = suggestion.query;
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      unwrap(api.GET("/api/post-refs/search", { params: { query: { q: query } } })).then(
        (result) => {
          if (current) setItems(result.items);
        },
        () => {
          if (current) setItems([]);
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  function pick(item: ReferableItem) {
    const view = controller.view;
    if (!view) return;
    rememberReference(item);
    const tr = view.state.tr.replaceWith(suggestion.from, suggestion.to, [
      nodeTypes.postRef.create({ id: item.id }),
      view.state.schema.text(" "),
    ]);
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }

  return (
    <SuggestionList
      ref={list}
      items={items}
      command={pick}
      label="引用文章"
      empty="没有匹配的已发布文章"
      keyOf={(item) => item.id}
      renderItem={(item) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{item.title}</span>
          <span className="truncate text-caption text-fg-faint">
            {formatTime(item.publishedAt)} · {item.slug}
            {item.private && " · 私密（只有私密文章能引用）"}
          </span>
        </span>
      )}
    />
  );
}

/** The "/" block menu and the "[[" reference search, under the trigger while one is open. */
export function SuggestionMenu({ controller }: { controller: EditorController }) {
  const suggestion = useEditorValue(controller, selectSuggestion, shallowEqual);
  const [anchor] = useState(() =>
    virtualAnchor(() => {
      const view = controller.view;
      const active = view && activeSuggestion(view.state);
      if (!view || !active) return null;
      const { left, top, bottom } = view.coordsAtPos(active.from);
      return new DOMRect(left, top, 0, bottom - top);
    }),
  );
  if (!suggestion) return null;
  return (
    <Floating anchor={anchor} placement="bottom-start">
      {suggestion.trigger === "/" ? (
        <BlockMenu key="/" controller={controller} suggestion={suggestion} />
      ) : (
        <ReferenceMenu key="[[" controller={controller} suggestion={suggestion} />
      )}
    </Floating>
  );
}
