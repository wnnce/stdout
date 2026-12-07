/**
 * The wrangler configurations, generated on every deploy from the plan (Design 05 §3.2). Nothing
 * here is committed: the GitHub settings are the only source, and `keep_vars` is off so a value
 * changed by hand in the Cloudflare dashboard is put back on the next deploy. Secrets never
 * appear in these files; they go to wrangler in a separate secrets file.
 */
import type { SitePlan, StudioPlan } from "./plan";

/** The wrangler release the action runs (`npx wrangler@…`), pinned for reproducible deploys. */
export const WRANGLER = "wrangler@4.168.0";
export const COMPATIBILITY_DATE = "2026-12-01";
/** Written next to each app's `dist/`, which the configurations point to. */
export const CONFIG_FILE = "wrangler.deploy.json";

function addressing(domain: string | null) {
  return {
    // With a custom domain, the workers.dev address is turned off: one address per site.
    workers_dev: domain === null,
    preview_urls: false,
    ...(domain ? { routes: [{ pattern: domain, custom_domain: true }] } : {}),
  };
}

/** The reading site: a Worker that only serves the built files. */
export function siteConfig(site: SitePlan): Record<string, unknown> {
  return {
    name: site.worker,
    compatibility_date: COMPATIBILITY_DATE,
    assets: {
      directory: "./dist",
      // Unknown paths get the site's own 404 page, with status 404.
      not_found_handling: "404-page",
      // Pages are dist/<path>/index.html and links have no trailing slash: serve /posts/x as
      // is and redirect /posts/x/ to it, matching the canonical URLs.
      html_handling: "drop-trailing-slash",
    },
    ...addressing(site.domain),
  };
}

/** The studio: `src/server/worker.ts`, the built client and its D1 database. */
export function studioConfig(studio: StudioPlan, databaseId: string): Record<string, unknown> {
  return {
    name: studio.worker,
    main: "src/server/worker.ts",
    compatibility_date: COMPATIBILITY_DATE,
    // node:crypto (hashes, random tokens).
    compatibility_flags: ["nodejs_compat"],
    keep_vars: false,
    vars: studio.vars,
    assets: {
      directory: "./dist",
      binding: "ASSETS",
      // Client routes (/posts/abc) get index.html.
      not_found_handling: "single-page-application",
      // Every request goes through the Worker, so pages get the security headers too.
      run_worker_first: true,
    },
    d1_databases: [
      {
        binding: "DB",
        database_name: studio.database,
        database_id: databaseId,
        // Drizzle's generated SQL, applied in order by `wrangler d1 migrations apply`.
        migrations_dir: "drizzle",
      },
    ],
    observability: { enabled: true },
    ...addressing(studio.domain),
  };
}
