/**
 * Image uploads, shared by every editor on the page. Each image is prepared in a Web Worker one
 * at a time (decoding a large photo takes a lot of memory), then sent to the studio a few at a
 * time. Both queues are first come, first served, so images finish roughly in the order they were
 * chosen.
 */
import { api, unwrap } from "@/api/client";
import type { PreparedImage } from "./image-prepare";
import type { PrepareRequest, PrepareResponse } from "./image-worker";
import { createLimiter } from "./limit";

const UPLOADS_AT_ONCE = 3;
const PRELOAD_TIMEOUT_MS = 3000;

export interface UploadedImage {
  readonly url: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly blur: string | null;
}

export type Uploader = (file: File) => Promise<UploadedImage>;

const preparing = createLimiter(1);
const sending = createLimiter(UPLOADS_AT_ONCE);

interface Waiting {
  resolve: (image: PreparedImage) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let nextRequest = 0;
const waiting = new Map<number, Waiting>();

/** Started on the first upload; a worker that crashes fails what it holds and is replaced. */
function imageWorker(): Worker {
  if (worker) return worker;
  const created = new Worker(new URL("./image-worker.ts", import.meta.url), { type: "module" });
  created.onmessage = (event: MessageEvent<PrepareResponse>) => {
    const response = event.data;
    const request = waiting.get(response.id);
    waiting.delete(response.id);
    if (!request) return;
    if ("image" in response) request.resolve(response.image);
    else request.reject(new Error(response.error));
  };
  created.onerror = () => {
    for (const request of waiting.values()) request.reject(new Error("图片处理失败"));
    waiting.clear();
    created.terminate();
    worker = null;
  };
  worker = created;
  return created;
}

async function prepareInWorker(file: File): Promise<PreparedImage> {
  return new Promise((resolve, reject) => {
    const id = nextRequest++;
    waiting.set(id, { resolve, reject });
    const request: PrepareRequest = { id, file };
    imageWorker().postMessage(request);
  });
}

/** Warms the browser cache so swapping out the local preview does not flash. */
async function preload(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, PRELOAD_TIMEOUT_MS);
    img.onload = done;
    img.onerror = done;
    img.src = url;
  });
}

async function send(blob: Blob, name: string, secret: boolean): Promise<string> {
  const form = new FormData();
  form.set("file", blob, name);
  if (secret) form.set("private", "1");
  // The contract types the multipart fields; the body itself is sent as the FormData.
  const { url } = await unwrap(
    api.POST("/api/media", { body: { file: "" }, bodySerializer: () => form }),
  );
  await preload(url);
  return url;
}

/** `secret`: an unguessable object name, for images of locked posts. */
export async function uploadImage(file: File, secret = false): Promise<UploadedImage> {
  const { blob, width, height, blur } = await preparing(() => prepareInWorker(file));
  const url = await sending(() => send(blob, file.name, secret));
  return { url, width, height, blur };
}
