// Builds the result list for a query, plus live Google suggestions.

import { browser, type Browser } from "wxt/browser";
import type { Item, Scope } from "../types";
import { bangRows, searchBangs } from "./bangs";
import { searchBookmarks } from "./bookmarks";
import { calcHistoryRows } from "./calcHistory";
import { findCommands } from "./commands";
import { recentHistory, searchHistory, warmHistory } from "./history";
import { cachedSettings, loadSettings, type Settings } from "../settings";
import { builderRows, operatorHints } from "./operators";
import {
  DAY,
  frecency,
  hostOf,
  nearPrefix,
  textFields,
  textScore,
  type TextFields,
} from "./ranking";
import { itemFrecency, loadUsage, queryPicks, usageKey } from "./usage";

const RESULTS = 14;
const SCOPED_RESULTS = 100;

type RankedKind = "tab" | "bookmark" | "history";
const KIND_BOOST: Record<RankedKind, number> = {
  tab: 2,
  bookmark: 1.5,
  history: 0,
};

interface Candidate {
  url: string;
  title: string;
  kind: RankedKind;
  visits: number;
  typed: number;
  last: number;
  f?: TextFields | null;
  tabId?: number;
  windowId?: number;
}

interface CandidateSignals {
  visits?: number;
  typed?: number;
  last?: number;
  f?: TextFields;
  tab?: { tabId?: number; windowId: number; title: string };
}

/** The extension's own origin, e.g. "chrome-extension://<id>/". */
const selfUrl = () => browser.runtime.getURL("/");

export function toUrl(q: string): string | null {
  if (/\s/.test(q)) return null;
  if (/^[a-z][\w+.-]*:\/\//i.test(q) || /^(about|chrome):/i.test(q)) return q;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(q)) return `http://${q}`;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(q)) return `http://${q}`;
  if (/^[^/\s]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q)) return `https://${q}`;
  return null;
}

