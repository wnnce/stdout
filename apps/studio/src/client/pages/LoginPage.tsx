import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { ArrowRight, Terminal } from "lucide-react";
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
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="w-full max-w-xs space-y-6"
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-fg">
            <Terminal className="size-5 shrink-0" strokeWidth={2.25} />
            <h1 className="text-heading font-semibold tracking-tight">Studio</h1>
          </div>
          <p className="text-small text-fg-muted">使用授权的 GitHub 账号登录写作工作台。</p>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-md bg-danger-soft px-3 py-2 text-small text-danger-text"
          >
            {ERRORS[error] ?? "登录失败，请重试。"}
          </p>
        )}
        <a
          href={`/api/auth/login?next=${encodeURIComponent(next)}`}
          className="flex h-control w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-small font-medium text-on-accent transition-colors outline-none hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          用 GitHub 登录
          <ArrowRight className="size-4" />
        </a>
      </motion.div>
    </main>
  );
}
