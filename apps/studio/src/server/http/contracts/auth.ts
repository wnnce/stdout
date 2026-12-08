import { z } from "zod";
import { jsonContent, noContentResponse, defineRoute } from "./common";

const TAGS = ["Auth"];

const redirectResponse = (description: string) =>
  ({
    description,
    headers: z.object({ Location: z.string() }),
  }) as const;

export const getSessionRoute = defineRoute("public", {
  method: "get",
  path: "/auth/session",
  tags: TAGS,
  summary: "Whether login is on, and who is logged in",
  responses: {
    200: jsonContent(
      z
        .object({
          mode: z.enum(["github", "off"]),
          user: z.object({ login: z.string(), githubId: z.number().int() }).nullable(),
        })
        .meta({ id: "AuthSession" }),
      "The login state",
    ),
  },
});

export const loginRoute = defineRoute("public", {
  method: "get",
  path: "/auth/login",
  tags: TAGS,
  summary: "Start logging in with GitHub (a page navigation, not a fetch)",
  request: { query: z.object({ next: z.string().max(500).optional() }) },
  responses: { 302: redirectResponse("To GitHub, or to `next` when login is off") },
});

export const callbackRoute = defineRoute("public", {
  method: "get",
  path: "/auth/callback",
  tags: TAGS,
  summary: "Where GitHub sends the browser back after authorizing",
  request: {
    query: z.object({
      code: z.string().max(200).optional(),
      state: z.string().max(200).optional(),
      error: z.string().max(200).optional(),
    }),
  },
  responses: { 302: redirectResponse("To the page that asked for login, or /login?error=…") },
});

export const logoutRoute = defineRoute("public", {
  method: "post",
  path: "/auth/logout",
  tags: TAGS,
  summary: "End this browser's session",
  responses: { 204: noContentResponse },
});

export const logoutEverywhereRoute = defineRoute("owner", {
  method: "post",
  path: "/auth/logout-everywhere",
  tags: TAGS,
  summary: "End every session, on every device",
  responses: { 204: noContentResponse },
});
