import { type Subprocess, spawn } from "bun";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dir, "..");

/** Serves a built static site the way a static host does: directory indexes and 404.html. */
export function serveStatic(dir: string): { url: string; stop(): void } {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const target = path.normalize(path.join(dir, pathname));
      if (!target.startsWith(dir)) return new Response("forbidden", { status: 403 });
      for (const candidate of [target, path.join(target, "index.html"), `${target}.html`]) {
        const file = Bun.file(candidate);
        if ((await file.exists()) && !(await file.stat()).isDirectory()) return new Response(file);
      }
      return new Response(Bun.file(path.join(dir, "404.html")), { status: 404 });
    },
  });
  return { url: `http://127.0.0.1:${server.port}`, stop: () => server.stop(true) };
}

/** Starts obscura on a free port and waits until it accepts CDP connections. */
export async function startObscura(): Promise<{ port: number; stop(): void }> {
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc: Subprocess = spawn(
    ["obscura", "serve", "--port", String(port), "--allow-private-network"],
    { stdout: "ignore", stderr: "ignore" },
  );
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`);
      return { port, stop: () => proc.kill() };
    } catch {
      await Bun.sleep(100);
    }
  }
  proc.kill();
  throw new Error("obscura did not start");
}

/** A temporary git repository holding a copy of this repository's `content/`. */
export async function tempContentRepo(): Promise<string> {
  const { mkdtemp, cp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const dir = await mkdtemp(path.join(tmpdir(), "blog-e2e-"));
  await cp(path.join(ROOT, "content"), path.join(dir, "content"), { recursive: true });
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(
      ["git", "-c", "user.email=e2e@test", "-c", "user.name=e2e", ...args],
      {
        cwd: dir,
        stderr: "pipe",
      },
    );
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  };
  git("init", "-q", "-b", "main");
  git("config", "user.email", "e2e@test");
  git("config", "user.name", "e2e");
  git("add", ".");
  git("commit", "-q", "-m", "init");
  return dir;
}

/** A stand-in for an S3 bucket: accepts signed PUTs and serves what it stored. */
export function fakeS3(): {
  url: string;
  puts: { path: string; auth: string; type: string }[];
  stop(): void;
} {
  const objects = new Map<string, { body: ArrayBuffer; type: string }>();
  const puts: { path: string; auth: string; type: string }[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (request.method === "PUT") {
        puts.push({
          path: pathname,
          auth: request.headers.get("authorization") ?? "",
          type: request.headers.get("content-type") ?? "",
        });
        objects.set(pathname, {
          body: await request.arrayBuffer(),
          type: request.headers.get("content-type") ?? "",
        });
        return new Response(null, { status: 200 });
      }
      const object = objects.get(pathname);
      return object
        ? new Response(object.body, { headers: { "Content-Type": object.type } })
        : new Response(null, { status: 404 });
    },
  });
  return { url: `http://127.0.0.1:${server.port}`, puts, stop: () => server.stop(true) };
}

/**
 * A stand-in for GitHub's OAuth web flow on `localhost` (another site than a studio on
 * 127.0.0.1, as github.com is in real use): authorizing sends the browser straight back with a
 * code for the current account, which the token and user endpoints then report.
 */
export function fakeGitHubOAuth(): {
  url: string;
  account: { id: number; login: string };
  stop(): void;
} {
  const account = { id: 42, login: "author" };
  const server = Bun.serve({
    port: 0,
    hostname: "localhost",
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/login/oauth/authorize") {
        const back = new URL(url.searchParams.get("redirect_uri") ?? "");
        back.searchParams.set("code", `code-${account.id}`);
        back.searchParams.set("state", url.searchParams.get("state") ?? "");
        return Response.redirect(back.href, 302);
      }
      if (url.pathname === "/login/oauth/access_token") {
        return Response.json({ access_token: `token-${account.id}`, token_type: "bearer" });
      }
      if (url.pathname === "/user") return Response.json({ ...account });
      return new Response("not found", { status: 404 });
    },
  });
  return { url: `http://localhost:${server.port}`, account, stop: () => server.stop(true) };
}

export async function waitForHttp(url: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(url);
      return;
    } catch {
      await Bun.sleep(100);
    }
  }
  throw new Error(`${url} did not start`);
}
