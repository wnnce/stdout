/** How long the file's object URL is kept: long after the browser has started the download. */
const REVOKE_AFTER_MS = 60_000;

/** Saves `text` as a file the browser downloads, named `filename`. */
export function downloadText(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
