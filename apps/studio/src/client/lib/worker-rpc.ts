/**
 * Request and answer over a dedicated worker. Each request gets an id; the worker answers it with
 * the result or why it failed. `callWorker` is the page's side, `answerRequests` the worker's.
 */

interface Request<Q> {
  readonly id: number;
  readonly request: Q;
}

type Answer<R> =
  { readonly id: number; readonly result: R } | { readonly id: number; readonly error: string };

/** What `callWorker` needs of a worker; a real `Worker` has it. */
export interface WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

/**
 * A function that sends its argument to a worker and resolves with the answer. The worker is
 * started on the first call (`start` must hold the literal `new Worker(new URL(…))` for Vite to
 * bundle it); one that crashes fails what it holds with `failure` and is started again next time.
 */
export function callWorker<Q, R>(
  start: () => WorkerLike,
  failure: string,
): (request: Q) => Promise<R> {
  let worker: WorkerLike | null = null;
  let nextId = 0;
  const waiting = new Map<
    number,
    { resolve: (result: R) => void; reject: (error: Error) => void }
  >();

  function running(): WorkerLike {
    if (worker) return worker;
    const started = start();
    started.onmessage = (event: MessageEvent<Answer<R>>) => {
      const answer = event.data;
      const request = waiting.get(answer.id);
      waiting.delete(answer.id);
      if (!request) return;
      if ("result" in answer) request.resolve(answer.result);
      else request.reject(new Error(answer.error));
    };
    started.onerror = () => {
      for (const request of waiting.values()) request.reject(new Error(failure));
      waiting.clear();
      started.terminate();
      worker = null;
    };
    worker = started;
    return started;
  }

  return async (request) =>
    new Promise<R>((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      const message: Request<Q> = { id, request };
      running().postMessage(message);
    });
}

// The client is typed with the DOM library, where `self` is a window; a dedicated worker's
// scope differs in `postMessage`, so only what is used here is declared.
interface WorkerScope<Q, R> {
  onmessage: ((event: MessageEvent<Request<Q>>) => void) | null;
  postMessage(message: Answer<R>): void;
}

/**
 * Inside a worker: answers every request with `handle`. Call it after the worker's imports, so it
 * replaces any handler a library installed while loading (elkjs does).
 */
export function answerRequests<Q, R>(handle: (request: Q) => R | Promise<R>): void {
  const scope = self as unknown as WorkerScope<Q, R>;
  async function answer({ id, request }: Request<Q>): Promise<void> {
    try {
      scope.postMessage({ id, result: await handle(request) });
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  scope.onmessage = (event) => {
    void answer(event.data);
  };
}
