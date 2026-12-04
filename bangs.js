// DuckDuckGo-style !bangs, resolved locally (same idea as unduck).
// Loaded by background.js via importScripts.

const BANG_SOURCE = "https://duckduckgo.com/bang.js";
const BANG_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const BANG_HINTS = 6;

// Used until the full list has been fetched once (first run, offline).
// [trigger, name, domain, url, rank]
const FALLBACK_BANGS = [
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

let bangByTrigger = null; // Map trigger -> entry
let bangsByRank = null; // entries sorted by popularity, for autocomplete
let bangLoad = null;

function indexBangs(list) {
  bangsByRank = list
    .map(([t, s, d, u, r]) => ({ t, s, d, u, r }))
    .sort((a, b) => b.r - a.r || a.t.length - b.t.length);
  bangByTrigger = new Map(bangsByRank.map((b) => [b.t, b]));
}

async function fetchBangs() {
  const res = await fetch(BANG_SOURCE);
  if (!res.ok) throw new Error(`bang.js ${res.status}`);
  const raw = await res.json();
  const list = raw
    .filter((b) => b.t && b.u)
    .map((b) => [b.t.toLowerCase(), b.s, b.d, b.u, b.r || 0]);
  await chrome.storage.local.set({ bangs: list, bangsFetchedAt: Date.now() });
  indexBangs(list);
}

function loadBangs() {
  bangLoad ??= (async () => {
    const { bangs, bangsFetchedAt = 0 } = await chrome.storage.local.get([
      "bangs",
      "bangsFetchedAt",
    ]);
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

function bangUrl(bang, terms) {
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

const bangIcon = (bang) => `https://${bang.d}/`;

// Returns rows for a query that contains bangs, or null to search normally.
//   "!yt cats" / "cats !yt" -> "Search YouTube" row
//   "cats !y"               -> autocomplete rows for the trailing !token
async function bangRows(q) {
  if (!q.includes("!")) return null;
  await loadBangs();

  const tokens = q.split(/\s+/).filter(Boolean);
  const isBang = (tok) => tok.length > 1 && tok.startsWith("!");
  const hit = tokens.find(
    (tok) => isBang(tok) && bangByTrigger.has(tok.slice(1).toLowerCase()),
  );

  const rows = [];
  if (hit) {
    const bang = bangByTrigger.get(hit.slice(1).toLowerCase());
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
    const prefix = tail[1].toLowerCase();
    const hints = [];
    const exact = bangByTrigger.get(prefix);
    if (exact) hints.push(exact);
    for (const b of bangsByRank) {
      if (hints.length >= BANG_HINTS) break;
      if (b !== exact && b.t.startsWith(prefix)) hints.push(b);
    }
    for (const b of hints) {
      rows.push({
        kind: "bangHint",
        title: `!${b.t}`,
        sub: b.s,
        complete: `!${b.t} `,
        iconUrl: bangIcon(b),
        label: "Complete",
      });
    }
  }

  return rows.length ? rows : null;
}

chrome.runtime.onInstalled.addListener(() => {
  fetchBangs().catch(() => {});
});
