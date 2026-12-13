import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import {
  type Availability,
  attachInstruction,
  extractInstruction,
  type Operation,
} from "@atlaskit/pragmatic-drag-and-drop-hitbox/list-item";
import { newId } from "@blog/content/id";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Ellipsis, FolderPlus, Lock, LockOpen, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { categoriesQuery, keys, queryClient } from "@/api/queries";
import type { Category, CategoryOverview } from "@/api/types";
import { confirm } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/Popover";
import { notify } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { organizer, useOrganizeStatus } from "@/lib/organizer";
import {
  type DropPlace,
  fitsUnder,
  isDragData,
  isWithin,
  moveCategoryTo,
  type TreeRow,
  treeRows,
} from "./categories";
import { CategoryForm } from "./CategoryForm";

/** Indentation of one level, in rem. */
const INDENT_REM = 0.875;

const currentCategories = (): readonly Category[] =>
  queryClient.getQueryData<CategoryOverview>(keys.categories)?.categories ?? [];

/**
 * The category tree beside the post list (Design 07): choosing a category filters the list,
 * posts and categories are dropped onto it, and changes go out through the organize queue.
 * `selected` is a category id, or undefined for every post. Posts dropped on `postsLink` (the
 * sidebar's "文章") leave their category.
 */
export function CategoryTree({
  selected,
  onSelect,
  postsLink = null,
}: {
  selected: string | undefined;
  onSelect: (category: string | undefined) => void;
  postsLink?: HTMLElement | null;
}) {
  const query = useQuery(categoriesQuery);
  const status = useOrganizeStatus();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const overview = query.data;
  const rows = overview ? treeRows(overview, collapsed) : [];
  useEffect(() => {
    if (!postsLink) return;
    const over = (on: boolean) => {
      if (on) postsLink.dataset.dropOver = "";
      else delete postsLink.dataset.dropOver;
    };
    return dropTargetForElements({
      element: postsLink,
      canDrop: ({ source }) => isDragData(source.data) && source.data.kind === "posts",
      onDragEnter: () => over(true),
      onDragLeave: () => over(false),
      onDrop: ({ source }) => {
        over(false);
        if (isDragData(source.data) && source.data.kind === "posts") {
          void organizer.enqueue([
            { type: "movePosts", ids: [...source.data.ids], category: null },
          ]);
        }
      },
    });
  }, [postsLink]);

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <nav aria-label="分类" className="space-y-1 text-small">
      <div className="flex items-center justify-between gap-2 px-2 pb-1">
        <span className="text-caption font-semibold text-fg-faint">分类</span>
        <span className="flex items-center gap-1">
          <span className="text-caption text-fg-faint" aria-live="polite">
            {status === "syncing" ? "同步中…" : ""}
          </span>
          <Popover open={creating} onOpenChange={setCreating}>
            <PopoverAnchor asChild>
              <IconButton
                size="sm"
                label="新建分类"
                icon={<FolderPlus />}
                onClick={() => setCreating(true)}
              />
            </PopoverAnchor>
            <PopoverContent align="end">
              <CategoryForm
                title="新建分类"
                initial={{ name: "", slug: newId().slice(0, 8) }}
                onCancel={() => setCreating(false)}
                onSubmit={({ name, slug }) => {
                  setCreating(false);
                  void organizer.enqueue([
                    {
                      type: "createCategory",
                      id: newId(),
                      name,
                      slug,
                      parent: null,
                      index: Number.MAX_SAFE_INTEGER,
                    },
                  ]);
                }}
              />
            </PopoverContent>
          </Popover>
        </span>
      </div>
      <ul>
        {rows.map((row) => (
          <CategoryRow
            key={row.category.id}
            row={row}
            open={!collapsed.has(row.category.id)}
            ownCount={overview?.counts[row.category.id] ?? 0}
            active={selected === row.category.id}
            // Choosing the chosen one again goes back to every post.
            onSelect={() => onSelect(selected === row.category.id ? undefined : row.category.id)}
            onToggle={() => toggle(row.category.id)}
            onDeleted={() => {
              if (selected === row.category.id) onSelect(undefined);
            }}
          />
        ))}
      </ul>
      {overview && overview.categories.length === 0 && (
        <p className="px-2 py-2 text-caption text-fg-faint">
          还没有分类。点上面的 <FolderPlus className="inline size-3" aria-hidden />{" "}
          新建一个，再把文章拖进去；拖回“文章”就是移出分类。
        </p>
      )}
    </nav>
  );
}

const rowClass = (active: boolean) =>
  cn(
    "group relative flex h-8 items-center gap-1.5 rounded-md pr-1 transition-colors",
    active ? "bg-surface-active text-fg" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
  );

