// User settings, shared by the worker, the palette and the settings page.
// Stored flat in storage.sync so get(DEFAULTS) fills in anything unset.

import { browser } from "wxt/browser";

// "Open on new tab" is not stored here: it is on exactly when Chrome has
// granted this optional host permission, which the overlay needs to open over
// a tab the user never clicked. Chrome keeps it in sync across revokes.
export const NEW_TAB_ACCESS = { origins: ["<all_urls>"] };

export const DEFAULTS = {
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

  // Appearance. "" and null keep the built-in look for the theme.
  theme: "dark" as "light" | "dark",
  /** Panel background, as #rrggbb. */
  panelColor: "",
  /** Selected row and scope chip, as #rrggbb. */
  accentColor: "",
  /** Panel background opacity in percent. */
  panelOpacity: null as number | null,
  /** Backdrop blur in pixels. */
  panelBlur: 40,
};

export type Settings = typeof DEFAULTS;

export const APPEARANCE_KEYS = [
  "theme",
  "panelColor",
  "accentColor",
  "panelOpacity",
  "panelBlur",
] as const satisfies (keyof Settings)[];

/** Built-in background opacity per theme; mirrors --bg in style.css. */
export const THEME_OPACITY = { light: 66, dark: 78 };

/** Restores settings to their defaults by dropping them from storage. */
export const resetSettings = (keys: readonly (keyof Settings)[]) =>
  browser.storage.sync.remove([...keys]);

let cache: Promise<Settings> | undefined;
let current: Settings | undefined;
let watching = false;

/** Synchronously returns cached settings once loaded, avoiding microtask hops. */
export const cachedSettings = (): Settings | undefined => current;

/** Current settings, cached until they change. */
export const loadSettings = (): Promise<Settings> => {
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
};

export const saveSetting = <K extends keyof Settings>(
  key: K,
  value: Settings[K],
) => browser.storage.sync.set({ [key]: value });

/** Calls `fn` with fresh settings whenever any of them changes. */
export const onSettingsChange = (
  fn: (settings: Settings, changed: string[]) => void,
) => {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || !Object.keys(changes).some((k) => k in DEFAULTS))
      return;
    cache = undefined;
    current = undefined;
    loadSettings().then((settings) => fn(settings, Object.keys(changes)));
  });
};
