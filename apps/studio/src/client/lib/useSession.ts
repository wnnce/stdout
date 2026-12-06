import { useEffect, useState } from "react";
import { api, unwrap } from "@/api/client";
import type { AuthSession } from "@/api/types";

/** The login state: whether login is on and who is logged in; null while loading. */
export function useSession(): AuthSession | null {
  const [session, setSession] = useState<AuthSession | null>(null);
  useEffect(() => {
    unwrap(api.GET("/api/auth/session")).then(setSession, () => setSession(null));
  }, []);
  return session;
}

export async function logout(everywhere = false): Promise<void> {
  await unwrap(api.POST(everywhere ? "/api/auth/logout-everywhere" : "/api/auth/logout"));
  location.assign("/login");
}
