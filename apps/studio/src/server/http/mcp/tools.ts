/**
 * The MCP tools (Design 06 §3.3). Each needs an access level, takes its input as a zod shape and
 * calls one `AgentService` method; what it returns is text for a model to read.
 */
import { ID_PATTERN, MAX_TAG_LENGTH, MAX_TAGS } from "@blog/content";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { type ZodRawShape, z } from "zod";
import type { AccessLevel } from "../../domain/access";
import { POST_STATUSES } from "../../domain/post";
import type { AgentNote, AgentPost, AgentReference, AgentService } from "../../services/agent";
import { NOTE_PAGE_MAX } from "../../services/notes";
import { POST_PAGE_MAX } from "../../services/posts";

/** Far beyond any post, well within what a stored document may be. */
const MARKDOWN_MAX = 500_000;

export interface ToolSpec<S extends ZodRawShape> {
  readonly name: string;
  readonly access: AccessLevel;
  readonly title: string;
  readonly description: string;
  readonly input: S;
  readonly annotations: ToolAnnotations;
  readonly run: (agent: AgentService, args: z.infer<z.ZodObject<S>>) => Promise<string>;
}

/** A tool with its input type kept with its handler. */
export interface Tool {
  readonly name: string;
  readonly access: AccessLevel;
  /** Registers the tool on `register`, with `run` doing the call (and reporting failures). */
  readonly attach: (
    register: (
      name: string,
      config: {
        title: string;
        description: string;
        inputSchema: ZodRawShape;
        annotations: ToolAnnotations;
      },
      handler: (args: Record<string, unknown>) => Promise<string>,
    ) => void,
    agent: AgentService,
  ) => void;
}

function tool<S extends ZodRawShape>(spec: ToolSpec<S>): Tool {
  const schema = z.object(spec.input);
  return {
    name: spec.name,
    access: spec.access,
    attach: (register, agent) =>
      register(
        spec.name,
        {
          title: spec.title,
          description: spec.description,
          inputSchema: spec.input,
          annotations: spec.annotations,
        },
        // The SDK has validated the arguments against the same schema already.
        (args) => spec.run(agent, schema.parse(args)),
      ),
  };
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

const id = z.string().regex(ID_PATTERN).describe("The post's id, from list_posts or create_post");
const tags = z.array(z.string().max(MAX_TAG_LENGTH)).max(MAX_TAGS);
const markdown = z.string().max(MARKDOWN_MAX);
const series = z
  .string()
  .regex(ID_PATTERN)
  .nullable()
  .describe("A series id from get_site; null takes the post out of its series");

/** A post as text: a short header, then its Markdown. */
function postText(post: AgentPost): string {
  const header = [
    `id: ${post.id}`,
    `title: ${post.title}`,
    `slug: ${post.slug}`,
    `status: ${post.status}`,
    `tags: ${post.tags.join(", ")}`,
    `series: ${post.series ?? "none"}`,
    `category: ${post.category ?? "none"}${post.private ? " (private: never on the site)" : ""}`,
    `summary: ${post.summary}`,
    `publishedAt: ${post.publishedAt ?? "never"}`,
    `updatedAt: ${post.updatedAt ?? "null"} (pass this to update_post)`,
  ];
  return [
    ...header,
    ...referenceLines(post.references),
    ...lossLines(post.losses),
    "---",
    post.markdown,
  ].join("\n");
}

function noteText(note: AgentNote): string {
  const header = [
    `id: ${note.id}`,
    `createdAt: ${note.createdAt}`,
    `tags: ${note.tags.join(", ")}`,
  ];
  return [
    ...header,
    ...referenceLines(note.references),
    ...lossLines(note.losses),
    "---",
    note.markdown,
  ].join("\n");
}

function referenceLines(references: readonly AgentReference[]): string[] {
  if (references.length === 0) return [];
  const list = references.map((ref) => `[[${ref.id}]] ${ref.title ?? "(not published)"}`);
  return [`references: ${list.join("; ")}`];
}

function lossLines(losses: readonly string[]): string[] {
  if (losses.length === 0) return [];
  return [
    `markdownLosses: ${losses.join("; ")}`,
    "warning: this body has styling Markdown cannot express; replacing the body drops it",
  ];
}

const READ: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };

