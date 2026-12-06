/** The mobile navigation drawer: a native modal dialog, so Esc and focus trapping come free. */
export function setupDrawer(): void {
  const drawer = document.querySelector<HTMLDialogElement>("[data-drawer]");
  if (!drawer) return;
  for (const button of document.querySelectorAll("[data-drawer-open]")) {
    button.addEventListener("click", () => drawer.showModal());
  }
  // A click on the backdrop lands on the dialog element itself.
  drawer.addEventListener("click", (event) => {
    if (event.target === drawer) drawer.close();
  });
  // Rotating a tablet to a wide layout: the header shows everything again.
  matchMedia("(width >= 40rem)").addEventListener("change", (event) => {
    if (event.matches && drawer.open) drawer.close();
  });
}
