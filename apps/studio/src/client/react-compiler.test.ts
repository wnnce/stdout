/**
 * Every component and hook of the client must compile with React Compiler. Hand-written
 * `useMemo` / `useCallback` are not used here, so a component the compiler skips re-renders all
 * of its children on every update, and the build says nothing about it. This compiles the client
 * the way the build does and names each function that was skipped, and why.
 */
import { describe, expect, test } from "bun:test";
import path from "node:path";
import { transformAsync } from "@babel/core";
import reactCompiler, { type LoggerEvent } from "babel-plugin-react-compiler";

const CLIENT = path.resolve(import.meta.dir);
const SKIPPED = /\.test\.tsx?$|\.gen\.ts$/;

async function clientFiles(): Promise<string[]> {
  const files: string[] = [];
  for await (const file of new Bun.Glob("**/*.{ts,tsx}").scan({ cwd: CLIENT })) {
    if (!SKIPPED.test(file)) files.push(file);
  }
  return files.sort();
}

/** Why the compiler gave up on functions of one file, as `file:line: reason`. */
async function failures(file: string): Promise<string[]> {
  const found: string[] = [];
  const logEvent = (_filename: string | null, event: LoggerEvent) => {
    if (event.kind === "CompileError") {
      const line = event.fnLoc?.start.line ?? "?";
      found.push(`${file}:${line}: ${event.detail.reason}`);
    } else if (event.kind === "PipelineError") {
      found.push(`${file}: ${event.data}`);
    }
  };
  await transformAsync(await Bun.file(path.join(CLIENT, file)).text(), {
    filename: file,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["typescript", "jsx"] },
    plugins: [[reactCompiler, { panicThreshold: "none", logger: { logEvent } }]],
  });
  return found;
}

describe("React Compiler", () => {
  test("compiles every component and hook of the client", async () => {
    const found: string[] = [];
    for (const file of await clientFiles()) found.push(...(await failures(file)));
    expect(found).toEqual([]);
  }, 60_000);
});
