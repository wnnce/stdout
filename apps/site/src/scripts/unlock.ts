import {
  decryptWithKey,
  decryptWithPassword,
  type EncryptedPayload,
  fromBase64,
  isPayload,
  toBase64,
} from "@blog/crypto";
import type { LockedBody } from "./contracts";
import { enhanceCode } from "./copy";
import { enhanceImages } from "./images";
import { setupToc } from "./toc";
import { enhanceZoom } from "./zoom";

const keyName = (group: string) => `blog-key:${group}`;

/** The decrypted body. AES-GCM authenticated it, so it is what our own build wrote. */
function parseBody(text: string): LockedBody {
  return JSON.parse(text) as LockedBody;
}

function remembered(group: string): Uint8Array<ArrayBuffer> | null {
  try {
    const value = localStorage.getItem(keyName(group));
    return value ? fromBase64(value) : null;
  } catch {
    return null;
  }
}

function remember(group: string, key: Uint8Array): void {
  try {
    localStorage.setItem(keyName(group), toBase64(key));
  } catch {
    // Private mode: the reader enters the password again next time.
  }
}

function forget(): void {
  try {
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith("blog-key:")) localStorage.removeItem(name);
    }
  } catch {}
}

function show(root: HTMLElement, body: LockedBody): void {
  root.querySelector("[data-unlock-form]")?.remove();
  const content = root.querySelector<HTMLElement>("[data-locked-content]");
  if (!content) return;
  // The HTML was rendered by our own renderer at build time and is authenticated by AES-GCM.
  content.innerHTML = body.html;
  const tocSlot = document.querySelector<HTMLElement>("[data-toc-slot]");
  if (tocSlot) tocSlot.innerHTML = body.tocHtml;
  const words = document.querySelector<HTMLElement>("[data-word-count]");
  if (words)
    words.textContent = (root.dataset.words ?? "").replace("{count}", String(body.wordCount));
  const minutes = document.querySelector<HTMLElement>("[data-reading-time]");
  if (minutes) {
    minutes.textContent = (root.dataset.minutes ?? "").replace(
      "{minutes}",
      String(body.readingMinutes),
    );
  }
  const forgetButton = root.querySelector<HTMLButtonElement>("[data-forget]");
  if (forgetButton) forgetButton.hidden = false;
  enhanceCode(content);
  enhanceImages(content);
  enhanceZoom(content);
  setupToc();
  if (location.hash)
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
}

export async function setupUnlock(): Promise<void> {
  const root = document.querySelector<HTMLElement>("[data-locked]");
  const raw = root?.querySelector("[data-payload]")?.textContent;
  if (!root || !raw) return;
  const parsed: unknown = JSON.parse(raw);
  if (!isPayload(parsed)) return;
  const payload: EncryptedPayload = parsed;

  root.querySelector("[data-forget]")?.addEventListener("click", () => {
    forget();
    location.reload();
  });

  const saved = remembered(payload.group);
  if (saved) {
    const text = await decryptWithKey(payload, saved).catch(() => null);
    if (text) return show(root, parseBody(text));
  }

  const form = root.querySelector<HTMLFormElement>("[data-unlock-form]");
  const error = root.querySelector<HTMLElement>("[data-unlock-error]");
  const button = form?.querySelector<HTMLButtonElement>("button[type=submit]");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = new FormData(form).get("password");
    if (typeof password !== "string" || !button) return;
    button.disabled = true;
    button.textContent = button.dataset.busyLabel ?? "";
    if (error) error.hidden = true;
    const opened = await decryptWithPassword(payload, password).catch(() => null);
    button.disabled = false;
    button.textContent = button.dataset.label ?? "";
    if (!opened) {
      if (error) error.hidden = false;
      return;
    }
    remember(payload.group, opened.groupKey);
    show(root, parseBody(opened.plaintext));
  });
}
