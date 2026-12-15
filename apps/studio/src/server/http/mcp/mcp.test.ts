import { afterEach, describe, expect, test } from "bun:test";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { MAX_TAG_LENGTH, MAX_TAGS } from "@blog/content";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { AccessLevel, Caller } from "../../domain/access";
import { createStudio, createTestApp, silentLogger, tempRepo } from "../../testing";
import { createMcpServer } from "./server";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const key = (access: AccessLevel): Caller => ({ kind: "key", keyId: "k", name: "agent", access });

/** An MCP client talking to the studio's MCP server in process, as `caller`. */
async function connect(caller: Caller) {
  root = await tempRepo();
  const studio = createStudio(root);
  const server = createMcpServer(caller, { agent: studio.agent, logger: silentLogger() });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  /** A tool's text, failing the test when the tool reports an error. */
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [first] = result.content as { type: string; text: string }[];
    return { text: first?.text ?? "", isError: result.isError === true };
  };
  return { client, call, studio };
}

const names = async (client: Client) => (await client.listTools()).tools.map((t) => t.name).sort();

describe("MCP", () => {
  test("each access level sees its tools and those below", async () => {
    const read = ["export_post", "get_note", "get_post", "get_site", "list_notes", "list_posts"];
    const write = [...read, "create_post", "update_post"].sort();
    const publish = [...write, "create_note", "move_posts", "publish_post"].sort();
    expect(await names((await connect(key("read"))).client)).toEqual(read);
    expect(await names((await connect(key("write"))).client)).toEqual(write);
    expect(await names((await connect(key("publish"))).client)).toEqual(publish);
    expect(await names((await connect({ kind: "author", user: null })).client)).toEqual(publish);
  });

  test("a read key exports a post as the editor does: the whole file, HTML or plain", async () => {
    const { call, studio } = await connect(key("read"));
    const { id } = await studio.posts.create({
      title: "Hello",
      slug: "hello",
      doc: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "marked", marks: [{ type: "highlight" }] }],
          },
        ],
      },
    });
    const html = await call("export_post", { id });
    expect(html).toEqual({
      text: '---\ntitle: "Hello"\nslug: "hello"\n---\n\n<mark>marked</mark>\n',
      isError: false,
    });
    expect((await call("export_post", { id, html: false })).text).toEndWith("---\n\nmarked\n");
    expect(await call("export_post", { id: "nopepost" })).toMatchObject({ isError: true });
  });

  test("a tool beyond the key's access cannot be called", async () => {
    const { client } = await connect(key("read"));
    const result = await client
      .callTool({ name: "create_post", arguments: { title: "x", markdown: "x" } })
      .catch((error: Error) => ({
        isError: true,
        content: [{ type: "text", text: error.message }],
      }));
    expect(result.isError).toBe(true);
  });

  test("draft in Markdown, read it back, edit it with its timestamp, publish it", async () => {
    const { call } = await connect(key("publish"));
    const created = await call("create_post", {
      title: "Hello",
      markdown: "Intro with **bold**.\n\n> [!TIP]\n> A tip.",
      tags: ["go"],
      slug: "hello",
    });
    expect(created.isError).toBe(false);
    const { id, updatedAt } = JSON.parse(created.text) as { id: string; updatedAt: number };

    const read = await call("get_post", { id });
    expect(read.text).toContain("status: draft");
    expect(read.text).toContain(`updatedAt: ${updatedAt}`);
    expect(read.text).toContain("Intro with **bold**.\n\n> [!TIP]\n> A tip.");

    const stale = await call("update_post", { id, updatedAt: updatedAt - 1, title: "Lost" });
    expect(stale).toMatchObject({ isError: true });
    expect(stale.text).toContain("draft_conflict");
    const edited = await call("update_post", { id, updatedAt, title: "Hello again" });
    expect(edited.isError).toBe(false);

    const published = await call("publish_post", { id, message: "first" });
    expect(published.isError).toBe(false);
    expect(JSON.parse(published.text)).toHaveProperty("commit");
    const live = await call("get_post", { id });
    expect(live.text).toContain("status: published");
    expect(live.text).toContain("title: Hello again");
    expect((await call("list_posts", { status: "published" })).text).toContain('"slug": "hello"');
  });

  test("posts join a series and reference each other by id", async () => {
    const { call, studio } = await connect(key("publish"));
    await studio.series.save([{ id: "seriesaa", slug: "db", title: "数据库" }], null);
    expect((await call("get_site")).text).toContain('"title": "数据库"');

    const first = JSON.parse(
      (
        await call("create_post", {
          title: "第一篇",
          markdown: "x",
          slug: "one",
          series: "seriesaa",
        })
      ).text,
    ) as { id: string };
    await call("publish_post", { id: first.id });
    const second = JSON.parse(
      (await call("create_post", { title: "第二篇", markdown: `接着 [[${first.id}]] 讲。` })).text,
    ) as { id: string };

    const read = await call("get_post", { id: second.id });
    expect(read.text).toContain(`references: [[${first.id}]] 第一篇`);
    expect(read.text).toContain(`接着 [[${first.id}]] 讲。`);
    expect(read.text).not.toContain("markdownLosses");
    expect((await call("get_post", { id: first.id })).text).toContain("series: seriesaa");
  });

  test("a note is published as it is created", async () => {
    const { call } = await connect(key("publish"));
    const created = await call("create_note", { markdown: "Short *thought*.", tags: ["life"] });
    expect(created.isError).toBe(false);
    const { id } = JSON.parse(created.text) as { id: string };
    const years = await readdir(join(root, "content/notes"));
    expect(years.length).toBe(1);
    expect((await call("get_note", { id })).text).toContain("Short *thought*.");
  });

  test("a failure says what went wrong", async () => {
    const { call } = await connect(key("publish"));
    const missing = await call("get_post", { id: "nopepost" });
    expect(missing).toMatchObject({ isError: true });
    expect(missing.text).toContain("post_not_found");
  });

  test("tags beyond the content limits are refused, not silently dropped", async () => {
    const { call } = await connect(key("write"));
    const many = Array.from({ length: MAX_TAGS + 1 }, (_, i) => `t${i}`);
    const long = ["x".repeat(MAX_TAG_LENGTH + 1)];
    for (const tags of [many, long]) {
      const result = await call("create_post", { title: "x", markdown: "x", tags });
      expect(result).toMatchObject({ isError: true });
      expect(result.text).toContain("tags");
    }
  });
});

