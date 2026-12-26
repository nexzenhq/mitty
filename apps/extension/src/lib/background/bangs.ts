// DuckDuckGo-style !bangs, resolved locally (same idea as unduck).

import { browser } from "wxt/browser";
import type { Item } from "../types";
import { nearPrefix, typoLimit } from "./ranking";

/** [trigger, name, domain, url, rank] */
type BangRow = [string, string, string, string, number];

interface Bang {
  t: string; // trigger
  s: string; // site name
  d: string; // domain
  u: string; // url template
  r: number; // rank
}

const BANG_SOURCE = "https://duckduckgo.com/bang.js";
const BANG_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const BANG_HINTS = 6;

// Used until the full list has been fetched once (first run, offline).
export const FALLBACK_BANGS: BangRow[] = [
  [
    "g",
    "Google",
    "www.google.com",
    "https://www.google.com/search?q={{{s}}}",
    9,
  ],
  [
    "yt",
    "YouTube",
    "www.youtube.com",
    "https://www.youtube.com/results?search_query={{{s}}}",
    8,
  ],
  [
    "w",
    "Wikipedia",
    "en.wikipedia.org",
    "https://en.wikipedia.org/wiki/Special:Search?search={{{s}}}",
    7,
  ],
  [
    "r",
    "Reddit",
    "www.reddit.com",
    "https://www.reddit.com/search?q={{{s}}}",
    6,
  ],
  [
    "gi",
    "Google Images",
    "google.com",
    "https://google.com/search?tbm=isch&q={{{s}}}&tbs=imgo:1",
    5,
  ],
  [
    "a",
    "Amazon.com",
    "www.amazon.com",
    "https://www.amazon.com/s?k={{{s}}}",
    5,
  ],
  [
    "m",
    "Google Maps",
    "maps.google.com",
    "https://maps.google.com/maps?q={{{s}}}",
    5,
  ],
  ["gh", "GitHub", "github.com", "https://github.com/search?q={{{s}}}", 4],
  [
    "so",
    "Stack Overflow",
    "stackoverflow.com",
    "https://stackoverflow.com/search?q={{{s}}}",
    3,
  ],
  ["npm", "npm", "www.npmjs.com", "https://www.npmjs.com/search?q={{{s}}}", 2],
  [
    "mdn",
    "Mozilla Developer Network",
    "developer.mozilla.org",
    "https://developer.mozilla.org/search?q={{{s}}}",
    2,
  ],
  [
    "ddg",
    "DuckDuckGo",
    "duckduckgo.com",
    "https://duckduckgo.com/?q={{{s}}}",
    1,
  ],
];

// Not in DuckDuckGo's list; same additions as unduck. Always merged in.
const CUSTOM_BANGS: BangRow[] = [
  ["t3", "T3 Chat", "www.t3.chat", "https://www.t3.chat/new?q={{{s}}}", 1],
  ["npmx", "npmx", "npmx.dev", "https://npmx.dev/search?q={{{s}}}", 1],
];
const CUSTOM_TRIGGERS = new Set(CUSTOM_BANGS.map(([t]) => t));

let bangByTrigger = new Map<string, Bang>();
let bangsByRank: Bang[] = []; // sorted by popularity, for autocomplete
let bangLoad: Promise<void> | null = null;
// Distinct word -> bangs with it in trigger, name or domain. Built on the
// first typo search; ~21k words for ~13.5k bangs, so each typed word is
// checked once per distinct word instead of once per bang word.
let bangWords: Map<string, Bang[]> | null = null;
// Typed word -> its near words in bangWords.
const nearCache = new Map<string, string[]>();

function indexBangs(list: BangRow[]) {
  bangWords = null;
  nearCache.clear();
  bangsByRank = [
    ...CUSTOM_BANGS,
    ...list.filter(([t]) => !CUSTOM_TRIGGERS.has(t)),
  ]
    .map(([t, s, d, u, r]) => ({ t, s, d, u, r }))
    .sort((a, b) => b.r - a.r || a.t.length - b.t.length);
  bangByTrigger = new Map(bangsByRank.map((b) => [b.t, b]));
}

async function fetchBangs() {
  const res = await fetch(BANG_SOURCE);
  if (!res.ok) throw new Error(`bang.js ${res.status}`);
  const raw = (await res.json()) as Partial<Bang>[];
  const list = raw
    .filter((b) => b.t && b.u)
    .map((b): BangRow => [
      (b.t ?? "").toLowerCase(),
      b.s ?? "",
      b.d ?? "",
      b.u ?? "",
      b.r || 0,
    ]);
  await browser.storage.local.set({ bangs: list, bangsFetchedAt: Date.now() });
  indexBangs(list);
}

function loadBangs() {
  bangLoad ??= (async () => {
    const stored = await browser.storage.local.get(["bangs", "bangsFetchedAt"]);
    const bangs = stored.bangs as BangRow[] | undefined;
    const bangsFetchedAt = Number(stored.bangsFetchedAt) || 0;
    indexBangs(bangs?.length ? bangs : FALLBACK_BANGS);
    if (!bangs?.length) {
      // First run: wait for the real list, but keep the fallback on failure.
      await fetchBangs().catch(() => {});
    } else if (Date.now() - bangsFetchedAt > BANG_MAX_AGE) {
      fetchBangs().catch(() => {});
    }
  })();
  return bangLoad;
}

