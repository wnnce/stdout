/**
 * The image worker: decoding, scaling and encoding run here, off the editor's thread. It answers
 * each request with the prepared image or why preparing failed.
 */
import { type PreparedImage, prepareImage } from "./image-prepare";

export interface PrepareRequest {
  readonly id: number;
  readonly file: File;
}

export type PrepareResponse =
  | { readonly id: number; readonly image: PreparedImage }
  | { readonly id: number; readonly error: string };

// The client is typed with the DOM library, where `self` is a window; a dedicated worker's
// scope differs in `postMessage`, so only what is used here is declared.
interface WorkerScope {
  onmessage: ((event: MessageEvent<PrepareRequest>) => void) | null;
  postMessage(message: PrepareResponse): void;
}
const scope = self as unknown as WorkerScope;

async function answer({ id, file }: PrepareRequest): Promise<void> {
  try {
    scope.postMessage({ id, image: await prepareImage(file) });
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : "图片处理失败" });
  }
}

scope.onmessage = (event) => {
  void answer(event.data);
};
