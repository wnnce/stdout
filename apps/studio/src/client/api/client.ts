import createClient from "openapi-fetch";
import type { paths } from "./schema.gen";

/** A failed API call: the HTTP status (0: no connection) and the server's error code. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * The typed API client; paths, parameters and bodies come from the server's contracts. Every
 * request carries `X-Studio: 1`: the server refuses writes without it, which keeps other sites
 * open in the same browser from posting to the studio.
 */
export const api = createClient<paths>({ baseUrl: "", headers: { "X-Studio": "1" } });

type Data<R> = R extends { data?: infer D } ? Exclude<D, undefined> : never;

/** Awaits a client call and returns its data, throwing `ApiError` for a failed request. */
export async function unwrap<R extends { data?: unknown; error?: unknown; response: Response }>(
  call: Promise<R>,
): Promise<Data<R>> {
  let result: R;
  try {
    result = await call;
  } catch {
    throw new ApiError("无法连接 studio 服务", 0);
  }
  const { data, error, response } = result;
  if (response.status === 401) sendToLogin();
  if (error !== undefined || !response.ok) {
    const body = (error ?? {}) as { error?: string; message?: string };
    throw new ApiError(
      body.message || `请求失败（${response.status}）`,
      response.status,
      body.error,
    );
  }
  return data as Data<R>;
}

/** The login page's address, coming back to the current page afterwards. */
export function loginPath(): string {
  return `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
}

/** No session (STUDIO_AUTH=github): leave for the login page, unless already there. */
function sendToLogin(): void {
  if (location.pathname !== "/login") location.assign(loginPath());
}

/** The message to show for any failure. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "出错了，请重试";
}
