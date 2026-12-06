import type { Post } from "@blog/content";
import type { APIRoute, GetStaticPaths } from "astro";
import { LIGHT_THEME } from "@blog/document/themes";
import { getContent } from "../../lib/content";
import { formatDate } from "../../lib/format";
import { renderCard } from "../../lib/og";

export const getStaticPaths = (async () => {
  const { posts } = await getContent();
  return posts.map((post) => ({ params: { id: post.id }, props: { post } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ post: Post }> = async ({ props }) => {
  const { site } = await getContent();
  const { post } = props;
  const date = formatDate(post.publishedAt, "zh", site.timezone, "short");
  const tags = post.tags.map((tag) => `#${tag}`).join(" ");
  const png = await renderCard({
    site: site.title,
    title: post.title,
    footer: [date, tags].filter(Boolean).join("  "),
    theme: LIGHT_THEME,
  });
  return new Response(png, { headers: { "Content-Type": "image/png" } });
};
