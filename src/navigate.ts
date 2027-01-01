import type { MouseEvent } from "react";
// The offline build runs from file://, where pushState cannot change the path.
export function navigate(path: string) {
  if (location.protocol === "file:") {
    location.hash = path.slice(1);
    return;
  }
  history.pushState(null, "", path);
  window.dispatchEvent(new Event("popstate"));
}
// Keep real links (new tab, copy address) without reloading in-memory projects.
export const link = (path: string) => ({
  href: path,
  onClick(e: MouseEvent) {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(path);
  },
});
