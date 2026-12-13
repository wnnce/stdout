/**
 * The frame around every page but the login: a collapsible workbench sidebar with an animated
 * vertical tab indicator (a compact header bar on mobile), a thin activity bar while anything
 * loads, and smooth page fade transitions.
 */
import { useIsFetching, useIsMutating, useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Bug,
  Check,
  ChevronsUpDown,
  CircleUser,
  ExternalLink,
  FileText,
  Info,
  KeyRound,
  Layers,
  Link2,
  LogOut,
  Megaphone,
  Monitor,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  Terminal,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, type Ref, useState } from "react";
import { errorMessage } from "@/api/client";
import { keys, sessionQuery, statusQuery } from "@/api/queries";
import type { StudioStatus } from "@/api/types";
import { confirm } from "@/components/ui/ConfirmDialog";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { notify } from "@/components/ui/Toast";
import { SidebarSlotContext } from "@/components/SidebarSlot";
import { cn } from "@/lib/cn";
import { logout } from "@/lib/session";
import { type ThemeChoice, useTheme } from "@/lib/theme";
import { useMediaQuery } from "@/lib/useMediaQuery";

/** The sidebar shows from `md` up (see the `aside` below). */
const SIDEBAR_QUERY = "(min-width: 48rem)";

const THEME_OPTIONS = [
  { value: "auto", label: "跟随系统", icon: Monitor },
  { value: "light", label: "浅色模式", icon: Sun },
  { value: "dark", label: "深色模式", icon: Moon },
] as const satisfies readonly { value: ThemeChoice; label: string; icon: typeof Monitor }[];

const SIDEBAR_STORAGE_KEY = "studio:sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage may be unavailable in private mode.
  }
}

const NAV_GROUPS = [
  {
    label: "内容",
    items: [
      { to: "/", label: "文章", icon: FileText },
      { to: "/notes", label: "随记", icon: NotebookPen },
      { to: "/series", label: "系列", icon: Layers },
      { to: "/about", label: "关于页", icon: Info },
    ],
  },
  {
    label: "站点",
    items: [
      { to: "/links", label: "友链", icon: Link2 },
      { to: "/notices", label: "公告", icon: Megaphone },
      { to: "/settings", label: "站点设置", icon: Settings },
      { to: "/api-keys", label: "API Key", icon: KeyRound },
    ],
  },
] as const;

type NavItem = (typeof NAV_GROUPS)[number]["items"][number];

const ALL_NAV: readonly NavItem[] = NAV_GROUPS.flatMap<NavItem>((group) => group.items);

/** Whether a nav item is the current section: "文章" also covers the editor. */
function isActive(to: string, pathname: string): boolean {
  if (to === "/") return pathname === "/" || pathname.startsWith("/posts/");
  return pathname === to || pathname.startsWith(`${to}/`);
}

const DEPLOY: Record<string, { text: string; tone: string }> = {
  queued: { text: "排队构建", tone: "bg-warning-text" },
  running: { text: "正在构建", tone: "bg-warning-text" },
  success: { text: "已上线", tone: "bg-success-text" },
  failure: { text: "构建失败", tone: "bg-danger-text" },
  unknown: { text: "状态未知", tone: "bg-fg-faint" },
};

function deployOf(status: StudioStatus | undefined) {
  if (!status?.deploy) return null;
  return { ...(DEPLOY[status.deploy.state] ?? DEPLOY.unknown), url: status.deploy.url };
}

