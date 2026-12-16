// Learns from what you pick, like Raycast: each item keeps a use count and
// last-used time, and each typed query remembers which item it led to.
// Typing a prefix of an earlier query ("newta" after "newtab") counts too.

import { browser } from "wxt/browser";
import type { Item } from "../types";
import { DAY, nearPrefix, nearWord } from "./ranking";

interface Use {
  n: number;
  last: number;
}

interface Usage {
  /** Item key -> overall use. */
  items: Record<string, Use>;
  /** Typed query -> item key -> picks for that query. */
  picks: Record<string, Record<string, Use>>;
}

const STORE_KEY = "usage";
const MAX_ITEMS = 500;
const MAX_QUERIES = 500;
const PICKS_PER_QUERY = 5;
const MAX_QUERY_LEN = 40;
// Picks made close together are saved in one write.
const SAVE_DELAY = 1000;
// A pick a month old counts about a third as much as one made today.
const HALF_LIFE = 20 * DAY;
const MIN = 60 * 1000;

// Keys are typed text ("__proto__", "constructor"), so every map has no
// prototype.
const bare = <T>(o: Record<string, T> = {}): Record<string, T> =>
  Object.assign(Object.create(null), o);

let usage: Usage = { items: bare(), picks: bare() };
let loaded: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * On disk, each URL or command key is written once in `keys` and referenced
 * by index, and times are in minutes. A full store (500 items, 500 queries x
 * 5 picks) stays around 100-150 kB instead of megabytes.
 */
type Row = [key: number, n: number, lastMin: number];
interface Stored {
  v: 2;
  keys: string[];
  items: Row[];
  picks: [query: string, rows: Row[]][];
}

function pack(u: Usage): Stored {
  const keys: string[] = [];
  const index = new Map<string, number>();
  const row = (key: string, { n, last }: Use): Row => {
    let i = index.get(key);
    if (i === undefined) {
      i = keys.push(key) - 1;
      index.set(key, i);
    }
    // Floor: a time rounded up would sit in the future and outrank newer picks.
    return [i, n, Math.floor(last / MIN)];
  };
  return {
    v: 2,
    keys,
    items: Object.entries(u.items).map(([k, use]) => row(k, use)),
    picks: Object.entries(u.picks).map(([q, m]) => [
      q,
      Object.entries(m).map(([k, use]) => row(k, use)),
    ]),
  };
}

function unpack(s: Stored): Usage {
  const out: Usage = { items: bare(), picks: bare() };
  const fill = (map: Record<string, Use>, rows: Row[]) => {
    for (const [i, n, lastMin] of rows) {
      const key = s.keys[i];
      if (key !== undefined) map[key] = { n, last: lastMin * MIN };
    }
  };
  fill(out.items, s.items);
  for (const [q, rows] of s.picks) fill((out.picks[q] = bare()), rows);
  return out;
}

export function loadUsage(): Promise<void> {
  loaded ??= browser.storage.local
    .get(STORE_KEY)
    .then((s) => {
      const u = s[STORE_KEY] as Stored | Usage | undefined;
      if (!u) return;
      if ("v" in u && u.v === 2) {
        usage = unpack(u);
      } else if ("items" in u && u.picks) {
        // First version stored the maps as is.
        const old = u as Usage;
        const picks = bare<Record<string, Use>>();
        for (const [q, m] of Object.entries(old.picks)) {
          picks[q] = bare(m);
          prune(picks[q]!, PICKS_PER_QUERY, lastUse);
        }
        usage = { items: bare(old.items), picks };
      }
    })
    .catch(() => {});
  return loaded;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (typeof __MITTY_PERF__ !== "undefined" && __MITTY_PERF__) {
      const t0 = performance.now();
      const packed = pack(usage);
      const bytes = new TextEncoder().encode(JSON.stringify(packed)).length;
      const writes = (globalThis.__perfUsageWrites ??= []);
      browser.storage.local.set({ [STORE_KEY]: packed }).then(
        () => writes.push({ ms: performance.now() - t0, bytes, ok: true }),
        () => writes.push({ ms: performance.now() - t0, bytes, ok: false }),
      );
      return;
    }
    browser.storage.local.set({ [STORE_KEY]: pack(usage) }).catch(() => {});
  }, SAVE_DELAY);
}

