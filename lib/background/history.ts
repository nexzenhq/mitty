// In-memory copy of browser history, so typing doesn't hit
// browser.history.search on every keystroke (~200ms each on 18k URLs).
//
// Loading starts just after the worker boots. A snapshot in storage.session
// survives the worker being stopped, so waking up only fetches visits since
// the snapshot. Without one, the most recent entries load first so search
// works right away, and the rest fill in behind them.

import { browser, type Browser } from "wxt/browser";
import {
  frecency,
  textFields,
  textScore,
  type Signals,
  type TextFields,
} from "./ranking";

export interface HistoryEntry extends Signals {
  url: string;
  title: string;
  f: TextFields;
}

type SnapshotRow = [string, string, number, number, number];

const HISTORY_MAX = 50000;
const HISTORY_FIRST = 2000; // first, fast chunk when there's no snapshot
const HISTORY_TOP = 300;
const SAVE_DELAY = 2000;
// A snapshot of 18k entries blocks the worker for ~15ms. Visits can wait,
// since waking up fetches whatever the last snapshot missed. Must stay under
// the 30s after which Chrome stops an idle worker.
const VISIT_SAVE_DELAY = 20_000;
// Indexing 18k entries blocks the worker for ~40ms, so a shortcut that woke
// it gets to open the palette first.
const WARM_DELAY = 30;
// storage.session holds 10MB. A JSON string costs at most 2 bytes per char.
const SNAPSHOT_CHARS = 4_000_000;

let historyIndex: Map<string, HistoryEntry> | null = null;
let historyComplete = false; // false while only recent entries are loaded
let historyLoad: Promise<void> | null = null;
let historyGen = 0; // bumped when history is deleted before the index loads
// Deletions seen during fillHistory().
let fillRemoved: { all: boolean; urls: Set<string> } | null = null;
// Resolves once a snapshot is indexed, or right away without one.
let snapshotLoad: Promise<void> = Promise.resolve();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saveAt = 0;
// URLs whose deleteUrl() is still running: kept out of every result, even
// ones from a snapshot or index that finishes loading meanwhile.
const deleting = new Set<string>();
const notDeleting = (e: { url: string }) => !deleting.has(e.url);

function historyEntry(
  h: Browser.history.HistoryItem,
  prev?: HistoryEntry,
): HistoryEntry {
  const title = h.title || prev?.title || "";
  return {
    url: h.url ?? "",
    title,
    visits: h.visitCount || 0,
    typed: h.typedCount || 0,
    last: h.lastVisitTime || 0,
    f: prev && prev.title === title ? prev.f : textFields(title, h.url),
  };
}

const fetchHistory = (startTime: number, maxResults: number) =>
  browser.history.search({ text: "", startTime, maxResults });

// ---- storage.session snapshot ----
// One JSON string of [url, title, visits, typed, last] rows, newest first.
// (An array of arrays costs ~4x its JSON size in the session quota.)

const toRow = (e: HistoryEntry): SnapshotRow => [
  e.url,
  e.title,
  e.visits,
  e.typed,
  e.last,
];

const fromRow = ([url, title, visits, typed, last]: SnapshotRow) => ({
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
    await browser.storage.session.set({
      historySnap: json,
      historySavedAt: Date.now(),
      // A trimmed snapshot gets topped up from history after restoring.
      historyComplete: historyComplete && kept === rows.length,
    });
  } catch {
    await dropSnapshot();
  }
}

function saveHistorySoon(delay = SAVE_DELAY) {
  const at = Date.now() + delay;
  if (saveTimer !== null) {
    if (saveAt <= at) return;
    clearTimeout(saveTimer);
  }
  saveAt = at;
  saveTimer = setTimeout(saveHistory, delay);
}

function dropSnapshot() {
  return browser.storage.session
    .remove(["historySnap", "historySavedAt", "historyComplete"])
    .catch(() => {});
}

async function readSnapshot() {
  try {
    const s = await browser.storage.session.get([
      "historySnap",
      "historySavedAt",
      "historyComplete",
    ]);
    if (typeof s.historySnap !== "string") return null;
    return {
      rows: JSON.parse(s.historySnap) as SnapshotRow[],
      savedAt: Number(s.historySavedAt) || 0,
      complete: !!s.historyComplete,
    };
  } catch {
    return null;
  }
}

// ---- loading ----

// Index to search with as soon as possible: the snapshot plus visits since,
// or else just the most recent entries.
async function quickIndex(onNoSnapshot: () => void) {
  const snap = await readSnapshot();
  if (snap) {
    const index = new Map(snap.rows.map((r) => [r[0], fromRow(r)]));
    // Catch up on visits made while the worker was stopped.
    const fresh = await fetchHistory(snap.savedAt - 1000, HISTORY_MAX);
    for (const h of fresh) {
      if (h.url) index.set(h.url, historyEntry(h, index.get(h.url)));
    }
    return { index, complete: snap.complete, dirty: fresh.length > 0 };
  }
  onNoSnapshot();
  const recent = await fetchHistory(0, HISTORY_FIRST);
  return {
    index: new Map(recent.map((h) => [h.url ?? "", historyEntry(h)])),
    complete: recent.length < HISTORY_FIRST,
    dirty: true,
  };
}

