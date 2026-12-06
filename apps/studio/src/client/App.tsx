import { FileText, Info, Link2, Megaphone, Moon, NotebookPen, Settings, Sun } from "lucide-react";
import { useState } from "react";
import { AccountStatus, LoginOffBanner } from "./components/AccountStatus";
import { DeployStatus } from "./components/DeployStatus";
import { cn } from "./lib/cn";
import { Link, match, usePath } from "./lib/router";
import { useSession } from "./lib/useSession";
import { AboutPage } from "./pages/AboutPage";
import { LinksPage } from "./pages/LinksPage";
import { LoginPage } from "./pages/LoginPage";
import { NotesPage } from "./pages/NotesPage";
import { NoticesPage } from "./pages/NoticesPage";
import { PostEditPage } from "./pages/PostEditPage";
import { PostsPage } from "./pages/PostsPage";
import { SettingsPage } from "./pages/SettingsPage";

const NAV = [
  {
    to: "/",
    label: "文章",
    icon: FileText,
    match: (p: string) => p === "/" || p.startsWith("/posts"),
  },
  { to: "/notes", label: "随记", icon: NotebookPen },
  { to: "/about", label: "关于页", icon: Info },
  { to: "/links", label: "友链", icon: Link2 },
  { to: "/notices", label: "公告", icon: Megaphone },
  { to: "/settings", label: "站点设置", icon: Settings },
];

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  return (
    <button
      type="button"
      onClick={() => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle("dark", next);
        try {
          localStorage.setItem("studio-theme", next ? "dark" : "light");
        } catch {}
      }}
      className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-small text-fg-muted hover:bg-surface-hover hover:text-fg [&_svg]:size-4"
    >
      {dark ? <Sun /> : <Moon />}
      {dark ? "浅色" : "深色"}
    </button>
  );
}

function Page({ path }: { path: string }) {
  const post = match("/posts/:id", path);
  if (post?.id) return <PostEditPage key={post.id} id={post.id} />;
  const pathname = path.split("?")[0];
  switch (pathname) {
    case "/":
      return <PostsPage />;
    case "/notes":
      return <NotesPage />;
    case "/about":
      return <AboutPage />;
    case "/links":
      return <LinksPage />;
    case "/notices":
      return <NoticesPage />;
    case "/settings":
      return <SettingsPage />;
    default:
      return <p className="p-8 text-fg-muted">页面不存在</p>;
  }
}

export function App() {
  const path = usePath();
  if (path.split("?")[0] === "/login") return <LoginPage />;
  return <Shell path={path} />;
}

function Shell({ path }: { path: string }) {
  const session = useSession();
  const editing = match("/posts/:id", path) !== null;
  return (
    <>
      <LoginOffBanner session={session} />
      <Layout path={path} editing={editing} session={session} />
    </>
  );
}

function Layout({
  path,
  editing,
  session,
}: {
  path: string;
  editing: boolean;
  session: ReturnType<typeof useSession>;
}) {
  return (
    <div className="flex min-h-dvh">
      <nav
        className={cn(
          "sticky top-0 hidden h-dvh w-52 shrink-0 flex-col gap-1 border-r border-border-subtle bg-surface p-3 md:flex",
          editing && "md:hidden xl:flex",
        )}
      >
        <span className="mb-3 px-2 text-body font-semibold">Studio</span>
        {NAV.map((item) => {
          const active = item.match ? item.match(path) : path.startsWith(item.to);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "flex h-8 items-center gap-2 rounded-md px-2 text-small text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg [&_svg]:size-4",
                active && "bg-surface-active text-fg",
              )}
            >
              <Icon />
              {item.label}
            </Link>
          );
        })}
        <div className="mt-auto space-y-2 border-t border-border-subtle pt-3">
          <AccountStatus session={session} />
          <DeployStatus />
          <ThemeToggle />
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        {/* Phones: the nav becomes a scrolling strip. */}
        <div
          className={cn(
            "flex gap-1 overflow-x-auto border-b border-border-subtle p-2 md:hidden",
            editing && "hidden",
          )}
        >
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="shrink-0 rounded-md px-2.5 py-1 text-small text-fg-muted hover:bg-surface-hover"
            >
              {item.label}
            </Link>
          ))}
        </div>
        <Page path={path} />
      </div>
    </div>
  );
}
