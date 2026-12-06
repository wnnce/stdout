import type { MiddlewareHandler } from "hono";
import { TooManyRequestsError } from "../domain/errors";

/**
 * At most `limit` requests per `windowMs` through this middleware, counted together for every
 * client: it guards the login endpoints of a studio with one author, so one shared budget is
 * enough and needs no trust in forwarded client addresses.
 */
export function rateLimit(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): MiddlewareHandler {
  const now = options.now ?? Date.now;
  let windowStart = 0;
  let count = 0;
  return async (_c, next) => {
    const at = now();
    if (at - windowStart >= options.windowMs) {
      windowStart = at;
      count = 0;
    }
    count++;
    if (count > options.limit) throw new TooManyRequestsError("尝试太频繁，请稍后再试");
    await next();
  };
}
