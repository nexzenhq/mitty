// Shapes shared by the background worker and the palette UI.

import type { Settings } from "./settings";

export type Kind =
  | "tab"
  | "bookmark"
  | "history"
  | "top"
  | "url"
  | "search"
  | "bang"
  | "bangHint"
  | "command"
  /** A Google search operator to insert; see background/operators.ts. */
  | "operator"
  /** The inline calculator's answer; only the palette makes these. */
  | "calc"
  /** A saved answer in the "Calculator History" view. */
  | "calcEntry"
  | "timeCorrection"
  /** The forecast card for "dhaka weather"; only the palette makes these. */
  | "weather";

export interface Item {
  kind: Kind;
  title: string;
  url?: string;
  /** Secondary text shown after the title. */
  sub?: string;
  /** Text on the right of the selected row. */
  label?: string;
  /** Favicon URL, filled in by the background worker. */
  icon?: string | null;
  /** Page whose favicon to show, when it isn't `url`. */
  iconUrl?: string;
  glyph?: string;
  /** Command id, e.g. "page:chrome://settings" or "ext:<id>". */
  id?: string;
  keywords?: string;
  tabId?: number;
  windowId?: number;
  /** Text a bang hint completes to, or an operator row inserts. */
  complete?: string;
  /** Operator rows: the typed token `complete` replaces ("" appends). */
  replaces?: string;
  /** Operator rows: cursor offset inside `complete`; its end by default. */
  caret?: number;
  /** Operator rows: colour group, shared with the input's highlighting. */
  tone?: Tone;
  /** A Google suggestion rather than the typed query. */
  suggest?: boolean;
  /** Heading shown above this row, e.g. "Today" in Calculator History. */
  group?: string;
}

export type ActionId =
  | "open"
  | "open-current"
  | "open-window"
  | "open-incognito"
  | "close-tab"
  | "duplicate"
  | "move-window"
  | "pin"
  | "mute"
  | "reload"
  | "remove-history"
  | "bookmark"
  | "ext-details"
  | "remove-calc"
  | "clear-calc";

/** Colour groups for Google search operators; see background/operators.ts. */
export type Tone = "site" | "text" | "file" | "time" | "logic" | "exclude";

/** A sub-view that searches one source only, opened by a "mode:" command. */
export type Scope = "bookmarks" | "history" | "bangs" | "google" | "calc";

/** A forecast, in the place's own time and the chosen unit. */
export interface Weather {
  /** "Dhaka, Bangladesh" */
  place: string;
  unit: "°C" | "°F";
  now: { temp: number; code: number; day: boolean };
  high: number;
  low: number;
  /** The next seven hours, labeled "14:00". */
  hours: { label: string; temp: number; code: number; day: boolean }[];
  /** Seven days from today, labeled "Today", "Mon"... */
  days: { label: string; high: number; low: number; code: number }[];
}

/** A calculator answer or currency conversion, as it was shown. */
export interface CalcEntry {
  expr: string;
  answer: string;
  kind: "math" | "currency";
  /** When it was saved, in ms. */
  at: number;
}

/** What the palette showed when it closed; see background/draft.ts. */
export interface Draft {
  q: string;
  scope: Scope | null;
  /** Index of the selected row. */
  sel: number;
  /** The input's text selection; equal ends are a plain cursor. */
  range: [start: number, end: number];
}

/** What the worker hands the palette so its first frame is complete. */
export interface Opening {
  /** Rows for the empty query. */
  items: Item[];
  draft: Draft | null;
  /** The tab's page zoom; the palette undoes it to keep a fixed size. */
  zoom: number;
  /** So the first frame already has the user's look and options. */
  settings: Settings;
}

export interface CurrencyRate {
  to: string;
  rate: number;
  /** Publication day (YYYY-MM-DD) of the older leg of the conversion. */
  date: string;
}

/** Messages the palette sends to the background worker. */
export type Message =
  | { type: "query"; q: string; scope?: Scope }
  | { type: "suggest"; q: string }
  | { type: "currencyRate"; from: string; to?: string }
  | { type: "currencyUsed"; to: string }
  | { type: "calcUsed"; entry: CalcEntry }
  | { type: "weather"; place: string; unit: "c" | "f" }
  | { type: "saveDraft"; draft: Draft }
  | { type: "draft" }
  | { type: "act"; item: Item; action: ActionId }
  /** A result was opened from the root list after typing `q`. */
  | { type: "used"; item: Item; q: string }
  | { type: "openSettings" }
  | { type: "close" };

/** Window and tab the palette was opened from. */
export interface Context {
  windowId: number | null;
  tabId: number | null;
}
