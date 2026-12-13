import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sitemap from "@astrojs/sitemap";
import { loadContent, publicContent } from "@blog/content/load";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { siteEnv } from "./src/lib/env";
import { redirectsFile } from "./src/lib/redirects";

const env = siteEnv();
const contentRoot = env.contentRoot;

export default defineConfig({
  site: env.siteUrl,
  trailingSlash: "ignore",
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  server: { host: env.host, port: env.port },
  integrations: [
    sitemap({
      i18n: { defaultLocale: "zh", locales: { zh: "zh-CN", en: "en" } },
      // Error and machine-readable pages stay out of the sitemap.
      filter: (page) => !/\/(404|giscus|og)(\/|$)/.test(new URL(page).pathname),
    }),
    {
      // Astro does not route files starting with "_", so `_redirects` is written after the build.
      name: "blog-redirects",
      hooks: {
        "astro:build:done": async ({ dir }) => {
          const { posts } = publicContent(await loadContent(contentRoot));
          await writeFile(resolve(fileURLToPath(dir), "_redirects"), redirectsFile(posts));
        },
      },
    },
  ],
  vite: {
    plugins: [
      tailwindcss(),
      {
        // content/ is read by our own loader, outside Vite's module graph, so the dev server
        // would keep serving cached getStaticPaths results (a new post: 404 until restart).
        // On every change under content/, send the event Astro's own content collections use
        // to clear the route cache, then reload open pages.
        name: "blog-content-watch",
        configureServer(server) {
          const dir = resolve(contentRoot, "content");
          server.watcher.add(dir);
          const changed = (file: string) => {
            if (!file.startsWith(dir)) return;
            // Read by src/lib/content.ts (same process) to drop its cached content.
            const state = globalThis as { __blogContentVersion?: number };
            state.__blogContentVersion = (state.__blogContentVersion ?? 0) + 1;
            for (const [name, environment] of Object.entries(server.environments)) {
              if (name !== "client") environment.hot.send("astro:content-changed", {});
            }
            server.environments.client?.hot.send({ type: "full-reload" });
          };
          for (const event of ["add", "change", "unlink"] as const)
            server.watcher.on(event, changed);
        },
      },
    ],
    server: {
      fs: { allow: [contentRoot] },
      allowedHosts: [...env.allowedHosts],
    },
  },
});
