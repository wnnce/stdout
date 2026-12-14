/**
 * What the editor's React overlays (menus, toolbars, handles) share with the ProseMirror view:
 * the view itself, a change signal, and requests from node views to open a menu. The view and
 * node views are plain DOM; React renders only the overlays, and only when what they show
 * changes (`useEditorValue`), so typing never renders React.
 */
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { useEffect, useState } from "react";
import type { Uploader } from "@/lib/upload";

/** A menu a node view asks for, anchored to one of its elements. */
export type NodeMenuRequest =
  | { kind: "codeLanguage"; pos: number; anchor: HTMLElement }
  | { kind: "callout"; pos: number; anchor: HTMLElement }
  | { kind: "math"; pos: number; anchor: HTMLElement };

export interface UploadOptions {
  readonly upload: Uploader | null;
  readonly onError: (message: string) => void;
  /** The number of images still uploading, whenever it changes. */
  readonly onUploadsChange: (count: number) => void;
}

export class EditorController {
  view: EditorView | null = null;
  /** Arrow keys and Enter while a suggestion menu is open; it returns whether it used the key. */
  suggestionKeys: ((event: KeyboardEvent) => boolean) | null = null;
  nodeMenu: NodeMenuRequest | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(readonly uploads: UploadOptions) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Called after every state change of the view, and when a node menu opens or closes. */
  notify(): void {
    for (const listener of this.listeners) listener();
  }

  /** The view the editor created, or null once it is destroyed. */
  attach(view: EditorView | null): void {
    this.view = view;
  }

  /** The open suggestion menu's key handler, or null when it closes. */
  setSuggestionKeys(handler: ((event: KeyboardEvent) => boolean) | null): void {
    this.suggestionKeys = handler;
  }

  openNodeMenu(request: NodeMenuRequest | null): void {
    this.nodeMenu = request;
    this.notify();
  }
}

/**
 * A value derived from the editor's state, re-rendering the component only when it changes
 * (by `equal`, default `Object.is`).
 */
export function useEditorValue<T>(
  controller: EditorController,
  select: (state: EditorState, controller: EditorController) => T,
  equal: (a: T, b: T) => boolean = Object.is,
): T | null {
  const [value, setValue] = useState<{ current: T } | null>(() => {
    const state = controller.view?.state;
    return state ? { current: select(state, controller) } : null;
  });
  useEffect(() => {
    const update = () => {
      const state = controller.view?.state;
      if (!state) return;
      const next = select(state, controller);
      setValue((previous) =>
        previous && equal(previous.current, next) ? previous : { current: next },
      );
    };
    update();
    return controller.subscribe(update);
  }, [controller, select, equal]);
  return value ? value.current : null;
}

/** Shallow equality for small records of primitives. */
export function shallowEqual<T extends object | null>(a: T, b: T): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => Object.is(left[key], right[key]));
}
