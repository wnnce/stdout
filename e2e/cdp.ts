/**
 * A minimal CDP client for obscura (`/usr/bin/obscura serve`), the headless browser on the dev
 * machine. obscura runs JavaScript but does no layout and has no contentEditable, so tests
 * assert on the DOM and drive editors through their APIs.
 */
export interface Page {
  evaluate<T = unknown>(expression: string): Promise<T>;
  waitFor<T = unknown>(expression: string, timeout?: number): Promise<T>;
  navigate(url: string): Promise<void>;
  errors: string[];
  close(): void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function openPage(port: number): Promise<Page> {
  const version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as {
    webSocketDebuggerUrl: string;
  };
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  let nextId = 0;
  const pending = new Map<number, (message: Record<string, unknown>) => void>();
  const errors: string[] = [];
  ws.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as Record<string, any>;
    const resolve = typeof message.id === "number" ? pending.get(message.id) : undefined;
    if (resolve) {
      pending.delete(message.id);
      resolve(message);
    } else if (message.method === "Runtime.exceptionThrown") {
      errors.push(String(message.params?.exceptionDetails?.exception?.description ?? "exception"));
    }
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<Record<string, any>>((resolve) => {
      const id = ++nextId;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const target = await send("Target.createTarget", { url: "about:blank" });
  const attached = await send("Target.attachToTarget", {
    targetId: target.result.targetId,
    flatten: true,
  });
  const session = attached.result.sessionId as string;
  const call = (method: string, params: object = {}) => send(method, params, session);
  await call("Page.enable");
  await call("Runtime.enable");

  async function evaluate<T>(expression: string): Promise<T> {
    const response = await call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    const details = response.result?.exceptionDetails;
    if (details) throw new Error(details.exception?.description ?? JSON.stringify(details));
    return response.result?.result?.value as T;
  }

  async function waitFor<T>(expression: string, timeout = 15_000): Promise<T> {
    const start = Date.now();
    let last: unknown;
    while (Date.now() - start < timeout) {
      try {
        const value = await evaluate<T>(expression);
        if (value) return value;
      } catch (error) {
        last = error;
      }
      await sleep(150);
    }
    throw new Error(`timed out waiting for: ${expression}${last ? ` (${last})` : ""}`);
  }

  return {
    evaluate,
    waitFor,
    errors,
    async navigate(url) {
      await call("Page.navigate", { url });
      await sleep(300);
      await waitFor("document.readyState === 'complete'");
    },
    close: () => ws.close(),
  };
}