export function AppShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const session = useQuery(sessionQuery).data;
  const authOff = session?.mode === "off";
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // Where a page may render into the sidebar, while the sidebar shows it.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [postsLink, setPostsLink] = useState<HTMLElement | null>(null);
  const sidebarShown = useMediaQuery(SIDEBAR_QUERY) && !collapsed;
  const { choice, cycle } = useTheme();
  const themeOption = THEME_OPTIONS.find((item) => item.value === choice) ?? THEME_OPTIONS[0];
  const ThemeIcon = themeOption.icon;
  // The editor wants the width: the sidebar steps aside below 2xl so the inspector can dock at xl.
  const editing = pathname.startsWith("/posts/");

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsed(next);
      return next;
    });
  }

  return (
    <>
      <ActivityBar />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border-subtle bg-surface transition-[width] duration-200 ease-out md:flex",
          collapsed ? "w-14" : "w-56",
          editing && "md:hidden 2xl:flex",
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center",
            collapsed ? "justify-center px-2" : "justify-between px-3.5",
          )}
        >
          <Link
            to="/"
            title={collapsed ? "Studio" : undefined}
            aria-label={collapsed ? "Studio" : undefined}
            className="flex min-w-0 items-center gap-2 rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <Terminal className="size-4 shrink-0 text-fg" strokeWidth={2.25} />
            {!collapsed && (
              <span className="truncate text-body font-semibold tracking-tight text-fg">
                Studio
              </span>
            )}
          </Link>
          {!collapsed && authOff && (
            <span
              title="调试模式：未开启登录（STUDIO_AUTH=off），只能在受信任的网络里使用"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-1.5 py-0.5 text-caption font-medium text-warning-text"
            >
              <Bug className="size-3" />
              调试
            </span>
          )}
        </div>

        <nav
          aria-label="主导航"
          className={cn(
            "flex-1 overflow-y-auto py-2",
            collapsed ? "space-y-3 px-2" : "space-y-5 px-2.5",
          )}
        >
          {NAV_GROUPS.map((group, groupIndex) => (
            <div key={group.label} className="space-y-1">
              {collapsed ? (
                groupIndex > 0 && <div aria-hidden className="mx-1.5 mb-2 h-px bg-border-subtle" />
              ) : (
                <p className="px-3 pb-1 text-caption font-medium text-fg-faint">{group.label}</p>
              )}
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <Fragment key={item.to}>
                    <NavLink
                      item={item}
                      active={isActive(item.to, pathname)}
                      collapsed={collapsed}
                      {...(item.to === "/" ? { ref: setPostsLink } : {})}
                    />
                    {item.to === "/" && !collapsed && <div ref={setSlot} />}
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className={cn("shrink-0 space-y-0.5 pb-2", collapsed ? "px-2" : "px-2.5")}>
          <button
            type="button"
            onClick={cycle}
            title={`主题：${themeOption.label}（点击切换）`}
            aria-label={`切换主题，当前为${themeOption.label}`}
            className={cn(
              "flex h-8 w-full cursor-pointer items-center rounded-md text-small text-fg-faint transition-colors duration-150 outline-none hover:bg-surface-hover/70 hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4",
              collapsed ? "justify-center px-0" : "gap-2.5 pr-2.5 pl-3",
            )}
          >
            <ThemeIcon className="shrink-0" />
            {!collapsed && <span className="truncate">{themeOption.label}</span>}
          </button>
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "展开侧栏" : "收起侧栏"}
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
            className={cn(
              "flex h-8 w-full cursor-pointer items-center rounded-md text-small text-fg-faint transition-colors duration-150 outline-none hover:bg-surface-hover/70 hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring [&_svg]:size-4",
              collapsed ? "justify-center px-0" : "gap-2.5 pr-2.5 pl-3",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="shrink-0" />
            ) : (
              <>
                <PanelLeftClose className="shrink-0" />
                <span className="truncate">收起侧栏</span>
              </>
            )}
          </button>
        </div>

        <div
          className={cn(
            "shrink-0 border-t border-border-subtle",
            collapsed ? "flex justify-center p-2" : "p-2.5",
          )}
        >
          <AccountMenu compact={collapsed} side={collapsed ? "right" : "top"} />
        </div>
      </aside>

      <div
        className={cn(
          "min-h-dvh bg-canvas transition-[padding] duration-200 ease-out",
          collapsed ? "md:pl-14" : "md:pl-56",
          editing && (collapsed ? "md:pl-0 2xl:pl-14" : "md:pl-0 2xl:pl-56"),
        )}
      >
        <nav
          aria-label="移动端导航"
          className={cn(
            "sticky top-0 z-20 flex items-center gap-1 overflow-x-auto border-b border-border-subtle bg-surface/95 px-3 py-2 backdrop-blur-md md:hidden",
            editing && "hidden",
          )}
        >
          {ALL_NAV.map((item) => {
            const active = isActive(item.to, pathname);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "relative shrink-0 px-2.5 py-1.5 text-small transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                  active ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    aria-hidden
                    className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-fg"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                  />
                )}
              </Link>
            );
          })}
          <div className="ml-auto shrink-0 pl-1">
            <AccountMenu compact side="bottom" />
          </div>
        </nav>
        <SidebarSlotContext.Provider value={sidebarShown && slot ? { slot, postsLink } : null}>
          <PageTransition>
            <Outlet />
          </PageTransition>
        </SidebarSlotContext.Provider>
      </div>
    </>
  );
}

function NavLink({
  item,
  active,
  collapsed,
  ref,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  ref?: Ref<HTMLAnchorElement>;
}) {
  const Icon = item.icon;
  return (
    <Link
      ref={ref}
      to={item.to}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-8 items-center rounded-md text-small transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring data-[drop-over]:bg-accent/10 data-[drop-over]:ring-2 data-[drop-over]:ring-accent [&_svg]:size-4",
        collapsed ? "justify-center px-0" : "gap-2.5 pr-2.5 pl-3",
        active
          ? "font-medium text-fg hover:bg-surface-hover/70"
          : "text-fg-muted hover:bg-surface-hover/70 hover:text-fg [&_svg]:text-fg-faint hover:[&_svg]:text-fg-muted",
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-indicator"
          aria-hidden
          className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full bg-fg"
          transition={{ type: "spring", stiffness: 520, damping: 38 }}
        />
      )}
      <Icon className="shrink-0 transition-colors" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );
}

/**
 * The page, faded in when the route (or its parameters) changes; a new search alone keeps it.
 * Only opacity: a transform would make this box the frame of the page's fixed panels.
 */
