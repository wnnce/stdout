import type { APIRoute } from "astro";
import { getContent } from "../lib/content";

export const GET: APIRoute = async () => {
  const { site } = await getContent();
  const body = [
    "User-agent: *",
    "Allow: /",
    `Sitemap: ${new URL("/sitemap-index.xml", site.url).href}`,
    "",
  ];
  return new Response(body.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
