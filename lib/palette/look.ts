// The Appearance settings, applied to a palette's .scrim as overrides on
// style.css. Shared by the palette and the settings page preview.

import type { Settings } from "../settings";

export const applyLook = (scrim: HTMLElement, settings: Settings) => {
  const { theme, panelColor, accentColor, panelOpacity, panelBlur } = settings;
  const set = (prop: string, value: string) =>
    value
      ? scrim.style.setProperty(prop, value)
      : scrim.style.removeProperty(prop);
  // Dark is the default; only light needs the override.
  set("color-scheme", theme === "light" ? "light" : "");
  set("--tint", panelColor);
  set("--accent", accentColor);
  set("--alpha", panelOpacity === null ? "" : `${panelOpacity}%`);
  set("--blur", `${panelBlur}px`);
  scrim.classList.toggle("accent", !!accentColor);
};