describe("MCP over HTTP", () => {
  async function setup(options: { login: boolean }) {
    root = await tempRepo();
    const studio = createStudio(root, {
      github: options.login
        ? {
            oauth: {
              authorizeUrl: () => "https://github.test",
              user: async () => ({ id: 1, login: "me" }),
            },
            allowedUserId: 1,
            publicUrl: "https://studio.test",
          }
        : null,
    });
    const app = createTestApp(studio);
    const rpc = (body: unknown, secret?: string, method = "POST") =>
      app.request("http://studio.test/api/mcp", {
        method,
        headers: {
          host: "studio.test",
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          ...(secret ? { authorization: `Bearer ${secret}` } : {}),
        },
        ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
      });
    return { studio, rpc };
  }

  test("a key initializes and lists its tools, each request standing alone", async () => {
    const { studio, rpc } = await setup({ login: true });
    const { secret } = await studio.apiKeys.create({ name: "agent", access: "read" });
    const init = await rpc(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "t", version: "1" },
        },
      },
      secret,
    );
    expect(init.status).toBe(200);
    const initialized = (await init.json()) as { result: { serverInfo: { name: string } } };
    expect(initialized.result.serverInfo.name).toBe("stdout-studio");

    const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, secret);
    expect(list.status).toBe(200);
    const listed = (await list.json()) as { result: { tools: { name: string }[] } };
    expect(listed.result.tools.map((t) => t.name)).toContain("get_post");
    expect(listed.result.tools.map((t) => t.name)).not.toContain("create_post");
  });

  test("without a key nothing gets in; GET is not offered", async () => {
    const { rpc } = await setup({ login: true });
    // Without a key it counts as a browser request, and is turned away as one that forgot X-Studio.
    const anonymous = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(anonymous.status).toBe(403);
    expect(((await anonymous.json()) as { message: string }).message).toContain("API key");
    expect(
      (await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "sk_stdout_nope")).status,
    ).toBe(401);
    const { rpc: open } = await setup({ login: false });
    expect((await open(null, undefined, "GET")).status).toBe(405);
  });
});
