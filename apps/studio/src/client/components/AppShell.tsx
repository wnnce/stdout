/**
 * The frame around every page but the login: a fixed sidebar (a strip on phones), a thin bar at
 * the top while anything loads, and the page, which fades in when the route changes.
 */
import { useIsFetching, useIsMutating, useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  CircleUser,
  ExternalLink,
  FileText,
  Info,
  Link2,
  LogOut,
  Megaphone,
  Moon,
  NotebookPen,
  Settings,
  Sun,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { errorMessage } from "@/api/client";
import { keys, sessionQuery, statusQuery } from "@/api/queries";
import type { StudioStatus } from "@/api/types";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { cn } from "@/lib/cn";
import { logout } from "@/lib/session";
import { useDarkMode } from "@/lib/theme";

const NAV = [
  { to: "/", label: "文章", icon: FileText },
  { to: "/notes", label: "随记", icon: NotebookPen },
  { to: "/about", label: "关于页", icon: Info },
  { to: "/links", label: "友链", icon: Link2 },
  { to: "/notices", label: "公告", icon: Megaphone },
  { to: "/settings", label: "站点设置", icon: Settings },
] as const;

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
  // The editor wants the width: the sidebar steps aside below xl.
  const editing = pathname.startsWith("/posts/");
  return (
    <>
      <ActivityBar />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden w-52 flex-col border-r border-border-subtle bg-surface p-3 md:flex",
          editing && "md:hidden xl:flex",
        )}
      >
        <span className="mb-3 px-2 text-body font-semibold">Studio</span>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((item) => (
            <NavLink key={item.to} item={item} active={isActive(item.to, pathname)} />
          ))}
        </nav>
        <div className="mt-auto border-t border-border-subtle pt-2">
          <AccountMenu />
        </div>
      </aside>
      <div className={cn("md:pl-52", editing && "md:pl-0 xl:pl-52")}>
        <LoginOffBanner />
        <nav
          className={cn(
            "sticky top-0 z-20 flex items-center gap-1 overflow-x-auto border-b border-border-subtle bg-canvas p-2 md:hidden",
            editing && "hidden",
          )}
        >
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "shrink-0 rounded-md px-2.5 py-1 text-small text-fg-muted hover:bg-surface-hover",
                isActive(item.to, pathname) && "bg-surface-active text-fg",
              )}
            >
              {item.label}
            </Link>
          ))}
          <div className="ml-auto shrink-0">
            <AccountMenu compact />
          </div>
        </nav>
        <PageTransition>
          <Outlet />
        </PageTransition>
      </div>
    </>
  );
}

function NavLink({ item, active }: { item: (typeof NAV)[number]; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className={cn(
        "relative flex h-8 items-center gap-2 rounded-md px-2 text-small text-fg-muted transition-colors hover:text-fg [&_svg]:size-4",
        active ? "text-fg" : "hover:bg-surface-hover",
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-md bg-surface-active"
          transition={{ duration: 0.2, ease: "easeOut" }}
        />
      )}
      <Icon className="relative" />
      <span className="relative">{item.label}</span>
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
      transition={{ duration: 0.18, ease: "easeOut" }}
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
function AccountMenu({ compact = false }: { compact?: boolean }) {
  const session = useQuery(sessionQuery).data;
  const status = useQuery(statusQuery).data;
  const { dark, toggle } = useDarkMode();
  const login = session?.user?.login;
  const deploy = deployOf(status);
  const run = (everywhere: boolean) =>
    logout(everywhere).catch((error) => window.alert(errorMessage(error)));

  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label="账号和站点状态"
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-md text-small text-fg-muted transition-colors outline-none hover:bg-surface-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus",
            compact ? "h-control-sm px-1.5" : "h-10 w-full px-2",
          )}
        >
          {login ? (
            <img
              src={`https://github.com/${login}.png?size=48`}
              alt=""
              className="size-6 shrink-0 rounded-full bg-surface-active"
            />
          ) : (
            <CircleUser className="size-5 shrink-0" />
          )}
          {!compact && (
            <span className="min-w-0 flex-1 truncate text-left">{login ?? "未开启登录"}</span>
          )}
          {deploy && (
            <span
              className={cn("size-2 shrink-0 rounded-full", deploy.tone)}
              title={`网站：${deploy.text}`}
            />
          )}
        </button>
      </MenuTrigger>
      <MenuContent side="top" align={compact ? "end" : "start"} className="w-64">
        {status && (
          <MenuLabel className="truncate">
            {status.store === "github" ? `GitHub · ${status.repo}` : "本地目录"}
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
        <MenuItem
          onSelect={(event) => {
            event.preventDefault();
            toggle();
          }}
        >
          {dark ? <Sun /> : <Moon />}
          {dark ? "浅色模式" : "深色模式"}
        </MenuItem>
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
                if (window.confirm("让所有设备上的登录都失效？")) void run(true);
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

/** Shown on every page while STUDIO_AUTH=off: anyone who reaches the studio can publish. */
function LoginOffBanner() {
  const session = useQuery(sessionQuery).data;
  if (session?.mode !== "off") return null;
  return (
    <p
      role="status"
      className="bg-warning-soft px-4 py-1.5 text-center text-caption text-warning-text"
    >
      未开启登录（STUDIO_AUTH=off），只能在受信任的网络里使用
    </p>
  );
}