function CategoryRow({
  row,
  open,
  ownCount,
  active,
  onSelect,
  onToggle,
  onDeleted,
}: {
  row: TreeRow;
  open: boolean;
  ownCount: number;
  active: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onDeleted: () => void;
}) {
  const { category } = row;
  const ref = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<DropPlace | null>(null);
  const [dragging, setDragging] = useState(false);
  const [form, setForm] = useState<"new" | "edit" | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const placeOf = (data: Record<string | symbol, unknown>): DropPlace | null => {
      const instruction = extractInstruction(data);
      if (!instruction || instruction.blocked) return null;
      if (instruction.operation === "combine") return "inside";
      return instruction.operation === "reorder-before" ? "before" : "after";
    };
    return combine(
      draggable({
        element,
        getInitialData: () => ({ kind: "category", id: category.id }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) =>
          isDragData(source.data) &&
          (source.data.kind === "posts" ||
            !isWithin(currentCategories(), category.id, source.data.id)),
        getData: ({ input, element: target, source }) => {
          const data = source.data;
          const categories = currentCategories();
          const available = (fits: boolean): Availability => (fits ? "available" : "blocked");
          const operations: Partial<Record<Operation, Availability>> =
            isDragData(data) && data.kind === "category"
              ? {
                  "reorder-before": available(fitsUnder(categories, data.id, category.parent)),
                  "reorder-after": available(fitsUnder(categories, data.id, category.parent)),
                  combine: available(fitsUnder(categories, data.id, category.id)),
                }
              : { combine: "available" };
          return attachInstruction({ id: category.id }, { input, element: target, operations });
        },
        onDrag: ({ self }) => setDrop(placeOf(self.data)),
        onDragLeave: () => setDrop(null),
        onDrop: ({ self, source }) => {
          setDrop(null);
          const place = placeOf(self.data);
          if (!place || !isDragData(source.data)) return;
          if (source.data.kind === "posts") {
            void organizer.enqueue([
              { type: "movePosts", ids: [...source.data.ids], category: category.id },
            ]);
          } else {
            void organizer.enqueue([
              moveCategoryTo(currentCategories(), source.data.id, category, place),
            ]);
          }
        },
      }),
    );
  }, [category]);

  async function remove() {
    if (ownCount > 0) {
      notify.error(`分类“${category.name}”里还有 ${ownCount} 篇文章，先把它们移到别的分类再删除`);
      return;
    }
    const ok = await confirm({
      title: `删除分类“${category.name}”？`,
      description: row.hasChildren ? "它的子分类会移到上一级。" : "",
      confirmLabel: "删除",
      tone: "danger",
    });
    if (!ok) return;
    onDeleted();
    void organizer.enqueue([{ type: "deleteCategory", id: category.id }]);
  }

  return (
    <li>
      <Popover open={form !== null} onOpenChange={(next) => !next && setForm(null)}>
        <PopoverAnchor asChild>
          <div
            ref={ref}
            className={cn(
              rowClass(active),
              dragging && "opacity-50",
              drop === "inside" && "bg-accent/10 ring-2 ring-accent",
            )}
            style={{ paddingLeft: `${row.depth * INDENT_REM}rem` }}
          >
            {drop === "before" && <DropLine edge="top" />}
            {drop === "after" && <DropLine edge="bottom" />}
            <button
              type="button"
              aria-label={open ? "收起" : "展开"}
              onClick={onToggle}
              className={cn(
                "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-fg-faint outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring",
                !row.hasChildren && "invisible",
              )}
            >
              <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
            </button>
            <button
              type="button"
              onClick={onSelect}
              aria-current={active ? "true" : undefined}
              className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <span className="truncate">{category.name}</span>
              {row.private && <PrivateMark own={category.private} inherited={row.inherited} />}
            </button>
            <span className="text-caption text-fg-faint tabular-nums group-hover:hidden">
              {row.total}
            </span>
            <Menu>
              <MenuTrigger asChild>
                <IconButton
                  size="sm"
                  label={`“${category.name}”的操作`}
                  icon={<Ellipsis />}
                  className="hidden group-hover:inline-flex focus-visible:inline-flex data-[state=open]:inline-flex"
                />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onSelect={() => setForm("new")}>
                  <FolderPlus />
                  新建子分类
                </MenuItem>
                <MenuItem onSelect={() => setForm("edit")}>
                  <Pencil />
                  修改
                </MenuItem>
                {/* Under a private category this sets its own choice, which applies once the
                    category above turns public. */}
                <MenuItem
                  onSelect={() =>
                    void organizer.enqueue([
                      { type: "updateCategory", id: category.id, private: !category.private },
                    ])
                  }
                >
                  {category.private ? <LockOpen /> : <Lock />}
                  {category.private ? "取消私密" : "设为私密"}
                  {row.inherited && (
                    <span className="ml-auto pl-3 text-caption text-fg-faint">上级已私密</span>
                  )}
                </MenuItem>
                <MenuSeparator />
                <MenuItem danger onSelect={() => void remove()}>
                  <Trash2 />
                  删除分类
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </PopoverAnchor>
        <PopoverContent align="start">
          {form === "edit" && (
            <CategoryForm
              title="修改分类"
              initial={category}
              onCancel={() => setForm(null)}
              onSubmit={({ name, slug }) => {
                setForm(null);
                void organizer.enqueue([{ type: "updateCategory", id: category.id, name, slug }]);
              }}
            />
          )}
          {form === "new" && (
            <CategoryForm
              title={`在“${category.name}”下新建`}
              initial={{ name: "", slug: newId().slice(0, 8) }}
              onCancel={() => setForm(null)}
              onSubmit={({ name, slug }) => {
                setForm(null);
                void organizer.enqueue([
                  {
                    type: "createCategory",
                    id: newId(),
                    name,
                    slug,
                    parent: category.id,
                    index: Number.MAX_SAFE_INTEGER,
                  },
                ]);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </li>
  );
}

/**
 * The lock beside a private category: solid when it is private by itself (it stays private
 * once the category above turns public), faint when only the category above makes it private.
 */
export function PrivateMark({ own, inherited }: { own: boolean; inherited: boolean }) {
  const label = own ? (inherited ? "私密（上级也私密）" : "私密") : "私密（由上级决定）";
  return (
    <Lock
      className={cn("size-3 shrink-0", own ? "text-fg-muted" : "text-fg-faint opacity-70")}
      aria-label={label}
    />
  );
}

function DropLine({ edge }: { edge: "top" | "bottom" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute right-0 left-0 h-0.5 rounded-full bg-accent",
        edge === "top" ? "-top-px" : "-bottom-px",
      )}
    />
  );
}
