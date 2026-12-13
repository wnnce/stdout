import { excerpt } from "@blog/content";
import rss from "@astrojs/rss";
import type { APIRoute } from "astro";
import { getContent } from "../lib/content";
import { siteEnv } from "../lib/env";
import { render } from "../lib/render";

/** One feed: content is not translated, so it lives at the default locale's URLs. */
export const GET: APIRoute = async () => {
  const { site, posts } = await getContent();
  const items = await Promise.all(
    posts.slice(0, 30).map(async (post) => {
      const locked = post.encryption !== null;
      const rendered = locked
        ? null
        : await render(`${post.id}:${post.updatedAt}`, post.doc, "zh", "absolute");
      return {
        title: post.title,
        link: `/posts/${post.slug}`,
        pubDate: new Date(post.publishedAt),
        // Locked posts: title and link only.
        description: rendered ? post.summary || excerpt(rendered.text, 200) : "",
        ...(rendered ? { content: rendered.html } : {}),
        categories: post.tags,
        // The id, not the link: a renamed post is the same item to feed readers.
        customData: `<guid isPermaLink="false">${post.id}</guid>`,
      };
    }),
  );
  return rss({
    title: site.title,
    description: site.description,
    site: siteEnv().siteUrl,
    items,
    customData: "<language>zh-CN</language>",
  });
};
