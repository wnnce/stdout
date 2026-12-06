import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

const contentRoot = process.env.CONTENT_ROOT ?? resolve(process.cwd(), "../..");
const site = JSON.parse(readFileSync(resolve(contentRoot, "content/site.json"), "utf8")) as {
  url: string;
};

export default defineConfig({
  site: site.url,
  trailingSlash: "ignore",
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  server: { host: process.env.HOST ?? "localhost", port: Number(process.env.PORT ?? 4321) },
  integrations: [
    sitemap({
      i18n: { defaultLocale: "zh", locales: { zh: "zh-CN", en: "en" } },
      // Error and machine-readable pages stay out of the sitemap.
      filter: (page) => !/\/(404|giscus|og)(\/|$)/.test(new URL(page).pathname),
    }),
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
      // Extra names for the dev server, e.g. a Tailscale MagicDNS name: "host,host.tailnet.ts.net".
      allowedHosts: (process.env.ALLOWED_HOSTS ?? "").split(",").filter(Boolean),
    },
  },
});
