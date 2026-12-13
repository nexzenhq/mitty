// Shapes shared by the background worker and the palette UI.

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
  /** The inline calculator's answer; only the palette makes these. */
  | "calc";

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
  /** Text a bang hint completes to. */
  complete?: string;
  /** A Google suggestion rather than the typed query. */
  suggest?: boolean;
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
  | "ext-details";

/** A sub-view that searches one source only, opened by a "mode:" command. */
export type Scope = "bookmarks" | "history" | "bangs";

/** What the palette showed when it closed; see background/draft.ts. */
export interface Draft {
  q: string;
  scope: Scope | null;
  /** Index of the selected row. */
  sel: number;
  /** The input's text selection; equal ends are a plain cursor. */
  range: [start: number, end: number];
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
  | { type: "saveDraft"; draft: Draft }
  | { type: "draft" }
  | { type: "act"; item: Item; action: ActionId }
  /** A result was opened from the root list after typing `q`. */
  | { type: "used"; item: Item; q: string }
  | { type: "close" }
  | { type: "resize"; height: number };

/** Window and tab the palette was opened from. */
export interface Context {
  windowId: number | null;
  tabId: number | null;
}
