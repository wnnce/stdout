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
