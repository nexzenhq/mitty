// In-memory copy of browser history, so typing doesn't hit
// chrome.history.search on every keystroke (~200ms each on 18k URLs).
//
// Loading starts when the worker boots. A snapshot in storage.session
// survives the worker being stopped, so waking up only fetches visits since
// the snapshot. Without one, the most recent entries load first so search
// works right away, and the rest fill in behind them.

const HISTORY_MAX = 50000;
const HISTORY_FIRST = 2000; // first, fast chunk when there's no snapshot
const HISTORY_TOP = 300;
const SAVE_DELAY = 2000;
// storage.session holds 10MB. A JSON string costs at most 2 bytes per char.
const SNAPSHOT_CHARS = 4_000_000;

let historyIndex = null; // Map url -> entry
let historyComplete = false; // false while only recent entries are loaded
let historyLoad = null;
let historyGen = 0; // bumped when history is deleted before the index loads
let fillRemoved = null; // { all, urls } deletions seen during fillHistory()
let saveTimer = null;

// Lowercased fields for matching, computed once per entry.
function textFields(title, url) {
  return {
    // Every results page ends in "- Google Search"; don't let that match.
    t: (title || "").replace(/ - Google Search$/, "").toLowerCase(),
    u: (url || "").toLowerCase(),
    host: hostOf(url),
  };
}

function historyEntry(h, prev) {
  const title = h.title || prev?.title || "";
  return {
    url: h.url,
    title,
    visits: h.visitCount || 0,
    typed: h.typedCount || 0,
    last: h.lastVisitTime || 0,
    f: prev && prev.title === title ? prev.f : textFields(title, h.url),
  };
}

const fetchHistory = (startTime, maxResults) =>
  chrome.history.search({ text: "", startTime, maxResults });

// ---- storage.session snapshot ----
// One JSON string of [url, title, visits, typed, last] rows, newest first.
// (An array of arrays costs ~4x its JSON size in the session quota.)

const toRow = (e) => [e.url, e.title, e.visits, e.typed, e.last];

const fromRow = ([url, title, visits, typed, last]) => ({
  url,
  title,
  visits,
  typed,
  last,
  f: textFields(title, url),
});

async function saveHistory() {
  saveTimer = null;
  if (!historyIndex) return;
  const rows = Array.from(historyIndex.values())
    .sort((a, b) => b.last - a.last)
    .map(toRow);
  let kept = rows.length;
  let json = JSON.stringify(rows);
  while (json.length > SNAPSHOT_CHARS && kept > HISTORY_FIRST) {
    kept = Math.floor(kept * 0.75);
    json = JSON.stringify(rows.slice(0, kept));
  }
  try {
    await chrome.storage.session.set({
      historySnap: json,
      historySavedAt: Date.now(),
      // A trimmed snapshot gets topped up from history after restoring.
      historyComplete: historyComplete && kept === rows.length,
    });
  } catch {
    await dropSnapshot();
  }
}

function saveHistorySoon() {
  if (saveTimer === null) saveTimer = setTimeout(saveHistory, SAVE_DELAY);
}

function dropSnapshot() {
  return chrome.storage.session
    .remove(["historySnap", "historySavedAt", "historyComplete"])
    .catch(() => {});
}

async function readSnapshot() {
  try {
    const s = await chrome.storage.session.get([
      "historySnap",
      "historySavedAt",
      "historyComplete",
    ]);
    if (!s.historySnap) return null;
    return {
      rows: JSON.parse(s.historySnap),
      savedAt: s.historySavedAt || 0,
      complete: !!s.historyComplete,
    };
  } catch {
    return null;
  }
}

// ---- loading ----

// Index to search with as soon as possible: the snapshot plus visits since,
// or else just the most recent entries.
async function quickIndex() {
  const snap = await readSnapshot();
  if (snap) {
    const index = new Map(snap.rows.map((r) => [r[0], fromRow(r)]));
    // Catch up on visits made while the worker was stopped.
    const fresh = await fetchHistory(snap.savedAt - 1000, HISTORY_MAX);
    for (const h of fresh) index.set(h.url, historyEntry(h, index.get(h.url)));
    return { index, complete: snap.complete, dirty: fresh.length > 0 };
  }
  const recent = await fetchHistory(0, HISTORY_FIRST);
  return {
    index: new Map(recent.map((h) => [h.url, historyEntry(h)])),
    complete: recent.length < HISTORY_FIRST,
    dirty: true,
  };
}

// Load everything, keeping whatever the live index learned meanwhile.
async function fillHistory() {
  const removed = (fillRemoved = { all: false, urls: new Set() });
  let items;
  try {
    items = await fetchHistory(0, HISTORY_MAX);
  } finally {
    fillRemoved = null;
  }
  const full = removed.all
    ? new Map()
    : new Map(
        items
          .filter((h) => !removed.urls.has(h.url))
          .map((h) => [h.url, historyEntry(h)]),
      );
  for (const [url, e] of historyIndex) {
    const old = full.get(url);
    if (!old || e.last >= old.last) full.set(url, e);
  }
  historyIndex = full;
  historyComplete = true;
}

function loadHistory() {
  historyLoad ??= (async () => {
    const gen = historyGen;
    const { index, complete, dirty } = await quickIndex();
    if (gen !== historyGen) {
      // History was deleted mid-load: this copy may be stale, retry later.
      historyLoad = null;
      return;
    }
    historyIndex = index;
    historyComplete = complete;
    if (!complete) await fillHistory();
    if (dirty || !complete) saveHistorySoon();
  })().catch(() => {
    historyLoad = null;
  });
  return historyLoad;
}

// Best-matching entries (text match + frecency), at most HISTORY_TOP.
async function searchHistory(q, words) {
  if (!historyIndex) {
    // Still loading: answer this one the slow way.
    loadHistory();
    const items = await chrome.history.search({
      text: q,
      maxResults: 100,
      startTime: 0,
    });
    return items.map((h) => historyEntry(h));
  }
  const now = Date.now();
  const hits = [];
  for (const e of historyIndex.values()) {
    const text = textScore(words, e.f);
    if (text > 0) hits.push({ e, score: 3 * text + frecency(e, now) });
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, HISTORY_TOP)
    .map((h) => h.e);
}

// ---- keeping it in sync ----

// Visits while the index isn't loaded are picked up by the catch-up
// fetch in quickIndex(), so they need no handling here.
chrome.history.onVisited.addListener((h) => {
  if (!historyIndex) return;
  historyIndex.set(h.url, historyEntry(h, historyIndex.get(h.url)));
  saveHistorySoon();
});

chrome.history.onVisitRemoved.addListener(({ allHistory, urls = [] }) => {
  if (!historyIndex) {
    // Can't patch a snapshot we haven't loaded; throw it away instead.
    historyGen++;
    dropSnapshot();
    return;
  }
  if (allHistory) historyIndex.clear();
  else urls.forEach((u) => historyIndex.delete(u));
  if (fillRemoved) {
    if (allHistory) fillRemoved.all = true;
    else urls.forEach((u) => fillRemoved.urls.add(u));
  }
  saveHistorySoon();
});

// Titles usually arrive after the visit event.
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  const e = change.title && historyIndex?.get(tab.url);
  if (!e || e.title === change.title) return;
  e.title = change.title;
  e.f = textFields(change.title, e.url);
  saveHistorySoon();
});

// Start now: the worker usually wakes (on a visit, a tab event) well
// before the panel opens.
loadHistory();
