// A still palette for the Appearance settings preview. It uses the real
// stylesheet and applyLook, so it shows exactly what the settings do.

import type { Settings } from "../settings";
import { GOOGLE_SVG, MITTY_SVG } from "./icons";
import { keyLabels } from "./keys";
import { applyLook } from "./look";
import CSS from "./style.css?inline";

// The real palette sizes itself from the viewport and sits above everything;
// the preview draws it on a fixed 1280px-wide canvas, below the settings
// page's popups, and lets clicks through.
const FRAME_CSS = `
.scrim { position: absolute; z-index: auto; padding-top: 96px; pointer-events: none; }
.panel { width: 800px; height: 420px; }
`;

const ROWS = [
  ["G", "GitHub", "github.com", "site"],
  ["N", "Notion", "notion.so", "text"],
  ["F", "Figma", "figma.com", "logic"],
  ["Y", "YouTube", "youtube.com", "exclude"],
  ["D", "Google Docs", "docs.google.com", "site"],
  ["V", "Vercel", "vercel.com", "file"],
] as const;

const keys = (spec: string) =>
  `<span class="keys">${keyLabels(spec)
    .map((k) => `<kbd>${k}</kbd>`)
    .join("")}</span>`;

const MARKUP = `
<div class="scrim"><div class="panel">
  <div class="bar">${MITTY_SVG}<span class="scope">Bookmarks</span>
    <div class="field"><input placeholder="Search bookmarks" readonly></div>
  </div>
  <ul class="results">${ROWS.map(
    ([letter, title, host, tone], i) =>
      `<li${i === 0 ? ' class="on"' : ""} data-tone="${tone}">` +
      `<span class="ico">${letter}</span>` +
      `<span class="txt">${title}<span class="sub"> · ${host}</span></span>` +
      `<span class="tag">Bookmark<span class="arrow">→</span></span></li>`,
  ).join("")}</ul>
  <div class="foot">
    <span class="hint"><span class="primary">Open</span>${keys("enter")}</span>
    <span class="hint off"><span class="with-ico">Search${GOOGLE_SVG}</span>${keys("meta+enter")}</span>
    <span class="hint"><span>Actions</span>${keys("meta+k")}</span>
  </div>
</div></div>`;

/** Draws the preview into `host` once, then restyles it on every call. */
export const renderPreview = (host: HTMLElement, settings: Settings) => {
  let root = host.shadowRoot;
  if (!root) {
    root = host.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + FRAME_CSS);
    root.adoptedStyleSheets = [sheet];
    root.innerHTML = MARKUP;
  }
  const scrim = root.querySelector<HTMLElement>(".scrim");
  if (scrim) applyLook(scrim, settings);
};
