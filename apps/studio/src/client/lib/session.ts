import { api, unwrap } from "@/api/client";

/** Ends this session (or every session) and leaves for the login page. */
export async function logout(everywhere = false): Promise<void> {
  await unwrap(api.POST(everywhere ? "/api/auth/logout-everywhere" : "/api/auth/logout"));
  location.assign("/login");
}
