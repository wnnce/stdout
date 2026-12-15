/**
 * The studio's routes. Loaders only start fetching (hovering a link does too, with
 * `defaultPreload: "intent"`) and never hold up a navigation: pages read their data through
 * TanStack Query and show placeholders until it arrives. Every page but the login needs a
 * session when login is on.
 */
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router";
import { linksFile, noticesFile, seriesFile, siteFile } from "@/api/files";
import {
  apiKeysQuery,
  categoriesQuery,
  fileQuery,
  noteListQuery,
  type PostFilter,
  postListQuery,
  queryClient,
  sessionQuery,
} from "@/api/queries";
import { AppShell } from "@/components/AppShell";
import { ErrorState } from "@/components/ErrorState";
import { AboutPage } from "@/pages/AboutPage";
import { CategoriesPage } from "@/pages/CategoriesPage";
import { LinksPage } from "@/pages/LinksPage";
import { SeriesPage } from "@/pages/SeriesPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotesPage } from "@/pages/NotesPage";
import { NoticesPage } from "@/pages/NoticesPage";
import { PostEditPage } from "@/pages/PostEditPage";
import { PostsPage } from "@/pages/PostsPage";
import { ApiKeysPage } from "@/pages/ApiKeysPage";
import { SettingsPage } from "@/pages/SettingsPage";

interface RouterContext {
  readonly queryClient: QueryClient;
}

const LOGIN_PATH = "/login";

function Root() {
  const login = useRouterState({ select: (state) => state.location.pathname === LOGIN_PATH });
  return login ? <Outlet /> : <AppShell />;
}

function NotFound() {
  return (
    <div className="mx-auto max-w-page px-4 py-16 text-center md:px-8">
      <p className="mb-4 text-fg-muted">页面不存在</p>
      <Link to="/" className="text-small text-accent hover:underline">
        回到文章列表
      </Link>
    </div>
  );
}

function RouteError({ error, reset }: { error: unknown; reset: () => void }) {
  return (
    <div className="mx-auto max-w-page px-4 md:px-8">
      <ErrorState error={error} onRetry={reset} />
    </div>
  );
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async ({ context, location }) => {
    if (location.pathname === LOGIN_PATH) return;
    const session = await context.queryClient.ensureQueryData(sessionQuery);
    if (session.mode === "github" && !session.user) {
      throw redirect({ to: LOGIN_PATH, search: { next: location.href } });
    }
  },
  component: Root,
});

export interface LoginSearch {
  readonly next?: string;
  readonly error?: string;
}

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: LOGIN_PATH,
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    ...(typeof search.next === "string" ? { next: search.next } : {}),
    ...(typeof search.error === "string" ? { error: search.error } : {}),
  }),
  component: LoginPage,
});

const POST_FILTERS: readonly PostFilter[] = ["all", "draft", "changed", "published"];

/** The post list's filters, kept in the URL so they survive a reload or going back. */
export interface PostsSearch {
  readonly q?: string;
  readonly status?: PostFilter;
  /** A category id, or `UNCATEGORIZED`. */
  readonly category?: string;
}

const postsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>): PostsSearch => {
    const status = POST_FILTERS.find((filter) => filter === search.status);
    const category = typeof search.category === "string" ? search.category : "";
    return {
      ...(typeof search.q === "string" && search.q.trim() ? { q: search.q.trim() } : {}),
      ...(status && status !== "all" ? { status } : {}),
      ...(/^[a-z0-9]{1,40}$/.test(category) ? { category } : {}),
    };
  },
  loaderDeps: ({ search }) => ({
    q: search.q ?? "",
    status: search.status ?? "all",
    category: search.category,
  }),
  loader: ({ context, deps }) => {
    void context.queryClient.prefetchInfiniteQuery(postListQuery(deps));
    void context.queryClient.prefetchQuery(categoriesQuery);
  },
  component: PostsPage,
});

const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/posts/$id",
  component: PostEditPage,
});

const notesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notes",
  loader: ({ context }) => {
    void context.queryClient.prefetchInfiniteQuery(noteListQuery);
  },
  component: NotesPage,
});

const aboutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/about",
  component: AboutPage,
});

const categoriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/categories",
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(categoriesQuery);
  },
  component: CategoriesPage,
});

const seriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/series",
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(fileQuery(seriesFile));
  },
  component: SeriesPage,
});

const linksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/links",
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(fileQuery(linksFile));
  },
  component: LinksPage,
});

const noticesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notices",
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(fileQuery(noticesFile));
  },
  component: NoticesPage,
});

const apiKeysRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/api-keys",
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(apiKeysQuery);
  },
  component: ApiKeysPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(fileQuery(siteFile));
  },
  component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  postsRoute,
  postRoute,
  categoriesRoute,
  notesRoute,
  aboutRoute,
  seriesRoute,
  linksRoute,
  noticesRoute,
  settingsRoute,
  apiKeysRoute,
]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  // Freshness is Query's business: a preload always asks it, and it answers from the cache.
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  defaultNotFoundComponent: NotFound,
  defaultErrorComponent: RouteError,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
