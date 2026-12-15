import { MAX_CATEGORY_DEPTH } from "@blog/content/categories";
import { newId } from "@blog/content/id";
import { SLUG_PATTERN } from "@blog/content/schema";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ChevronRight,
  Ellipsis,
  Folder,
  FolderPlus,
  GripVertical,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { categoriesQuery } from "@/api/queries";
import type { Category } from "@/api/types";
import { ErrorState } from "@/components/ErrorState";
import { Field } from "@/components/Field";
import { PageContainer, PageHeader } from "@/components/PageLayout";
import { ListSkeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/Button";
import { confirm } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { notify } from "@/components/ui/Toast";
import {
  dropToOperation,
  type ProjectedDrop,
  projectCategoryDrop,
  type TreeRow,
  treeRows,
} from "@/lib/categories";
import { cn } from "@/lib/cn";
import { listItemMotion } from "@/lib/motion";
import { organizer, useOrganizeStatus } from "@/lib/organizer";

/** Static level slots for tree guide lines (up to MAX_CATEGORY_DEPTH - 1). */
const DEPTH_LEVELS = Array.from({ length: MAX_CATEGORY_DEPTH }, (_, i) => i);

/** Indentation of one tree level, in pixels (matches the horizontal snap step). */
const INDENT_PX = 24;
/** Left offset where depth-0 tree content starts (after row padding + fixed drag grip). */
const TREE_OFFSET_PX = 44;
/** Pointer movement needed before a press on the grip becomes a drag. */
const DRAG_THRESHOLD_PX = 4;
/** Hovering a collapsed category this long while dragging expands it. */
const AUTO_EXPAND_MS = 450;
/** Distance from viewport top/bottom edges that triggers gentle auto-scrolling. */
const EDGE_SCROLL_PX = 72;
/** Max pixels scrolled per animation frame while near a viewport edge. */
const EDGE_SCROLL_SPEED_PX = 10;

const DESCRIPTION =
  "用树形结构整理文章，拖动左侧手柄调整顺序与层级。设为私密的分类及其子分类不会公开到阅读端。";

type ModalState =
  | { readonly kind: "new"; readonly parent: Category | null }
  | { readonly kind: "edit"; readonly category: Category };

interface DragState {
  readonly activeId: string;
  readonly activeRow: TreeRow;
  readonly x: number;
  readonly y: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly drop: ProjectedDrop | null;
}

interface PendingDrag {
  readonly pointerId: number;
  readonly row: TreeRow;
  readonly startX: number;
  readonly startY: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  started: boolean;
}

export function CategoriesPage() {
  const query = useQuery(categoriesQuery);
  const status = useOrganizeStatus();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [modal, setModal] = useState<ModalState | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const rowNodes = useRef<Map<string, HTMLLIElement>>(new Map());
  const pendingRef = useRef<PendingDrag | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const expandTimerRef = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const scrollFrameRef = useRef<number | null>(null);
  const pointerYRef = useRef(0);

  const overview = query.data;
  const categories = overview?.categories ?? [];

  // While dragging a category, its subtree collapses into the floating card.
  const effectiveCollapsed = drag ? new Set([...collapsed, drag.activeId]) : collapsed;
  const visibleRows = overview ? treeRows(overview, effectiveCollapsed) : [];
  const remainingRows = drag
    ? visibleRows.filter((row) => row.category.id !== drag.activeId)
    : visibleRows;

  // Keep latest values reachable from window drag listeners without re-binding mid-drag.
  const latestRef = useRef({ categories, remainingRows, collapsed });
  useEffect(() => {
    latestRef.current = { categories, remainingRows, collapsed };
  });

  const clearAutoExpand = () => {
    if (!expandTimerRef.current) return;
    clearTimeout(expandTimerRef.current.timer);
    expandTimerRef.current = null;
  };

  const stopAutoScroll = () => {
    if (scrollFrameRef.current === null) return;
    cancelAnimationFrame(scrollFrameRef.current);
    scrollFrameRef.current = null;
  };

  const cleanupDrag = () => {
    clearAutoExpand();
    stopAutoScroll();
    pendingRef.current = null;
    dragRef.current = null;
    setDrag(null);
  };

  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging) return;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [isDragging]);

  // Ensure timers are cleared if the page unmounts mid-drag.
  useEffect(() => {
    return () => {
      if (expandTimerRef.current) clearTimeout(expandTimerRef.current.timer);
      if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current);
    };
  }, []);

  const toggleCollapsed = (id: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const expand = (id: string) => {
    setCollapsed((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  };

  const computeDrop = (clientX: number, clientY: number, pending: PendingDrag) => {
    const { categories: cats, remainingRows: rows, collapsed: col } = latestRef.current;
    let insertIndex = rows.length;
    let hoveredCollapsedId: string | null = null;

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row) continue;
      const element = rowNodes.current.get(row.category.id);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      if (
        clientY >= rect.top &&
        clientY <= rect.bottom &&
        row.hasChildren &&
        col.has(row.category.id)
      ) {
        hoveredCollapsedId = row.category.id;
      }
      if (clientY < rect.top + rect.height / 2) {
        insertIndex = i;
        break;
      }
    }

    if (hoveredCollapsedId) {
      if (expandTimerRef.current?.id !== hoveredCollapsedId) {
        clearAutoExpand();
        const targetId = hoveredCollapsedId;
        expandTimerRef.current = {
          id: targetId,
          timer: setTimeout(() => {
            expandTimerRef.current = null;
            expand(targetId);
          }, AUTO_EXPAND_MS),
        };
      }
    } else {
      clearAutoExpand();
    }

    return projectCategoryDrop({
      categories: cats,
      remaining: rows,
      collapsed: col,
      activeId: pending.row.category.id,
      originalDepth: pending.row.depth,
      insertIndex,
      deltaX: clientX - pending.startX,
      indentPx: INDENT_PX,
    });
  };

  const startAutoScrollLoop = () => {
    if (scrollFrameRef.current !== null) return;
    const step = () => {
      if (!pendingRef.current?.started) {
        scrollFrameRef.current = null;
        return;
      }
      const y = pointerYRef.current;
      let delta = 0;
      if (y < EDGE_SCROLL_PX) {
        delta = -Math.ceil(((EDGE_SCROLL_PX - y) / EDGE_SCROLL_PX) * EDGE_SCROLL_SPEED_PX);
      } else if (y > window.innerHeight - EDGE_SCROLL_PX) {
        delta = Math.ceil(
          ((y - (window.innerHeight - EDGE_SCROLL_PX)) / EDGE_SCROLL_PX) * EDGE_SCROLL_SPEED_PX,
        );
      }
      if (delta !== 0) window.scrollBy(0, delta);
      scrollFrameRef.current = requestAnimationFrame(step);
    };
    scrollFrameRef.current = requestAnimationFrame(step);
  };

  const startGripDrag = (event: ReactPointerEvent<HTMLButtonElement>, row: TreeRow) => {
    if (event.button !== 0) return;
    const rowElement = rowNodes.current.get(row.category.id);
    if (!rowElement) return;
    const rect = rowElement.getBoundingClientRect();

    const pending: PendingDrag = {
      pointerId: event.pointerId,
      row,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: Math.min(Math.max(event.clientX - rect.left, 16), 240),
      offsetY: event.clientY - rect.top,
      width: rect.width,
      started: false,
    };
    pendingRef.current = pending;
    pointerYRef.current = event.clientY;

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pending.pointerId) return;
      pointerYRef.current = moveEvent.clientY;
      if (!pending.started) {
        const moved = Math.hypot(
          moveEvent.clientX - pending.startX,
          moveEvent.clientY - pending.startY,
        );
        if (moved < DRAG_THRESHOLD_PX) return;
        pending.started = true;
        startAutoScrollLoop();
      }
      const drop = computeDrop(moveEvent.clientX, moveEvent.clientY, pending);
      const next: DragState = {
        activeId: pending.row.category.id,
        activeRow: pending.row,
        x: moveEvent.clientX,
        y: moveEvent.clientY,
        offsetX: pending.offsetX,
        offsetY: pending.offsetY,
        width: pending.width,
        drop,
      };
      dragRef.current = next;
      setDrag(next);
    };

    const detach = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKeyDown);
    };

    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pending.pointerId) return;
      detach();
      const finished = dragRef.current;
      cleanupDrag();
      if (!finished?.drop || finished.drop.unchanged) return;
      if (finished.drop.parentId) expand(finished.drop.parentId);
      void organizer.enqueue([dropToOperation(finished.activeId, finished.drop)]);
    };

    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pending.pointerId) return;
      detach();
      cleanupDrag();
    };

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      detach();
      cleanupDrag();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKeyDown);
  };

  async function removeCategory(row: TreeRow) {
    if (row.ownCount > 0) {
      notify.error(
        `分类“${row.category.name}”里还有 ${row.ownCount} 篇文章，先把它们移到别的分类再删除`,
      );
      return;
    }
    const ok = await confirm({
      title: `删除分类“${row.category.name}”？`,
      description: row.hasChildren ? "它的子分类会移到上一级。" : "",
      confirmLabel: "删除分类",
      tone: "danger",
    });
    if (!ok) return;
    void organizer.enqueue([{ type: "deleteCategory", id: row.category.id }]);
  }

  const togglePrivate = (category: Category) => {
    void organizer.enqueue([
      { type: "updateCategory", id: category.id, private: !category.private },
    ]);
  };

  const headerActions = (
    <>
      <SyncStatus status={status} />
      <Button
        variant="primary"
        icon={<Plus />}
        onClick={() => setModal({ kind: "new", parent: null })}
      >
        新建分类
      </Button>
    </>
  );

  if (query.isPending) {
    return (
      <PageContainer>
        <PageHeader title="分类" description={DESCRIPTION} actions={headerActions} />
        <ListSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (query.isError) {
    return (
      <PageContainer>
        <PageHeader title="分类" description={DESCRIPTION} actions={headerActions} />
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </PageContainer>
    );
  }

  const targetParent = drag?.drop?.parentId
    ? (categories.find((c) => c.id === drag.drop?.parentId) ?? null)
    : null;

  return (
    <PageContainer>
      <PageHeader title="分类" description={DESCRIPTION} actions={headerActions} />

      {categories.length === 0 ? (
        <p className="border-t border-border-subtle py-16 text-center text-small text-fg-faint">
          还没有分类，点右上角创建第一个。
        </p>
      ) : (
        <div className="relative">
          <ul className="divide-y divide-border-subtle border-y border-border-subtle">
            <AnimatePresence initial={false}>
              {visibleRows.map((row) => {
                const isDragged = drag?.activeId === row.category.id;
                const isTargetParent = drag?.drop?.parentId === row.category.id;
                const remainingIndex = drag
                  ? remainingRows.findIndex((r) => r.category.id === row.category.id)
                  : -1;
                const showBeforeLine =
                  drag?.drop !== null &&
                  drag?.drop !== undefined &&
                  !isDragged &&
                  remainingIndex === drag.drop.insertIndex;
                const showAfterLine =
                  drag?.drop !== null &&
                  drag?.drop !== undefined &&
                  !isDragged &&
                  remainingIndex === remainingRows.length - 1 &&
                  drag.drop.insertIndex === remainingRows.length;

                return (
                  <motion.li
                    key={row.category.id}
                    ref={(node) => {
                      if (node) rowNodes.current.set(row.category.id, node);
                      else rowNodes.current.delete(row.category.id);
                    }}
                    {...listItemMotion}
                    className={cn(
                      "group relative flex min-h-12 items-center gap-2 px-2 transition-colors duration-150",
                      isDragged
                        ? "bg-surface/80 opacity-40"
                        : isTargetParent
                          ? "bg-surface-hover/85"
                          : "hover:bg-surface-hover/55",
                    )}
                  >
                    {showBeforeLine && drag?.drop && (
                      <DropIndicator edge="top" depth={drag.drop.depth} />
                    )}
                    {showAfterLine && drag?.drop && (
                      <DropIndicator edge="bottom" depth={drag.drop.depth} />
                    )}
                    {isTargetParent && (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-focus"
                      />
                    )}

                    <button
                      type="button"
                      aria-label={`拖动“${row.category.name}”调整顺序或层级`}
                      onPointerDown={(event) => startGripDrag(event, row)}
                      className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-fg-faint transition-colors outline-none hover:bg-surface-hover hover:text-fg-muted focus-visible:ring-2 focus-visible:ring-focus-ring active:cursor-grabbing"
                    >
                      <GripVertical className="size-4" />
                    </button>

                    <div className="flex shrink-0 items-center self-stretch">
                      {row.depth > 0 && (
                        <div className="flex shrink-0 items-center self-stretch" aria-hidden>
                          {DEPTH_LEVELS.slice(0, row.depth).map((level) => (
                            <span
                              key={level}
                              className="relative flex h-full shrink-0 items-center justify-center"
                              style={{ width: `${INDENT_PX}px` }}
                            >
                              <span className="h-full w-px bg-border-subtle" />
                            </span>
                          ))}
                        </div>
                      )}
                      <button
                        type="button"
                        aria-label={collapsed.has(row.category.id) ? "展开子分类" : "收起子分类"}
                        onClick={() => toggleCollapsed(row.category.id)}
                        className={cn(
                          "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-fg-faint transition-colors outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring",
                          !row.hasChildren && "pointer-events-none invisible",
                        )}
                      >
                        <ChevronRight
                          className={cn(
                            "size-3.5 transition-transform duration-150",
                            !collapsed.has(row.category.id) && "rotate-90",
                          )}
                        />
                      </button>
                    </div>

                    <Folder className="size-4 shrink-0 text-fg-faint" aria-hidden />

                    <div className="flex min-w-0 flex-1 items-baseline gap-2.5 py-2.5">
                      <span className="truncate text-body font-medium text-fg">
                        {row.category.name}
                      </span>
                      <span className="hidden truncate font-mono text-caption text-fg-faint sm:inline">
                        /categories/{row.category.slug}
                      </span>
                      {row.inherited && !row.category.private && (
                        <span className="hidden shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-caption text-fg-faint md:inline">
                          继承私密
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        to="/"
                        search={{ category: row.category.id }}
                        title={`查看“${row.category.name}”下的文章`}
                        className="rounded-md px-2 py-1 text-caption text-fg-muted tabular-nums transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring"
                      >
                        {row.total} 篇
                      </Link>

                      <QuickPrivateToggle
                        category={row.category}
                        inherited={row.inherited}
                        onToggle={() => togglePrivate(row.category)}
                      />

                      <Menu>
                        <MenuTrigger asChild>
                          <IconButton
                            size="sm"
                            label={`“${row.category.name}”的更多操作`}
                            icon={<Ellipsis />}
                            className="opacity-70 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                          />
                        </MenuTrigger>
                        <MenuContent align="end">
                          <MenuItem
                            disabled={row.depth + 1 >= MAX_CATEGORY_DEPTH}
                            onSelect={() => setModal({ kind: "new", parent: row.category })}
                          >
                            <FolderPlus />
                            新建子分类
                          </MenuItem>
                          <MenuItem
                            onSelect={() => setModal({ kind: "edit", category: row.category })}
                          >
                            <Pencil />
                            编辑
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem danger onSelect={() => void removeCategory(row)}>
                            <Trash2 />
                            删除分类
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {drag && drag.drop === null && (
            <p className="mt-2 text-caption text-warning-text">
              不能放到这里：子分类层级不能超过 {MAX_CATEGORY_DEPTH} 层。
            </p>
          )}
        </div>
      )}

      {drag &&
        createPortal(<DragPreviewCard drag={drag} targetParent={targetParent} />, document.body)}

      <CategoryDialog modal={modal} onClose={() => setModal(null)} onCreated={expand} />
    </PageContainer>
  );
}

function SyncStatus({ status }: { status: "idle" | "pending" | "syncing" }) {
  if (status === "idle") return null;
  if (status === "syncing") {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-caption text-fg-faint"
        aria-live="polite"
      >
        <span className="size-1.5 animate-pulse rounded-full bg-fg-muted" aria-hidden />
        正在同步…
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-caption text-fg-faint"
      aria-live="polite"
    >
      <span>稍后自动同步</span>
      <Button size="xs" variant="ghost" onClick={() => organizer.flush()}>
        立即同步
      </Button>
    </span>
  );
}

function QuickPrivateToggle({
  category,
  inherited,
  onToggle,
}: {
  category: Category;
  inherited: boolean;
  onToggle: () => void;
}) {
  const own = category.private;
  const title = own
    ? inherited
      ? "已设为私密（上级也私密），点击取消自身私密"
      : "私密分类，不会公开到阅读端，点击取消私密"
    : inherited
      ? "由上级继承为私密，点击额外锁定自身为私密"
      : "公开分类，点击设为私密";

  return (
    <button
      type="button"
      aria-pressed={own}
      aria-label={own ? `取消“${category.name}”私密` : `将“${category.name}”设为私密`}
      title={title}
      onClick={onToggle}
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-caption transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
        own
          ? "bg-surface-active text-fg hover:bg-border"
          : inherited
            ? "text-fg-faint hover:bg-surface-hover hover:text-fg-muted"
            : "text-fg-faint hover:bg-surface-hover hover:text-fg",
      )}
    >
      {own ? (
        <Lock className="size-3.5 shrink-0" />
      ) : inherited ? (
        <Lock className="size-3.5 shrink-0 opacity-65" />
      ) : (
        <LockOpen className="size-3.5 shrink-0" />
      )}
      <span className="hidden sm:inline">{own ? "私密" : "公开"}</span>
    </button>
  );
}

function DropIndicator({ edge, depth }: { edge: "top" | "bottom"; depth: number }) {
  const leftPx = TREE_OFFSET_PX + depth * INDENT_PX;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute right-2 z-20 flex items-center transition-[left] duration-120 ease-out",
        edge === "top" ? "-top-px -translate-y-1/2" : "-bottom-px translate-y-1/2",
      )}
      style={{ left: `${leftPx}px` }}
    >
      <span className="size-2 shrink-0 rounded-full border-2 border-focus bg-canvas" />
      <span className="h-0.5 flex-1 rounded-full bg-focus" />
    </div>
  );
}

function DragPreviewCard({
  drag,
  targetParent,
}: {
  drag: DragState;
  targetParent: Category | null;
}) {
  const { activeRow, drop } = drag;
  const targetLabel = !drop
    ? "超出层级上限"
    : targetParent
      ? `归入 ${targetParent.name}`
      : "顶层分类";

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-50 flex items-center gap-2 rounded-lg border border-border-strong bg-elevated px-3 py-2.5 shadow-popover"
      style={{
        width: `${Math.min(drag.width, 380)}px`,
        transform: `translate3d(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px, 0) scale(1.01)`,
      }}
    >
      <GripVertical className="size-4 shrink-0 text-fg-muted" />
      <Folder className="size-4 shrink-0 text-fg-muted" />
      <span className="min-w-0 flex-1 truncate text-small font-medium text-fg">
        {activeRow.category.name}
      </span>
      {activeRow.descendantCount > 0 && (
        <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-caption text-fg-muted">
          +{activeRow.descendantCount} 子分类
        </span>
      )}
      <span
        className={cn(
          "shrink-0 rounded-sm px-1.5 py-0.5 text-caption",
          !drop ? "bg-warning-soft text-warning-text" : "bg-surface text-fg-muted",
        )}
      >
        {targetLabel}
      </span>
    </div>
  );
}

function CategoryDialog({
  modal,
  onClose,
  onCreated,
}: {
  modal: ModalState | null;
  onClose: () => void;
  onCreated: (parentId: string) => void;
}) {
  const title =
    modal === null
      ? ""
      : modal.kind === "edit"
        ? "编辑分类"
        : modal.parent
          ? `在“${modal.parent.name}”下新建子分类`
          : "新建分类";

  return (
    <Dialog
      open={modal !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      className="max-w-sm"
    >
      {modal && (
        <CategoryDialogForm
          key={
            modal.kind === "edit"
              ? `edit:${modal.category.id}`
              : `new:${modal.parent?.id ?? "root"}`
          }
          initial={
            modal.kind === "edit"
              ? { name: modal.category.name, slug: modal.category.slug }
              : { name: "", slug: newId().slice(0, 8) }
          }
          onCancel={onClose}
          onSubmit={({ name, slug }) => {
            onClose();
            if (modal.kind === "edit") {
              void organizer.enqueue([
                { type: "updateCategory", id: modal.category.id, name, slug },
              ]);
              return;
            }
            if (modal.parent) onCreated(modal.parent.id);
            void organizer.enqueue([
              {
                type: "createCategory",
                id: newId(),
                name,
                slug,
                parent: modal.parent?.id ?? null,
                index: Number.MAX_SAFE_INTEGER,
              },
            ]);
          }}
        />
      )}
    </Dialog>
  );
}

function CategoryDialogForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: { readonly name: string; readonly slug: string };
  onSubmit: (value: { name: string; slug: string }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const slugInvalid = !SLUG_PATTERN.test(slug);
  const ready = name.trim() !== "" && !slugInvalid;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSubmit({ name: name.trim(), slug });
      }}
    >
      <Field label="名称">
        <Input
          value={name}
          maxLength={40}
          autoFocus
          placeholder="比如：后端"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field
        label="链接名"
        hint={`/categories/${slug || "…"}`}
        error={slug && slugInvalid ? "只能用小写字母、数字和单个连字符" : undefined}
      >
        <Input
          value={slug}
          aria-invalid={slugInvalid}
          className="font-mono"
          onChange={(event) => setSlug(event.target.value.trim().toLowerCase())}
        />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          取消
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={!ready}>
          保存
        </Button>
      </div>
    </form>
  );
}
