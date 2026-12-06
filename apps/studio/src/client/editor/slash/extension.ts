import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { type BlockCommand, filterBlockCommands, runBlockCommand } from "../blocks";
import { SlashMenu, type SlashMenuHandle, type SlashMenuProps } from "./SlashMenu";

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
        render: () => {
          let renderer: ReactRenderer<SlashMenuHandle, SlashMenuProps> | null = null;
          let unmount: (() => void) | null = null;

          const propsFor = (
            props: SuggestionProps<BlockCommand, BlockCommand>,
          ): SlashMenuProps => ({
            items: props.items,
            command: props.command,
          });

          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashMenu, {
                props: propsFor(props),
                editor: props.editor,
              });
              const element = renderer.element as HTMLElement;
              element.style.zIndex = "50";
              unmount = props.mount(element);
            },
            onUpdate: (props) => {
              renderer?.updateProps(propsFor(props));
            },
            onKeyDown: ({ event }) => {
              if (event.key === "Escape") return false;
              return renderer?.ref?.onKeyDown(event) ?? false;
            },
            onExit: () => {
              unmount?.();
              renderer?.destroy();
              renderer = null;
              unmount = null;
            },
          };
        },
      }),
    ];
  },
});
