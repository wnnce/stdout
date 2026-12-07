import { resolve, sep } from "node:path";
import type { OpenAPIHono } from "@hono/zod-openapi";

/**
 * Serves the built client from `root`: files as they are (hashed names, cached for good), and
 * `index.html` for every other path so client-side routes load the app.
 */
export function serveClient(app: OpenAPIHono, root: string): void {
  const base = resolve(root);
  app.get("*", async (c) => {
    const target = resolve(base, `.${decodeURIComponent(c.req.path)}`);
    if (target.startsWith(`${base}${sep}`)) {
      const file = Bun.file(target);
      if (await file.exists()) {
        const cache = c.req.path.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache";
        return new Response(file, { headers: { "Cache-Control": cache } });
      }
    }
    return new Response(Bun.file(resolve(base, "index.html")), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
    });
  });
}
