import { useEffect } from "react";
import { navigate } from "@/lib/router";
import { useSession } from "@/lib/useSession";

const ERRORS: Record<string, string> = {
  login_not_allowed: "这个 GitHub 账号不能登录这个 studio。",
  login_failed: "GitHub 登录没有完成，请重试。",
  too_many_requests: "尝试太频繁，请稍后再试。",
};

/** Login with GitHub. Already logged in (or login off): straight on to where the author was going. */
export function LoginPage() {
  const params = new URLSearchParams(location.search);
  const next = params.get("next") ?? "/";
  const error = params.get("error");
  const session = useSession();
  const loggedIn = session !== null && (session.mode === "off" || session.user !== null);
  useEffect(() => {
    if (loggedIn) navigate(next.startsWith("/") && !next.startsWith("//") ? next : "/", true);
  }, [loggedIn, next]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-border-subtle bg-surface p-8">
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
      </div>
    </main>
  );
}
