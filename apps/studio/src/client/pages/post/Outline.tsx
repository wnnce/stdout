import type { EditorHandle as Editor } from "@/editor/Editor";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Drawer } from "@/components/ui/Drawer";
import { IconButton } from "@/components/ui/IconButton";
import {
  collectHeadings,
  type OutlineHeading,
  type ReadingPosition,
  readingPosition,
  sameOutline,
} from "@/editor/outline";
import { cn } from "@/lib/cn";

/** Where a heading lands when jumped to: below the sticky page header (h-14), with some air. */
const LANDING_PX = 72;
/** A heading is the current one once its top has passed this line, just below the landing spot. */
const CURRENT_LINE_PX = LANDING_PX + 8;
/** The docked column's width (`w-60`). */
const COLUMN_PX = 240;
/** The bar is this much shorter than a row at each end. */
const BAR_INSET_PX = 4;
/** How long a jump may scroll the page, for browsers without the `scrollend` event. */
const JUMP_SCROLL_MAX_MS = 1500;
/** A jump has landed once the heading is this close to the landing spot. */
const LANDING_TOLERANCE_PX = 2;
/** How many times a jump scrolls again after the blocks it passed took their real height. */
const MAX_LANDING_CORRECTIONS = 3;
/** Indentation by depth below the outline's top level. */
const INDENT = ["pl-4", "pl-7", "pl-10"] as const;
/** How long typing must pause before the outline follows the document. */
const OUTLINE_SETTLE_MS = 300;

/**
 * Calls `callback` once edits pause. Both walk every heading, which a long document should not
 * pay on every key; a heading typed or moved shows up a moment later.
 */
function afterEditsSettle(editor: Editor, callback: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(callback, OUTLINE_SETTLE_MS);
  };
  const unsubscribe = editor.subscribe(schedule);
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}

/** The outline's headings, updated as the document changes (but only when they do). */
function useHeadings(editor: Editor | null): readonly OutlineHeading[] {
  const [headings, setHeadings] = useState<readonly OutlineHeading[]>([]);
  useEffect(() => {
    if (!editor) return;
    const update = () => {
      const next = collectHeadings(editor.view.state.doc).map(({ level, text }) => ({
        level,
        text,
      }));
      setHeadings((current) => (sameOutline(current, next) ? current : next));
    };
    update();
    return afterEditsSettle(editor, update);
  }, [editor]);
  return headings;
}

/** Calls `done` once the page stops scrolling (or after `JUMP_SCROLL_MAX_MS`), unless aborted. */
function afterScrollEnd(done: () => void, signal?: AbortSignal): void {
  const finish = new AbortController();
  const end = () => {
    finish.abort();
    window.clearTimeout(timer);
    if (!signal?.aborted) done();
  };
  const timer = window.setTimeout(end, JUMP_SCROLL_MAX_MS);
  window.addEventListener("scrollend", end, { signal: finish.signal });
  signal?.addEventListener("abort", () => {
    finish.abort();
    window.clearTimeout(timer);
  });
}

/**
 * Scrolls a heading to the landing spot. The editor's blocks far from the viewport have only an
 * estimated height until shown (`content-visibility` in content.css), so the heading moves while
 * the page passes them: once the scroll ends, the page is moved again until the heading stays.
 * The reader scrolling in the meantime ends the jump.
 */
function scrollToHeading(element: HTMLElement, behavior: ScrollBehavior): void {
  const jump = new AbortController();
  for (const type of ["wheel", "touchmove", "keydown"]) {
    window.addEventListener(type, () => jump.abort(), { signal: jump.signal, passive: true });
  }
  let corrections = 0;
  const correct = () => {
    const off = element.getBoundingClientRect().top - LANDING_PX;
    if (Math.abs(off) <= LANDING_TOLERANCE_PX || corrections === MAX_LANDING_CORRECTIONS) {
      jump.abort();
      return;
    }
    corrections += 1;
    window.scrollBy({ top: off, behavior: "instant" });
    // Blocks that just came into view take their height in the next frame.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!jump.signal.aborted) correct();
      }),
    );
  };
  afterScrollEnd(correct, jump.signal);
  window.scrollTo({
    top: element.getBoundingClientRect().top + window.scrollY - LANDING_PX,
    behavior,
  });
}