export const TOOLS: readonly Tool[] = [
  tool({
    name: "get_site",
    access: "read",
    title: "Site",
    description:
      "The blog's title, description, author, time zone and address, the tags its posts use most (reuse them for new posts), its series and its category tree (posts in an effectively private category are kept off the site).",
    input: {},
    annotations: READ,
    run: async (agent) => json(await agent.site()),
  }),
  tool({
    name: "list_posts",
    access: "read",
    title: "List posts",
    description:
      "Posts and drafts, most recently edited first. Filter by a query (title, slug or tag), status and category; page with offset and limit.",
    input: {
      query: z.string().max(100).optional(),
      category: z
        .string()
        .max(40)
        .optional()
        .describe('A category id from get_site (its subcategories included), or "none"'),
      status: z
        .enum(["all", ...POST_STATUSES])
        .optional()
        .describe("draft: never published; changed: published with unpublished edits"),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(POST_PAGE_MAX).optional(),
    },
    annotations: READ,
    run: async (agent, args) =>
      json(
        await agent.listPosts({
          q: args.query,
          status: args.status,
          category: args.category,
          offset: args.offset,
          limit: args.limit,
        }),
      ),
  }),
  tool({
    name: "get_post",
    access: "read",
    title: "Read a post",
    description:
      "A post with its body in Markdown: its draft if it has one, else the published version. Returns updatedAt, which update_post needs.",
    input: { id },
    annotations: READ,
    run: async (agent, args) => postText(await agent.getPost(args.id)),
  }),
  tool({
    name: "export_post",
    access: "read",
    title: "Export a post",
    description:
      "A post as a Markdown file to save or use outside the blog, as the editor exports it: its draft if it has one, else the published version, with YAML front matter; references become links to the site. Not for editing (use get_post): what Markdown cannot say is written the closest way. The text returned is the whole file, to save as <slug>.md.",
    input: {
      id,
      html: z
        .boolean()
        .default(true)
        .describe(
          "Inline HTML for underline, highlight, image width and tables with merged cells; false: plain Markdown, keeping their content without the styling",
        ),
    },
    annotations: READ,
    run: async (agent, args) => (await agent.exportPost(args.id, args.html)).markdown,
  }),
  tool({
    name: "list_notes",
    access: "read",
    title: "List notes",
    description:
      "Notes (short published entries), newest first, with their text cut short. Pass `next` as cursor for the next page.",
    input: {
      cursor: z.string().max(100).optional(),
      limit: z.number().int().min(1).max(NOTE_PAGE_MAX).optional(),
    },
    annotations: READ,
    run: async (agent, args) =>
      json(await agent.listNotes({ cursor: args.cursor, limit: args.limit })),
  }),
  tool({
    name: "get_note",
    access: "read",
    title: "Read a note",
    description: "One note with its body in Markdown.",
    input: { id: z.string().regex(ID_PATTERN) },
    annotations: READ,
    run: async (agent, args) => noteText(await agent.getNote(args.id)),
  }),
  tool({
    name: "create_post",
    access: "write",
    title: "Create a draft",
    description:
      "Creates a new post as a draft; nothing is published. The author can review it in the studio, or publish it with publish_post.",
    input: {
      title: z.string().min(1).max(200),
      markdown: markdown.describe(
        "The body in Markdown (see the server instructions for what it supports)",
      ),
      tags: tags.optional(),
      slug: z
        .string()
        .max(100)
        .optional()
        .describe("The URL name, e.g. my-first-post; defaults to the id"),
      summary: z.string().max(300).optional(),
      series: series.optional(),
      category: z
        .string()
        .regex(ID_PATTERN)
        .optional()
        .describe("A category id from get_site; in a private one the post never reaches the site"),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    run: async (agent, { category, ...input }) => {
      const created = await agent.createPost(input, category ?? null);
      return json({ ...created, status: "draft" });
    },
  }),
  tool({
    name: "update_post",
    access: "write",
    title: "Edit a draft",
    description:
      "Changes the given fields of a post's draft (a published post gets a draft; the live version stays until published). Pass the updatedAt from get_post: if the post changed since, the edit is refused (draft_conflict) and you should read it again.",
    input: {
      id,
      updatedAt: z.number().int().nullable().describe("From get_post; null when it said null"),
      title: z.string().min(1).max(200).optional(),
      markdown: markdown.optional().describe("Replaces the whole body"),
      tags: tags.optional().describe("Replaces all tags"),
      slug: z.string().max(100).optional(),
      summary: z.string().max(300).optional(),
      series: series.optional(),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    run: async (agent, { id: postId, updatedAt, ...fields }) =>
      json(await agent.updatePost(postId, fields, updatedAt)),
  }),
  tool({
    name: "publish_post",
    access: "publish",
    title: "Publish a post",
    description:
      "Publishes the post's draft to the live site (one commit to the blog's repository; the site updates after its build). The draft must have a title and a valid slug.",
    input: {
      id,
      message: z.string().max(200).optional().describe("A note for the post's history"),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    run: async (agent, args) => json(await agent.publishPost(args.id, args.message)),
  }),
  tool({
    name: "move_posts",
    access: "publish",
    title: "Move posts to a category",
    description:
      "Moves posts (published or drafts) into a category, or out of every category with null. Published posts are moved at once, in one commit. When that would take published posts off the site or put them on it, nothing is moved and the answer lists them: ask the author, then call again with confirmVisibility.",
    input: {
      ids: z.array(id).min(1).max(100),
      category: z.string().regex(ID_PATTERN).nullable().describe("A category id from get_site"),
      confirmVisibility: z.boolean().optional(),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    run: async (agent, args) =>
      json(await agent.movePosts(args.ids, args.category, args.confirmVisibility === true)),
  }),
  tool({
    name: "create_note",
    access: "publish",
    title: "Publish a note",
    description: "Publishes a short note at once (notes have no drafts).",
    input: { markdown: markdown.min(1), tags: tags.optional() },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    run: async (agent, args) => json(await agent.createNote(args.markdown, args.tags ?? [])),
  }),
];

/** What the server tells a client about using these tools. */
export const INSTRUCTIONS = `This is the studio of a personal blog. Posts are written in Markdown and kept as drafts until published.

Markdown: CommonMark with GitHub's tables, task lists, strikethrough and autolinks; GitHub alerts (> [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION]) for callouts; \`\`\`mermaid blocks for diagrams; $…$ and $$…$$ for math; [[id]] references another post by its id (list_posts gives ids; it shows the post's current title and stays valid when its slug changes, so prefer it over links to /posts/…). Raw HTML is shown as text. Headings go down to ###.

Working with posts: call get_site first for the blog's tags and series. create_post makes a draft; update_post changes a draft and needs the updatedAt from get_post (re-read the post if it says draft_conflict); publish_post makes it live. Notes are published as soon as create_note is called. Tools you do not see are beyond this API key's access.`;
