import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";
import { api, unwrap } from "@/api/client";
import type { ReferableItem } from "@/api/types";
import { rememberReference } from "@/lib/references";
import { renderPopup } from "../suggestion/render";
import { RefMenu } from "./RefMenu";

export const refPluginKey = new PluginKey("postRefSuggestion");

/** Typing "[[" opens a search over published posts; picking one inserts a reference to it. */
export const PostRefSuggestion = Extension.create({
  name: "postRefSuggestion",

  addProseMirrorPlugins() {
    return [
      Suggestion<ReferableItem, ReferableItem>({
        editor: this.editor,
        pluginKey: refPluginKey,
        char: "[[",
        // Titles may contain spaces.
        allowSpaces: true,
        allowedPrefixes: null,
        placement: "bottom-start",
        allow: ({ editor }) => !editor.isActive("codeBlock"),
        items: ({ query }) =>
          unwrap(api.GET("/api/post-refs/search", { params: { query: { q: query } } })).then(
            ({ items }) => items,
            () => [],
          ),
        command: ({ editor, range, props }) => {
          rememberReference(props);
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: "postRef", attrs: { id: props.id } },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: renderPopup(RefMenu),
      }),
    ];
  },
});