/**
 * The headings' elements, in document order (null where a heading has none). Finding them is
 * slow in a long post (`nodeDOM` counts the blocks from the start for each heading), so it is
 * done once per document change, not on every frame of a scroll.
 */
function headingElements(editor: Editor): (HTMLElement | null)[] {
  return collectHeadings(editor.view.state.doc).map(({ pos }) => {
    const element = editor.view.nodeDOM(pos);
    return element instanceof HTMLElement ? element : null;
  });
}

/**
 * Where each heading's top is on screen; one replaced since it was found counts as far below.
 * A heading in a chunk away from the screen takes its chunk's top instead: reading a position
 * inside a chunk the browser skips (`content-visibility`) makes it lay the whole chunk out, every
 * frame of a scroll. Only headings near the screen decide where the reader is.
 */
function headingTops(elements: readonly (HTMLElement | null)[]): number[] {
  const chunks = new Map<Element, DOMRect>();
  const chunkRect = (chunk: Element) => {
    let rect = chunks.get(chunk);
    if (!rect) {
      rect = chunk.getBoundingClientRect();
      chunks.set(chunk, rect);
    }
    return rect;
  };
  return elements.map((element) => {
    if (!element?.isConnected) return Number.POSITIVE_INFINITY;
    const chunk = element.closest(".pm-chunk");
    const rect = chunk ? chunkRect(chunk) : null;
    if (rect && (rect.bottom < 0 || rect.top > window.innerHeight)) return rect.top;
    return element.getBoundingClientRect().top;
  });
}

/**
 * Follows the reader through the post: `onFrame` gets the exact position on every frame the page
 * scrolls (and once edits pause); the returned index of the current heading changes only when it does.
 */
function useReadingPosition(
  editor: Editor | null,
  onFrame: (position: ReadingPosition) => void,
): number {
  const [current, setCurrent] = useState(-1);
  const frameEvent = useEffectEvent(onFrame);
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    let elements = headingElements(editor);
    const measure = () => {
      frame = 0;
      const position = readingPosition(headingTops(elements), CURRENT_LINE_PX);
      setCurrent(position.index);
      frameEvent(position);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const stopFollowing = afterEditsSettle(editor, () => {
      elements = headingElements(editor);
      schedule();
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      stopFollowing();
    };
  }, [editor]);
  return current;
}

/**
 * Moves the bar to where the reader is: on the current heading's row, slid toward the next row as
 * far as the reader has scrolled toward the next heading. Written to the DOM, not rendered.
 */
function placeBar(box: HTMLElement, bar: HTMLElement, { index, fraction }: ReadingPosition) {
  const from = box.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!from) {
    bar.style.opacity = "0";
    return;
  }
  const to = box.querySelector<HTMLElement>(`[data-index="${index + 1}"]`) ?? from;
  const top = from.offsetTop + (to.offsetTop - from.offsetTop) * fraction;
  const height = from.offsetHeight + (to.offsetHeight - from.offsetHeight) * fraction;
  bar.style.opacity = "1";
  bar.style.transform = `translateY(${top + BAR_INSET_PX}px)`;
  bar.style.height = `${height - 2 * BAR_INSET_PX}px`;
}

