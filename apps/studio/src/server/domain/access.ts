/**
 * Who is calling and what they may do (Design 06). Every request is made by a caller: the author
 * (logged in, or anyone when login is off) or an API key. Every route and MCP tool needs an access
 * level, and the levels include each other: publish ⊃ write ⊃ read.
 */

/** What an API key may do, lowest first; each level includes the ones before it. */
export const ACCESS_LEVELS = ["read", "write", "publish"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

/**
 * What a route needs: a level; `owner`, the author alone (managing API keys: a key never can);
 * or `public`, nothing at all (the login flow).
 */
export type RouteAccess = AccessLevel | "owner" | "public";
export const ROUTE_ACCESS: readonly RouteAccess[] = [...ACCESS_LEVELS, "owner", "public"];

export type Caller =
  /** The author: logged in with GitHub (`user`), or anyone when login is off (`user` null). */
  | {
      readonly kind: "author";
      readonly user: { readonly login: string; readonly githubId: number } | null;
    }
  | {
      readonly kind: "key";
      readonly keyId: string;
      readonly name: string;
      readonly access: AccessLevel;
    };

/** Names for messages the author reads. */
export const ACCESS_LABELS: Readonly<Record<RouteAccess, string>> = {
  read: "只读",
  write: "写草稿",
  publish: "发布",
  owner: "作者本人",
  public: "公开",
};

export function includes(granted: AccessLevel, needed: AccessLevel): boolean {
  return ACCESS_LEVELS.indexOf(granted) >= ACCESS_LEVELS.indexOf(needed);
}

/** Whether `caller` (null: nobody identified) may use something that needs `needed`. */
export function allows(caller: Caller | null, needed: RouteAccess): boolean {
  if (needed === "public") return true;
  if (!caller) return false;
  if (caller.kind === "author") return true;
  return needed !== "owner" && includes(caller.access, needed);
}
