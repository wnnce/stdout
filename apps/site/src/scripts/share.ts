/**
 * The share button at the end of a post. Phones open the system share sheet (WeChat and the
 * rest are in it); elsewhere it opens a row of choices: copy the link, X, Weibo, and a QR code
 * for WeChat.
 */

/** How long "copied" shows before the button reads "copy" again. */
const COPIED_MS = 1500;

function toggle(button: HTMLElement, target: HTMLElement): void {
  const open = target.hidden;
  target.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
}

/** The system share sheet suits touch devices; desktops get the panel. */
function systemShare(): boolean {
  return typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;
}

export function setupShare(): void {
  for (const root of document.querySelectorAll<HTMLElement>("[data-share]")) {
    const url = root.dataset.shareUrl ?? location.href;
    const title = root.dataset.shareTitle ?? document.title;
    const opener = root.querySelector<HTMLButtonElement>("[data-share-toggle]");
    const panel = root.querySelector<HTMLElement>("[data-share-panel]");
    if (!opener || !panel) continue;

    opener.addEventListener("click", async () => {
      if (systemShare()) {
        try {
          await navigator.share({ title, url });
          return;
        } catch (error) {
          // Dismissed by the reader: nothing else to do. Anything else: offer the panel.
          if (error instanceof DOMException && error.name === "AbortError") return;
        }
      }
      toggle(opener, panel);
    });

    const copy = root.querySelector<HTMLButtonElement>("[data-share-copy]");
    copy?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        return;
      }
      copy.textContent = copy.dataset.labelCopied ?? "";
      setTimeout(() => {
        copy.textContent = copy.dataset.label ?? "";
      }, COPIED_MS);
    });

    const wechat = root.querySelector<HTMLButtonElement>("[data-share-wechat]");
    const qr = root.querySelector<HTMLElement>("[data-share-qr]");
    if (wechat && qr) wechat.addEventListener("click", () => toggle(wechat, qr));
  }
}
