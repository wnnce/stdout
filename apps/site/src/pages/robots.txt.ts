import type { APIRoute } from "astro";
import { absolute } from "../lib/seo";

export const GET: APIRoute = () => {
  const body = ["User-agent: *", "Allow: /", `Sitemap: ${absolute("/sitemap-index.xml")}`, ""];
  return new Response(body.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
