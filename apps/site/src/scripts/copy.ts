function labels(): { copy: string; copied: string } {
  const template = document.querySelector<HTMLTemplateElement>("[data-copy-labels]");
  const read = (key: string) =>
    template?.content.querySelector(`[data-key="${key}"]`)?.textContent ?? "";
  return { copy: read("copy"), copied: read("copied") };
}

/** Copy buttons in code block headers. Call again for content inserted later (unlocked posts). */
export function enhanceCode(root: ParentNode): void {
  const text = labels();
  for (const button of root.querySelectorAll<HTMLButtonElement>(".code-copy[data-copy]")) {
    if (button.dataset.ready) continue;
    button.dataset.ready = "";
    button.addEventListener("click", async () => {
      const code = button.closest("figure")?.querySelector("pre")?.textContent ?? "";
      try {
        await navigator.clipboard.writeText(code);
      } catch {
        return;
      }
      button.dataset.copied = "";
      button.setAttribute("aria-label", text.copied);
      setTimeout(() => {
        delete button.dataset.copied;
        button.setAttribute("aria-label", text.copy);
      }, 1500);
    });
  }
}
