import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useEffect } from "react";
import { sessionQuery } from "@/api/queries";

const route = getRouteApi("/login");

const ERRORS: Record<string, string> = {
  login_not_allowed: "这个 GitHub 账号不能登录这个 studio。",
  login_failed: "GitHub 登录没有完成，请重试。",
  too_many_requests: "尝试太频繁，请稍后再试。",
};

/** Only paths of the studio itself, never another site (`//x`). */
function safeNext(next: string | undefined): string {
  return next?.startsWith("/") && !next.startsWith("//") ? next : "/";
}

/** Login with GitHub. Already logged in (or login off): straight on to where the author was going. */
export function LoginPage() {
  const { next: requested, error } = route.useSearch();
  const navigate = route.useNavigate();
  const next = safeNext(requested);
  const session = useQuery(sessionQuery).data;
  const loggedIn = session !== undefined && (session.mode === "off" || session.user !== null);
  useEffect(() => {
    if (loggedIn) void navigate({ href: next, replace: true });
  }, [loggedIn, next, navigate]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="w-full max-w-sm space-y-6 rounded-lg border border-border-subtle bg-surface p-8"
      >
        <div className="space-y-1">
          <h1 className="text-heading font-semibold">Studio</h1>
          <p className="text-small text-fg-muted">用 GitHub 账号登录后才能写作和发布。</p>
        </div>
        {error && (
          <p role="alert" className="rounded-md bg-danger-soft p-3 text-small text-danger-text">
            {ERRORS[error] ?? "登录失败，请重试。"}
          </p>
        )}
        <a
          href={`/api/auth/login?next=${encodeURIComponent(next)}`}
          className="flex h-control w-full items-center justify-center rounded-md bg-accent text-small font-medium text-on-accent transition-colors hover:bg-accent-hover"
        >
          用 GitHub 登录
        </a>
      </motion.div>
    </main>
  );
}
