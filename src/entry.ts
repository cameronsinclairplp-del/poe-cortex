import type { ComponentType } from "preact";
import { h, render } from "preact";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans-condensed/latin-300.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "../replica/design/tokens.css";
import "./ui/base.css";

export function mount(page: ComponentType): void {
  const root = document.getElementById("app");
  if (!root) throw new Error("#app not found");
  render(h(page, {}), root);
}