function PageTransition({ children }: { children: React.ReactNode }) {
  const page = useRouterState({
    select: (state) => {
      const leaf = state.matches.at(-1);
      return leaf ? `${leaf.routeId}:${JSON.stringify(leaf.params)}` : "";
    },
  });
  return (
    <motion.div
      key={page}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

/**
 * A thin bar across the top while pages load, data is fetched or a change is saved. The deploy
 * state's polling does not count: it runs every minute and is nothing the author waits for.
 */
function ActivityBar() {
  const fetching = useIsFetching({ predicate: (query) => query.queryKey[0] !== keys.status[0] });
  const saving = useIsMutating();
  const navigating = useRouterState({ select: (state) => state.status === "pending" });
  const busy = fetching + saving > 0 || navigating;
  return (
    <AnimatePresence>
      {busy && (
        <motion.div
          key="activity"
          role="progressbar"
          aria-label="加载中"
          className="activity-bar fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.15 } }}
          exit={{ opacity: 0 }}
        />
      )}
    </AnimatePresence>
  );
}

/**
 * Who is logged in and how the site is doing, in one row; everything else (the repository,
 * uploads, the theme, logging out) is in its menu.
 */
function AccountMenu({
  compact = false,
  side = "top",
}: {
  compact?: boolean;
  side?: "top" | "right" | "bottom";
}) {
  const session = useQuery(sessionQuery).data;
  const status = useQuery(statusQuery).data;
  const { choice, setChoice } = useTheme();
  const login = session?.user?.login;
  const authOff = session?.mode === "off";
  const deploy = deployOf(status);
  const run = (everywhere: boolean) =>
    logout(everywhere).catch((error) => notify.error(errorMessage(error)));

  const subtitle = deploy
    ? `网站${deploy.text}`
    : status?.store === "github"
      ? status.repo
      : status?.store === "local"
        ? "本地目录"
        : null;

  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label="账号和站点状态"
          title={compact ? (login ?? "本地写作") : undefined}
          className={cn(
            "flex cursor-pointer items-center gap-2.5 rounded-md text-left text-small text-fg-muted transition-colors duration-150 outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus-ring",
            compact ? "size-9 justify-center" : "w-full px-2 py-2",
          )}
        >
          <span className="relative shrink-0">
            {login ? (
              <img
                src={`https://github.com/${login}.png?size=48`}
                alt=""
                className="size-7 rounded-full border border-border bg-surface-active"
              />
            ) : (
              <span className="flex size-7 items-center justify-center rounded-full border border-border bg-elevated text-fg-muted">
                <CircleUser className="size-4" />
              </span>
            )}
            {deploy && (
              <span
                className={cn(
                  "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-surface",
                  deploy.tone,
                )}
                title={`网站：${deploy.text}`}
              />
            )}
          </span>
          {!compact && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-small font-medium text-fg">
                  {login ?? "本地写作"}
                </span>
                {subtitle && (
                  <span className="block truncate text-caption text-fg-faint">{subtitle}</span>
                )}
              </span>
              <ChevronsUpDown className="size-3.5 shrink-0 text-fg-faint" />
            </>
          )}
        </button>
      </MenuTrigger>
      <MenuContent side={side} align={side === "top" ? "start" : "end"} className="w-64">
        {status && (
          <MenuLabel className="truncate">
            {status.store === "github" ? `GitHub · ${status.repo}` : "本地目录模式"}
          </MenuLabel>
        )}
        {authOff && (
          <MenuLabel className="text-warning-text">
            调试模式（STUDIO_AUTH=off），仅限受信任网络
          </MenuLabel>
        )}
        {deploy &&
          (deploy.url ? (
            <MenuItem asChild>
              <a href={deploy.url} target="_blank" rel="noreferrer">
                <span className={cn("size-2 rounded-full", deploy.tone)} />
                网站{deploy.text}
                <ExternalLink className="ml-auto" />
              </a>
            </MenuItem>
          ) : (
            <MenuLabel>网站{deploy.text}</MenuLabel>
          ))}
        {status && !status.media && (
          <MenuLabel className="text-warning-text">未配置 S3，不能上传图片</MenuLabel>
        )}
        <MenuSeparator />
        <MenuLabel>外观主题</MenuLabel>
        {THEME_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = choice === option.value;
          return (
            <MenuItem
              key={option.value}
              onSelect={(event) => {
                event.preventDefault();
                setChoice(option.value);
              }}
            >
              <Icon />
              {option.label}
              {active && <Check className="ml-auto text-fg" />}
            </MenuItem>
          );
        })}
        {login && (
          <>
            <MenuSeparator />
            <MenuItem onSelect={() => void run(false)}>
              <LogOut />
              退出登录
            </MenuItem>
            <MenuItem
              danger
              onSelect={() => {
                void confirm({
                  title: "让所有设备上的登录都失效？",
                  description: "当前及其他已登录设备都会退出登录。",
                  confirmLabel: "全部退出",
                  tone: "danger",
                }).then((ok) => {
                  if (ok) void run(true);
                });
              }}
            >
              所有设备退出
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
