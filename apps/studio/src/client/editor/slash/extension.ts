import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";
import { type BlockCommand, filterBlockCommands, runBlockCommand } from "../blocks";
import { renderPopup } from "../suggestion/render";
import { SlashMenu } from "./SlashMenu";

export const slashPluginKey = new PluginKey("slashCommand");

/** Typing "/" opens a menu of blocks to insert, filtered by what follows the slash. */
export const SlashCommand = Extension.create({
  name: "slashCommand",

  addProseMirrorPlugins() {
    return [
      Suggestion<BlockCommand, BlockCommand>({
        editor: this.editor,
        pluginKey: slashPluginKey,
        char: "/",
        allowSpaces: false,
        allowedPrefixes: null,
        placement: "bottom-start",
        // Not inside code, where "/" is just a character.
        allow: ({ editor }) => !editor.isActive("codeBlock"),
        items: ({ query }) => filterBlockCommands(query),
        command: ({ editor, range, props }) => runBlockCommand(editor, range, props),
        render: renderPopup(SlashMenu),
      }),
    ];
  },
});
