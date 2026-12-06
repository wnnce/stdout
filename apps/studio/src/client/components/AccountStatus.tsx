import { LogOut } from "lucide-react";
import { errorMessage } from "@/api/client";
import type { AuthSession } from "@/api/types";
import { logout } from "@/lib/useSession";

/** Who is logged in, with logout; nothing when login is off (the banner says so). */
export function AccountStatus({ session }: { session: AuthSession | null }) {
  if (!session?.user) return null;
  const run = (everywhere: boolean) =>
    logout(everywhere).catch((error) => window.alert(errorMessage(error)));
  return (
    <div className="space-y-1 px-2 text-caption text-fg-faint">
      <p className="truncate">GitHub · {session.user.login}</p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => void run(false)}
          className="flex cursor-pointer items-center gap-1 hover:text-fg"
        >
          <LogOut className="size-3" />
          退出登录
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm("让所有设备上的登录都失效？")) void run(true);
          }}
          className="cursor-pointer hover:text-fg"
        >
          所有设备退出
        </button>
      </div>
    </div>
  );
}

/** Shown on every page while STUDIO_AUTH=off: anyone who reaches the studio can publish. */
export function LoginOffBanner({ session }: { session: AuthSession | null }) {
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
