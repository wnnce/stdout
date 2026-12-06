import type { Post } from "@blog/content";
import type { APIRoute, GetStaticPaths } from "astro";
import { getContent, getThemes } from "../../lib/content";
import { formatDate } from "../../lib/format";
import { renderCard } from "../../lib/og";

export const getStaticPaths = (async () => {
  const { posts } = await getContent();
  return posts.map((post) => ({ params: { id: post.id }, props: { post } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ post: Post }> = async ({ props }) => {
  const { site } = await getContent();
  const themes = await getThemes();
  const theme = themes.find((t) => t.id === site.themes.default) ?? themes[0];
  if (!theme) throw new Error("no theme");
  const { post } = props;
  const date = formatDate(post.publishedAt, "zh", site.timezone, "short");
  const tags = post.tags.map((tag) => `#${tag}`).join(" ");
  const png = await renderCard({
    site: site.title,
    title: post.title,
    footer: [date, tags].filter(Boolean).join("  "),
    theme,
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};