function bangUrl(bang: Bang, terms: string): string {
  const base = bang.u.startsWith("/")
    ? `https://duckduckgo.com${bang.u}`
    : bang.u;
  if (!terms) {
    try {
      return new URL(base.replace("{{{s}}}", "")).origin;
    } catch {
      return `https://${bang.d}`;
    }
  }
  // Same encoding as unduck: keep "/" readable for path-style bangs.
  const s = encodeURIComponent(terms).replace(/%2F/g, "/");
  return base.replace("{{{s}}}", s);
}

const bangIcon = (bang: Bang) => `https://${bang.d}/`;

// Returns rows for a query that contains bangs, or null to search normally.
//   "!yt cats" / "cats !yt" -> "Search YouTube" row
//   "cats !y"               -> autocomplete rows for the trailing !token
export async function bangRows(q: string): Promise<Item[] | null> {
  if (!q.includes("!")) return null;
  await loadBangs();

  const tokens = q.split(/\s+/).filter(Boolean);
  const isBang = (tok: string) => tok.length > 1 && tok.startsWith("!");
  const hit = tokens.find(
    (tok) => isBang(tok) && bangByTrigger.has(tok.slice(1).toLowerCase()),
  );

  const rows: Item[] = [];
  const bang = hit && bangByTrigger.get(hit.slice(1).toLowerCase());
  if (bang) {
    const terms = tokens.filter((tok) => tok !== hit).join(" ");
    rows.push({
      kind: "bang",
      title: terms || bang.d,
      sub: bang.s,
      url: bangUrl(bang, terms),
      iconUrl: bangIcon(bang),
      label: terms ? `Search ${bang.s}` : `Open ${bang.s}`,
    });
  }

  // Autocomplete only while the cursor sits on a "!..." token.
  const tail = /(?:^|\s)!(\S*)$/.exec(q);
  if (tail) {
    const prefix = (tail[1] ?? "").toLowerCase();
    const hints: Bang[] = [];
    const exact = bangByTrigger.get(prefix);
    if (exact) hints.push(exact);
    for (const b of bangsByRank) {
      if (hints.length >= BANG_HINTS) break;
      if (b !== exact && b.t.startsWith(prefix)) hints.push(b);
    }
    for (const b of hints) rows.push(hintRow(b));
  }

  return rows.length ? rows : null;
}

const hintRow = (b: Bang): Item => ({
  kind: "bangHint",
  title: `!${b.t}`,
  sub: b.s,
  complete: `!${b.t} `,
  iconUrl: bangIcon(b),
  label: "Complete",
});

const bangHay = (b: Bang) => `${b.t} ${b.s} ${b.d}`.toLowerCase();

// Bangs with a word within typoLimit() typos of `w`.
function nearBangs(w: string): Set<Bang> {
  if (!bangWords) {
    bangWords = new Map();
    for (const b of bangsByRank) {
      for (const tok of new Set(bangHay(b).match(/[\p{L}\p{N}]+/gu))) {
        const list = bangWords.get(tok);
        if (list) list.push(b);
        else bangWords.set(tok, [b]);
      }
    }
  }
  let toks = nearCache.get(w);
  if (!toks) {
    // "yuot" after "yuo": with the same limit, only words near the shorter
    // prefix can be near the longer one.
    const parent = nearCache.get(w.slice(0, -1));
    const pool =
      parent && typoLimit(w.length - 1) === typoLimit(w.length)
        ? parent
        : bangWords.keys();
    toks = [...pool].filter((tok) => nearPrefix(w, tok));
    if (nearCache.size > 64) nearCache.clear();
    nearCache.set(w, toks);
  }
  const out = new Set<Bang>();
  for (const tok of toks) bangWords.get(tok)!.forEach((b) => out.add(b));
  return out;
}

/**
 * Rows for the "Search Bangs" view. Matches on trigger, site name or domain;
 * an exact trigger goes first, then trigger prefixes, then other exact
 * matches, then typo matches, each by popularity. No words: the most popular.
 */
export async function searchBangs(
  words: string[],
  limit: number,
): Promise<Item[]> {
  await loadBangs();
  const ws = words.map((w) => w.replace(/^!/, "")).filter(Boolean);
  if (!ws.length) return bangsByRank.slice(0, limit).map(hintRow);
  const first = ws.length === 1 ? ws[0] : "";
  const tiers: Bang[][] = [[], [], [], []];
  // Short words only match exactly.
  const near = ws.map((w) => (typoLimit(w.length) ? nearBangs(w) : null));
  const fuzzy = near.some(Boolean);
  for (const b of bangsByRank) {
    const hay = bangHay(b);
    if (ws.every((w) => hay.includes(w))) {
      tiers[b.t === first ? 0 : first && b.t.startsWith(first) ? 1 : 2]!.push(
        b,
      );
    } else if (
      fuzzy &&
      tiers[3]!.length < limit &&
      ws.every((w, i) => hay.includes(w) || near[i]?.has(b))
    ) {
      tiers[3]!.push(b);
    }
  }
  return tiers.flat().slice(0, limit).map(hintRow);
}

/** Call synchronously from the background's main(). */
export function registerBangs() {
  browser.runtime.onInstalled.addListener(() => {
    fetchBangs().catch(() => {});
  });
}
