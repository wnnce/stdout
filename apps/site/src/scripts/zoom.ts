const STEPS = [0.5, 0.75, 1, 1.5, 2, 3];
const RESET = 2;

let step = RESET;

function dialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("[data-zoom-dialog]");
}

function apply(): void {
  const scale = STEPS[step] ?? 1;
  const canvas = document.querySelector<HTMLElement>("[data-zoom-canvas]");
  const level = document.querySelector<HTMLElement>("[data-zoom-level]");
  if (canvas) canvas.style.zoom = String(scale);
  if (level) level.textContent = `${Math.round(scale * 100)}%`;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-zoom-step]")) {
    const delta = Number(button.dataset.zoomStep);
    button.disabled = (delta < 0 && step === 0) || (delta > 0 && step === STEPS.length - 1);
  }
}

/** The full-screen viewer: native <dialog>, fixed zoom steps, panning by native scrolling. */
export function setupZoom(): void {
  const view = dialog();
  if (!view) return;
  for (const button of view.querySelectorAll<HTMLButtonElement>("[data-zoom-step]")) {
    button.addEventListener("click", () => {
      const delta = Number(button.dataset.zoomStep);
      step = delta === 0 ? RESET : Math.min(STEPS.length - 1, Math.max(0, step + delta));
      apply();
    });
  }
  view.addEventListener("close", () => {
    const canvas = view.querySelector("[data-zoom-canvas]");
    canvas?.replaceChildren();
  });
}

function openZoom(box: HTMLElement): void {
  const view = dialog();
  const canvas = view?.querySelector("[data-zoom-canvas]");
  if (!view || !canvas) return;
  const copy = box.cloneNode(true) as HTMLElement;
  copy.querySelector(".zoom-open")?.remove();
  canvas.replaceChildren(copy);
  step = RESET;
  apply();
  view.showModal();
}

/** Adds a full-screen button to every diagram and image under `root`, and click-to-zoom on images. */
export function enhanceZoom(root: ParentNode): void {
  const label = document.querySelector<HTMLTemplateElement>("[data-zoom-label]")?.innerHTML ?? "";
  for (const box of root.querySelectorAll<HTMLElement>(".content [data-zoom]")) {
    if (box.dataset.ready !== undefined) continue;
    box.dataset.ready = "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon-button zoom-open";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path></svg>';
    button.addEventListener("click", () => openZoom(box));
    box.append(button);

    if (box.closest("figure.image")) {
      box.querySelector("img")?.addEventListener("click", () => openZoom(box));
    }
  }
}
