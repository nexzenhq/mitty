// User settings, shared by the worker, the palette and the settings page.
// Stored flat in storage.sync so get(DEFAULTS) fills in anything unset.

import { browser } from "wxt/browser";

export const DEFAULTS = {
  openOnNewTab: true,

  // Add-ons, each with an on/off switch like Raycast's built-in extensions.
  calculator: true,
  calcHistory: true,
  searchBuilder: true,
  bangs: true,
  suggestions: true,

  // Calculator features.
  calcUnits: true,
  calcCurrency: true,
  calcCrypto: true,
  calcTime: true,
  timeAliases: {} as Record<string, string>,
  timeFormat: "12" as "12" | "24",
  calcDates: true,
  calcColor: true,
  calcWeather: true,
  /** Pixels in 1 rem or em. */
  remBase: 16,
  weatherUnit: "auto" as "auto" | "c" | "f",
};

export type Settings = typeof DEFAULTS;

let cache: Promise<Settings> | undefined;
let current: Settings | undefined;
let watching = false;

/** Synchronously returns cached settings once loaded, avoiding microtask hops. */
export function cachedSettings(): Settings | undefined {
  return current;
}

/** Current settings, cached until they change. */
export function loadSettings(): Promise<Settings> {
  if (!watching) {
    watching = true;
    browser.storage.onChanged.addListener((_, area) => {
      if (area === "sync") {
        cache = undefined;
        current = undefined;
      }
    });
  }
  return (cache ??= browser.storage.sync
    .get(DEFAULTS)
    .then((saved) => {
      current = { ...DEFAULTS, ...saved } as Settings;
      return current;
    })
    .catch(() => {
      current = { ...DEFAULTS };
      return current;
    }));
}

export function saveSetting<K extends keyof Settings>(
  key: K,
  value: Settings[K],
) {
  return browser.storage.sync.set({ [key]: value });
}

/** Calls `fn` with fresh settings whenever any of them changes. */
export function onSettingsChange(
  fn: (settings: Settings, changed: string[]) => void,
) {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !Object.keys(changes).some((k) => k in DEFAULTS))
      return;
    cache = undefined;
    current = undefined;
    loadSettings().then((settings) => fn(settings, Object.keys(changes)));
  });
}
