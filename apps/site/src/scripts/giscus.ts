/**
 * Giscus comments, loaded when the comment area comes near the viewport. The iframe gets a
 * stylesheet generated from the current terminal theme and follows theme changes.
 */
function themeUrl(): string {
  return new URL(`/giscus/${document.documentElement.dataset.theme}.css`, location.origin).href;
}

export function setupGiscus(): void {
  const box = document.querySelector<HTMLElement>("[data-giscus]");
  if (!box) return;
  const load = () => {
    const d = box.dataset;
    const script = document.createElement("script");
    script.src = "https://giscus.app/client.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    const attrs: Record<string, string> = {
      "data-repo": d.repo ?? "",
      "data-repo-id": d.repoId ?? "",
      "data-category": d.category ?? "",
      "data-category-id": d.categoryId ?? "",
      "data-mapping": "specific",
      "data-term": d.term ?? "",
      "data-strict": "1",
      "data-reactions-enabled": "1",
      "data-emit-metadata": "0",
      "data-input-position": "top",
      "data-theme": themeUrl(),
      "data-lang": d.lang ?? "en",
      "data-loading": "lazy",
    };
    for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
    box.append(script);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        load();
      }
    },
    { rootMargin: "400px" },
  );
  observer.observe(box);
  window.addEventListener("themechange", () => {
    const frame = box.querySelector<HTMLIFrameElement>("iframe.giscus-frame");
    frame?.contentWindow?.postMessage(
      { giscus: { setConfig: { theme: themeUrl() } } },
      "https://giscus.app",
    );
  });
}
