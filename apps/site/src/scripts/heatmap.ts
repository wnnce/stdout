/** On narrow screens the heatmap scrolls; start at the most recent weeks. */
export function setupHeatmap(): void {
  for (const box of document.querySelectorAll<HTMLElement>("[data-heatmap-scroll]")) {
    box.scrollLeft = box.scrollWidth;
  }
}