// Load everything, keeping whatever the live index learned meanwhile.
async function fillHistory() {
  const removed = (fillRemoved = { all: false, urls: new Set() });
  let items: Browser.history.HistoryItem[];
  try {
    items = await fetchHistory(0, HISTORY_MAX);
  } finally {
    fillRemoved = null;
  }
  const full = removed.all
    ? new Map<string, HistoryEntry>()
    : new Map(
        items
          .filter(
            (h) => h.url && !removed.urls.has(h.url) && !deleting.has(h.url),
          )
          .map((h) => [h.url ?? "", historyEntry(h)]),
      );
  for (const [url, e] of historyIndex ?? []) {
    if (deleting.has(url)) continue;
    const old = full.get(url);
    if (!old || e.last >= old.last) full.set(url, e);
  }
  historyIndex = full;
  historyComplete = true;
}

export function loadHistory(): Promise<void> {
  if (historyLoad) return historyLoad;
  const snapshot = Promise.withResolvers<void>();
  snapshotLoad = snapshot.promise;
  historyLoad = (async () => {
    const gen = historyGen;
    const { index, complete, dirty } = await quickIndex(snapshot.resolve);
    if (gen !== historyGen) {
      // History was deleted mid-load: this copy may be stale, retry later.
      historyLoad = null;
      return;
    }
    deleting.forEach((u) => index.delete(u));
    historyIndex = index;
    historyComplete = complete;
    snapshot.resolve();
    if (!complete) {
      await fillHistory();
      saveHistorySoon();
    } else if (dirty) saveHistorySoon(VISIT_SAVE_DELAY);
  })()
    .catch(() => {
      historyLoad = null;
    })
    .finally(snapshot.resolve);
  return historyLoad;
}

/** Load the index soon, once anything the worker woke up for is handled. */
export const warmHistory = () => setTimeout(loadHistory, WARM_DELAY);

// Best-matching entries (text match + frecency), at most HISTORY_TOP.
export async function searchHistory(
  q: string,
  words: string[],
): Promise<HistoryEntry[]> {
  if (!historyIndex) {
    // A snapshot is ready sooner than the slow way below would answer.
    loadHistory();
    await snapshotLoad;
  }
  if (!historyIndex) {
    // No snapshot, so the index is still loading from scratch.
    const items = await browser.history.search({
      text: q,
      maxResults: 100,
      startTime: 0,
    });
    return items.map((h) => historyEntry(h)).filter(notDeleting);
  }
  const now = Date.now();
  const hits: { e: HistoryEntry; score: number }[] = [];
  for (const e of historyIndex.values()) {
    const text = textScore(words, e.f);
    if (text > 0) hits.push({ e, score: 3 * text + frecency(e, now) });
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, HISTORY_TOP)
    .map((h) => h.e);
}

/** The most recently visited entries, newest first. */
export async function recentHistory(limit: number): Promise<HistoryEntry[]> {
  if (!historyIndex) {
    loadHistory();
    const items = await fetchHistory(0, limit + deleting.size);
    return items
      .map((h) => historyEntry(h))
      .filter(notDeleting)
      .slice(0, limit);
  }
  // Top-K in one pass instead of sorting all ~50k entries (~0.5ms vs ~11ms).
  const top: HistoryEntry[] = [];
  for (const e of historyIndex.values()) {
    if (top.length === limit && e.last <= (top[limit - 1]?.last ?? 0)) continue;
    let i = top.length;
    while (i > 0 && (top[i - 1]?.last ?? 0) < e.last) i--;
    top.splice(i, 0, e);
    if (top.length > limit) top.pop();
  }
  return top;
}

/**
 * Delete a URL from history. It leaves the index (and any index still
 * loading) at once, since Chrome's deleteUrl() can take a while.
 */
export async function removeHistory(url: string) {
  deleting.add(url);
  if (historyIndex?.delete(url)) saveHistorySoon();
  fillRemoved?.urls.add(url);
  try {
    await browser.history.deleteUrl({ url });
  } finally {
    deleting.delete(url);
  }
}

// ---- keeping it in sync ----

/** Call synchronously from the background's main(). */
export function registerHistory() {
  // Visits while the index isn't loaded are picked up by the catch-up
  // fetch in quickIndex(), so they need no handling here.
  browser.history.onVisited.addListener((h) => {
    if (!historyIndex || !h.url) return;
    historyIndex.set(h.url, historyEntry(h, historyIndex.get(h.url)));
    saveHistorySoon(VISIT_SAVE_DELAY);
  });

  browser.history.onVisitRemoved.addListener(({ allHistory, urls = [] }) => {
    if (!historyIndex) {
      // Can't patch a snapshot we haven't loaded; throw it away instead.
      historyGen++;
      dropSnapshot();
      return;
    }
    if (allHistory) historyIndex.clear();
    else urls.forEach((u) => historyIndex?.delete(u));
    if (fillRemoved) {
      if (allHistory) fillRemoved.all = true;
      else urls.forEach((u) => fillRemoved?.urls.add(u));
    }
    saveHistorySoon();
  });

  // Titles usually arrive after the visit event.
  browser.tabs.onUpdated.addListener((_tabId, change, tab) => {
    const e = change.title && tab.url ? historyIndex?.get(tab.url) : undefined;
    if (!e || !change.title || e.title === change.title) return;
    e.title = change.title;
    e.f = textFields(change.title, e.url);
    saveHistorySoon(VISIT_SAVE_DELAY);
  });

  warmHistory();
}