/** Identity of an item across result kinds; null for rows that never learn. */
export function usageKey(item: Item): string | null {
  if (item.suggest) return null;
  if (item.kind === "command") return item.id ? `cmd:${item.id}` : null;
  // The typed-query row: picking it teaches "just search for this".
  if (item.kind === "search") return "search";
  if (item.kind === "bang" || item.kind === "bangHint") return null;
  if (item.kind === "weather") return null;
  return item.url ? `url:${item.url}` : null;
}

const normQuery = (q: string) =>
  q.trim().toLowerCase().replace(/\s+/g, " ").slice(0, MAX_QUERY_LEN);

const decay = (last: number, now: number) =>
  Math.pow(0.5, Math.max(0, now - last) / HALF_LIFE);

function bump(map: Record<string, Use>, key: string, now: number) {
  const u = (map[key] ??= { n: 0, last: 0 });
  u.n += 1;
  u.last = now;
}

// Keep the `max` keys used most recently.
function prune<T>(
  map: Record<string, T>,
  max: number,
  last: (v: T) => number,
  keep?: string,
) {
  const keys = Object.keys(map);
  if (keys.length <= max) return;
  // The key just used always stays, whatever the stored times say.
  const rank = (k: string) => (k === keep ? Infinity : last(map[k]!));
  keys
    .sort((a, b) => rank(b) - rank(a))
    .slice(max)
    .forEach((k) => delete map[k]);
}

const lastUse = (u: Use) => u.last;
const latestPick = (m: Record<string, Use>) =>
  Math.max(0, ...Object.values(m).map(lastUse));

export async function recordUse(raw: string, item: Item): Promise<void> {
  const key = usageKey(item);
  if (!key) return;
  await loadUsage();
  const now = Date.now();
  const q = normQuery(raw);
  if (key !== "search") bump(usage.items, key, now);
  if (q) {
    bump((usage.picks[q] ??= bare()), key, now);
    prune(usage.picks[q]!, PICKS_PER_QUERY, lastUse, key);
  }
  prune(usage.items, MAX_ITEMS, lastUse, key);
  prune(usage.picks, MAX_QUERIES, latestPick, q);
  scheduleSave();
}

/** Overall use, decayed: 0 for never used, about 1 per recent use (log). */
export function itemFrecency(item: Item, now = Date.now()): number {
  const key = usageKey(item);
  const u = key ? usage.items[key] : undefined;
  return u ? Math.log2(1 + u.n) * decay(u.last, now) : 0;
}

// Each typed word within its own typo limit of the same word of the earlier
// query; the last one may be half typed.
function nearQuery(words: string[], s: string): boolean {
  const done = s.split(" ");
  if (words.length > done.length) return false;
  return words.every((w, i) =>
    i === words.length - 1 ? nearPrefix(w, done[i]!) : nearWord(w, done[i]!),
  );
}

/**
 * Learned picks for this query, per item key. Earlier queries this one is a
 * prefix of count in proportion to how much of them was typed; with a typo
 * ("searh" for "search"), half as much.
 */
export function queryPicks(raw: string, now = Date.now()): Map<string, number> {
  const q = normQuery(raw);
  const out = new Map<string, number>();
  if (q.length < 2) return out;
  const words = q.split(" ");
  for (const [s, keys] of Object.entries(usage.picks)) {
    const exact = s.startsWith(q);
    if (!exact && !nearQuery(words, s)) continue;
    const weight = (q.length / s.length) * (exact ? 1 : 0.5);
    for (const [key, u] of Object.entries(keys)) {
      const v = u.n * weight * decay(u.last, now);
      out.set(key, (out.get(key) || 0) + v);
    }
  }
  return out;
}