export async function query(raw: string): Promise<Item[]> {
  const q = (raw || "").trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const self = selfUrl();

  // ">" switches to command-only mode, like VS Code.
  if (q.startsWith(">")) {
    const [cmds] = await Promise.all([
      findCommands(q.slice(1), true),
      loadUsage(),
    ]);
    return byUse(cmds);
  }

  const settings = cachedSettings() ?? (await loadSettings());
  // "!yt cats": resolve the bang locally. No bang: fall through to Google.
  const bangs = settings.bangs ? await bangRows(q) : null;
  if (bangs) return withIcons(bangs);

  // Start every lookup at once; a failed one just contributes no rows.
  const none = () => [];
  const [rawTabs, bookmarks, commands, history] = await Promise.all([
    browser.tabs.query({}),
    q ? searchBookmarks(words, 20).catch(none) : [],
    q.length >= 2 ? findCommands(q).catch(none) : [],
    q ? searchHistory(q, words).catch(none) : [],
    loadUsage(),
  ]);
  // A blank New Tab is the one Mitty is replacing; never offer to switch to it.
  const tabs = rawTabs.filter(
    (t) => t.url && !t.url.startsWith(self) && !isNewTabUrl(t.url),
  );

  if (!q) {
    warmHistory(); // for the first keystroke
    return withIcons(await emptyRows(tabs));
  }

  const now = Date.now();
  const cands = new Map<string, Candidate>();
  const add = (
    url: string | undefined,
    title: string | undefined,
    kind: RankedKind,
    sig: CandidateSignals = {},
  ) => {
    // The "Chrome default New Tab" command stands for these.
    if (!url || url.startsWith(self) || isNewTabUrl(url)) return;
    const c: Candidate = cands.get(url) || {
      url,
      title: title || url,
      kind,
      visits: 0,
      typed: 0,
      last: 0,
    };
    // An open tab wins the row; a bookmark beats plain history.
    if (KIND_BOOST[kind] > KIND_BOOST[c.kind]) c.kind = kind;
    if (kind === "tab") {
      Object.assign(c, sig.tab);
      c.f = null; // title may have changed
    }
    c.f ??= sig.f;
    c.visits = Math.max(c.visits, sig.visits || 0);
    c.typed = Math.max(c.typed, sig.typed || 0);
    c.last = Math.max(c.last, sig.last || 0);
    cands.set(url, c);
  };

  history.forEach((h) => add(h.url, h.title, "history", h));
  bookmarks.forEach((b) =>
    add(b.url, b.title, "bookmark", { last: b.used, f: b.f }),
  );
  for (const t of tabs) {
    const f = textFields(t.title, t.url);
    if (textScore(words, f) <= 0) continue;
    add(t.url, t.title, "tab", {
      last: t.lastAccessed,
      f,
      tab: { tabId: t.id, windowId: t.windowId, title: t.title || t.url! },
    });
  }
  // Bookmarks/history for a URL that's open in a tab become "Switch to Tab".
  for (const t of tabs) {
    const c = t.url ? cands.get(t.url) : undefined;
    if (c && c.kind !== "tab") {
      Object.assign(c, { kind: "tab", tabId: t.id, windowId: t.windowId });
    }
  }

  // What you picked before, overall and for this query (see usage.ts).
  const learned = queryPicks(q, now);
  const learnedFor = (item: Item) => {
    const key = usageKey(item);
    return (key && learned.get(key)) || 0;
  };
  const ranked: Item[] = [...cands.values()]
    .map((c) => {
      const text = textScore(words, (c.f ??= textFields(c.title, c.url)));
      const item: Item = { kind: c.kind, title: c.title, url: c.url };
      return {
        c,
        text,
        score:
          3 * text +
          frecency(c, now) +
          KIND_BOOST[c.kind] +
          2 * itemFrecency(item, now) +
          3 * Math.log2(1 + learnedFor(item)),
      };
    })
    .filter((r) => r.text > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ c }) => ({
      kind: c.kind,
      title: c.title,
      url: c.url,
      ...(c.kind === "tab" && { tabId: c.tabId, windowId: c.windowId }),
    }));

  // What you typed goes first (like Chrome), unless it's an address or a
  // single word that is the start of a site's hostname ("git" -> github).
  // "hist" or "search book": the matching view is the top result, like
  // Raycast. "search" alone isn't enough; it must name the source.
  // "search help" or "google operators" opens the Google Search Builder.
  const help =
    settings.searchBuilder &&
    /^(search|google)$/.test(words[0] ?? "") &&
    words.length === 2 &&
    (words[1] ?? "").length >= 2 &&
    ["help", "operators"].some((w) => w.startsWith(words[1] ?? ""));
  const views =
    q.length >= 3
      ? commands.filter((c) => {
          if (!c.id?.startsWith("mode:")) return false;
          if (help && c.id === "mode:google") return true;
          const parts = c.title.toLowerCase().split(" ");
          const source = VIEW_SOURCE[c.id] ?? "";
          return (
            words.every((w) => parts.some((p) => nearPrefix(w, p))) &&
            words.some((w) => nearPrefix(w, source))
          );
        })
      : [];
  // "new tab", "chrome new tab", "newtab": the default New Tab command goes
  // first, since the palette replaces Chrome's own page.
  // "newta" counts too, so it doesn't flicker in only once the word is done.
  const compact = q
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/^(chrome|default)+/, "");
  const newTab =
    (compact.includes("newtab") ||
      (compact.length >= 4 && "newtab".startsWith(compact))) &&
    commands.find((c) => c.id === "action:new-tab-page");
  const rows: Item[] = [...views, ...(newTab ? [newTab] : [])];
  const url = toUrl(q);
  const [first] = ranked;
  if (url) rows.push({ kind: "url", title: url, url });
  else if (
    words.length === 1 &&
    q.length >= 2 &&
    first &&
    hostOf(first.url).startsWith(words[0] ?? "")
  ) {
    rows.push(first);
    ranked.shift();
  }
  rows.push(
    { kind: "search", title: q },
    ...(settings.searchBuilder ? operatorHints(raw, hostsOf(tabs)) : []),
  );
  const same = (a: string | undefined, b: string) => {
    try {
      return new URL(a ?? "").href === new URL(b).href;
    } catch {
      return a === b;
    }
  };
  rows.push(
    ...ranked.filter((r) => !url || !same(r.url, url)).slice(0, RESULTS),
  );
  if (q.length >= 2) {
    const shown = new Set(rows);
    rows.push(...byUse(commands.filter((c) => !shown.has(c))).slice(0, 4));
  }

  // Raycast-style: the row you usually pick for this query goes first. One
  // recent pick for this exact query (or one a bit longer) is enough.
  // A typed address always opens first: a past Google search for the same
  // text can't bury it (Cmd+Enter still searches it).
  let best = -1;
  let bestScore = 0.5;
  rows.forEach((r, i) => {
    if (url && r.kind === "search") return;
    const v = learnedFor(r);
    if (v > bestScore) [best, bestScore] = [i, v];
  });
  if (best > 0) rows.unshift(...rows.splice(best, 1));

  return withIcons(rows);
}

/** The add-on setting that turns each view on, if any. */
const SCOPE_ADDON: Partial<Record<Scope, keyof Settings>> = {
  bangs: "bangs",
  google: "searchBuilder",
  calc: "calcHistory",
};

/** The word that must be typed (or started) to put a view first. */
const VIEW_SOURCE: Record<string, string> = {
  "mode:bookmarks": "bookmarks",
  "mode:history": "history",
  "mode:bangs": "bangs",
  "mode:google": "builder",
  "mode:calc": "calculator",
};

/** Chrome's own New Tab page, under either of its URLs. */
const isNewTabUrl = (url: string) =>
  /^chrome:\/\/(newtab|new-tab-page)\b/i.test(url);

/** Most used first; ties keep their order. */
function byUse(items: Item[]): Item[] {
  const now = Date.now();
  return items
    .map((item, i) => ({ item, i, u: itemFrecency(item, now) }))
    .sort((a, b) => b.u - a.u || a.i - b.i)
    .map(({ item }) => item);
}

/**
 * Results inside the "Search Bookmarks", "History Search", "Search Bangs",
 * "Google Search Builder" or "Calculator History" view.
 */