function OutlineList({
  editor,
  headings,
  onJump,
}: {
  editor: Editor | null;
  headings: readonly OutlineHeading[];
  onJump: (index: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const current = useReadingPosition(editor, (position) => {
    if (scroller.current && bar.current) placeBar(scroller.current, bar.current, position);
  });

  // While a jump scrolls the page, the list stays where the reader clicked: following the headings
  // the page passes on its way would drag the list away and back.
  const jumping = useRef(false);

  function jump(index: number) {
    jumping.current = true;
    afterScrollEnd(() => {
      jumping.current = false;
    });
    onJump(index);
  }

  // Keep the current heading in view inside the list (never scrolls the page).
  useEffect(() => {
    if (jumping.current) return;
    const box = scroller.current;
    const item = box?.querySelector<HTMLElement>(`[data-index="${current}"]`);
    if (!box || !item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top - 8;
    else if (bottom > box.scrollTop + box.clientHeight)
      box.scrollTop = bottom - box.clientHeight + 8;
  }, [current]);

  if (headings.length === 0) {
    return (
      <p className="px-4 py-3 text-caption text-fg-faint">
        还没有标题。输入“/”插入标题，它们会出现在这里。
      </p>
    );
  }
  const top = Math.min(...headings.map((heading) => heading.level));
  // Headings may repeat; a stable key per occurrence keeps rows from being reused for others.
  const seen = new Map<string, number>();
  const rows = headings.map((heading) => {
    const base = `${heading.level}:${heading.text}`;
    const occurrence = (seen.get(base) ?? 0) + 1;
    seen.set(base, occurrence);
    return { heading, key: `${base}:${occurrence}` };
  });

  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
      <span
        ref={bar}
        aria-hidden
        className="pointer-events-none absolute top-0 left-1.5 w-0.5 rounded-full bg-accent opacity-0 transition-opacity duration-150"
      />
      <ol>
        {rows.map(({ heading, key }, index) => {
          const active = index === current;
          return (
            <li key={key}>
              <button
                type="button"
                data-index={index}
                title={heading.text}
                aria-current={active ? "location" : undefined}
                onClick={() => jump(index)}
                className={cn(
                  "block w-full truncate py-1 pr-3 text-left text-small transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset",
                  INDENT[Math.min(heading.level - top, INDENT.length - 1)],
                  active ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {heading.text}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function OutlineHeader({ action }: { action?: ReactNode }) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between pr-2 pl-4">
      <h2 className="text-small font-semibold text-fg">大纲</h2>
      {action}
    </div>
  );
}

function OutlineToggle({
  open,
  onClick,
  className,
}: {
  open: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <IconButton
      size="sm"
      label={open ? "收起大纲" : "展开大纲"}
      aria-expanded={open}
      icon={open ? <PanelLeftClose /> : <PanelLeftOpen />}
      onClick={onClick}
      className={className}
    />
  );
}

/**
 * The post's headings beside the editor: a column docked on the left of wide screens, a drawer on
 * narrow ones. Its switch sits in the panel's top right corner when open and in the page's top left
 * corner when folded away, moving with the panel in between.
 * Clicking a heading scrolls to it; scrolling the post marks the heading being read.
 */
export function PostOutline({
  editor,
  docked,
  open,
  available,
  onOpenChange,
}: {
  editor: Editor | null;
  /** A column beside the editor; otherwise a drawer over it. */
  docked: boolean;
  open: boolean;
  /** False while the editor is hidden (previewing): the outline and its switch step aside. */
  available: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const headings = useHeadings(editor);
  const reduceMotion = useReducedMotion();
  const shown = open && available;
  const transition = { duration: reduceMotion ? 0 : 0.2, ease: "easeOut" } as const;

  function jump(index: number) {
    const target = editor ? collectHeadings(editor.view.state.doc)[index] : undefined;
    const element = target && editor?.view.nodeDOM(target.pos);
    if (!(element instanceof HTMLElement)) return;
    scrollToHeading(element, reduceMotion ? "auto" : "smooth");
    if (!docked) onOpenChange(false);
  }

  const list = <OutlineList editor={editor} headings={headings} onJump={jump} />;
  const toggle = () => onOpenChange(!open);

  if (!docked) {
    // The drawer slides in with its own switch; the page's stays in the corner, under it.
    return (
      <>
        <Drawer open={shown} label="大纲" onClose={() => onOpenChange(false)}>
          <OutlineHeader action={<OutlineToggle open onClick={toggle} />} />
          {list}
        </Drawer>
        {available && (
          <OutlineToggle open={false} onClick={toggle} className="fixed top-16 left-2 z-20" />
        )}
      </>
    );
  }
  // The wrapper is as wide as the animated column. The switch keeps to its right end, inside the
  // header, until the column is too narrow and it rests in the page's corner.
  return (
    <div className="sticky top-14 z-10 h-[calc(100dvh-3.5rem)] shrink-0">
      <motion.aside
        aria-label="大纲"
        inert={!shown}
        initial={false}
        animate={{ width: shown ? COLUMN_PX : 0, opacity: shown ? 1 : 0 }}
        transition={transition}
        className="h-full overflow-hidden"
      >
        <div className="flex h-full w-60 flex-col border-r border-border-subtle">
          <OutlineHeader />
          {list}
        </div>
      </motion.aside>
      {available && (
        <OutlineToggle
          open={shown}
          onClick={toggle}
          className="absolute top-2 left-[max(0.5rem,calc(100%-2.5rem))]"
        />
      )}
    </div>
  );
}
