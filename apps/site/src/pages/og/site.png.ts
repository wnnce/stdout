import type { APIRoute } from "astro";
import { getContent, getThemes } from "../../lib/content";
import { renderCard } from "../../lib/og";

export const GET: APIRoute = async () => {
  const { site } = await getContent();
  const themes = await getThemes();
  const theme = themes.find((t) => t.id === site.themes.default) ?? themes[0];
  if (!theme) throw new Error("no theme");
  const png = await renderCard({
    site: site.title,
    title: site.description || site.title,
    footer: site.author,
    theme,
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};