export async function scopedQuery(raw: string, scope: Scope): Promise<Item[]> {
  const q = (raw || "").trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const addon = SCOPE_ADDON[scope];
  if (addon && !(cachedSettings() ?? (await loadSettings()))[addon]) return [];
  if (scope === "calc") return calcHistoryRows(words);
  if (scope === "google") {
    return builderRows(raw, hostsOf(await browser.tabs.query({})));
  }
  if (scope === "bangs") {
    return withIcons(await searchBangs(words, SCOPED_RESULTS));
  }
  const self = selfUrl();
  if (scope === "bookmarks") {
    const hits = await searchBookmarks(words, SCOPED_RESULTS);
    return withIcons(
      hits
        .filter((b) => !b.url.startsWith(self))
        .map((b) => ({
          kind: "bookmark",
          title: b.title,
          url: b.url,
          sub: [hostOf(b.url), b.path].filter(Boolean).join(" · "),
        })),
    );
  }
  const hits = q
    ? (await searchHistory(q, words)).slice(0, SCOPED_RESULTS)
    : await recentHistory(SCOPED_RESULTS);
  const now = Date.now();
  return withIcons(
    hits
      .filter((h) => h.url && !h.url.startsWith(self))
      .map((h) => ({
        kind: "history",
        title: h.title || h.url,
        url: h.url,
        sub: [hostOf(h.url), ago(h.last, now)].filter(Boolean).join(" · "),
      })),
  );
}

/** Web hosts of open tabs, most recently used first, for "site:" hints. */
function hostsOf(tabs: Browser.tabs.Tab[]): string[] {
  const web = tabs.filter((t) => /^https?:/.test(t.url ?? ""));
  web.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return [...new Set(web.map((t) => hostOf(t.url)))].filter(Boolean);
}

function ago(t: number, now: number): string {
  if (!t) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  if (min < 60 * 24) return `${Math.round(min / 60)}h ago`;
  const days = Math.round((now - t) / DAY);
  if (days < 30) return `${days}d ago`;
  return new Date(t).toLocaleDateString();
}

// Empty query: top sites, then recent tabs.
async function emptyRows(tabs: Browser.tabs.Tab[]): Promise<Item[]> {
  const out: Item[] = [];
  const seen = new Set<string | undefined>();
  const tabByUrl = new Map(tabs.map((t) => [t.url, t]));
  const push = (item: Item) => {
    if (seen.has(item.url)) return;
    seen.add(item.url);
    const tab = item.kind !== "tab" ? tabByUrl.get(item.url) : undefined;
    out.push(
      tab
        ? { ...item, kind: "tab", tabId: tab.id, windowId: tab.windowId }
        : item,
    );
  };
  (await browser.topSites.get())
    .slice(0, 8)
    .forEach((s) => push({ kind: "top", title: s.title, url: s.url }));
  tabs
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    .slice(0, 10)
    .forEach((t) =>
      push({
        kind: "tab",
        title: t.title || t.url || "",
        url: t.url,
        tabId: t.id,
        windowId: t.windowId,
      }),
    );
  return out.slice(0, 18);
}

// ---- live Google suggestions ----

const SUGGEST_URL =
  "https://suggestqueries.google.com/complete/search?client=chrome&ie=UTF-8&oe=UTF-8&q=";
const suggestCache = new Map<string, string[]>();
let suggestAbort: AbortController | null = null;

type SuggestResponse = [
  string,
  string[]?,
  unknown?,
  unknown?,
  { "google:suggesttype"?: string[] }?,
];

export async function suggest(raw: string): Promise<string[]> {
  const q = (raw || "").trim();
  if (!(cachedSettings() ?? (await loadSettings())).suggestions) return [];
  if (!q || q.startsWith(">") || /(^|\s)!/.test(q) || toUrl(q)) return [];
  const key = q.toLowerCase();
  const cached = suggestCache.get(key);
  if (cached) return cached;

  suggestAbort?.abort();
  const ctrl = new AbortController();
  suggestAbort = ctrl;
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const res = await fetch(SUGGEST_URL + encodeURIComponent(q), {
      signal: ctrl.signal,
      credentials: "omit",
    });
    const [, list = [], , , meta = {}] = (await res.json()) as SuggestResponse;
    const types = meta["google:suggesttype"] || [];
    const out = list
      .filter((_s, i) => (types[i] || "QUERY") === "QUERY")
      .filter((s) => s.toLowerCase() !== key)
      .slice(0, 4);
    suggestCache.set(key, out);
    if (suggestCache.size > 200) {
      const oldest = suggestCache.keys().next().value;
      if (oldest !== undefined) suggestCache.delete(oldest);
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function withIcons(rows: Item[]): Item[] {
  const self = selfUrl();
  return rows.map((item) => {
    const page = item.iconUrl || item.url;
    return {
      ...item,
      icon:
        page && item.kind !== "command"
          ? `${self}_favicon/?pageUrl=${encodeURIComponent(page)}&size=32`
          : null,
    };
  });
}
