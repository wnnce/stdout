import type { APIRoute } from "astro";
import { LIGHT_THEME } from "@blog/document/themes";
import { getContent } from "../../lib/content";
import { renderCard } from "../../lib/og";

export const GET: APIRoute = async () => {
  const { site } = await getContent();
  const png = await renderCard({
    site: site.title,
    title: site.description || site.title,
    footer: site.author,
    theme: LIGHT_THEME,
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};
