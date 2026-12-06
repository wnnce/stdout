import { ReactRenderer } from "@tiptap/react";
import type { SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import type { ComponentType, Ref } from "react";
import type { SuggestionListHandle } from "./SuggestionList";

/** What a suggestion's popup component receives from the plugin. */
export interface PopupProps<T> {
  items: T[];
  command: (item: T) => void;
}

/**
 * The `render` of a suggestion: mounts `Popup` under the cursor while the suggestion is active,
 * passes it the matching items, and forwards keys to it (Escape closes the suggestion).
 */
export function renderPopup<T>(
  Popup: ComponentType<PopupProps<T> & { ref?: Ref<SuggestionListHandle> | undefined }>,
): NonNullable<SuggestionOptions<T, T>["render"]> {
  return () => {
    let renderer: ReactRenderer<SuggestionListHandle, PopupProps<T>> | null = null;
    let unmount: (() => void) | null = null;
    const propsFor = (props: SuggestionProps<T, T>): PopupProps<T> => ({
      items: props.items,
      command: props.command,
    });
    return {
      onStart: (props) => {
        renderer = new ReactRenderer(Popup, { props: propsFor(props), editor: props.editor });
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
  };
}
