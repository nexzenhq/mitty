// Learns from what you pick, like Raycast: each item keeps a use count and
// last-used time, and each typed query remembers which item it led to.
// Typing a prefix of an earlier query ("newta" after "newtab") counts too.

import { browser } from "wxt/browser";
import type { Item } from "../types";
import { DAY } from "./ranking";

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
const MAX_QUERY_LEN = 40;
// A pick a month old counts about a third as much as one made today.
const HALF_LIFE = 20 * DAY;

// Keys are typed text ("__proto__", "constructor"), so every map has no
// prototype. Storage round-trips drop that, hence `bare` on load.
const bare = <T>(o: Record<string, T> = {}): Record<string, T> =>
  Object.assign(Object.create(null), o);

let usage: Usage = { items: bare(), picks: bare() };
let loaded: Promise<void> | null = null;

export function loadUsage(): Promise<void> {
  loaded ??= browser.storage.local
    .get(STORE_KEY)
    .then((s) => {
      const u = s[STORE_KEY] as Usage | undefined;
      if (!u?.items || !u.picks) return;
      const picks = bare<Record<string, Use>>();
      for (const [q, m] of Object.entries(u.picks)) picks[q] = bare(m);
      usage = { items: bare(u.items), picks };
    })
    .catch(() => {});
  return loaded;
}

/** Identity of an item across result kinds; null for rows that never learn. */
export function usageKey(item: Item): string | null {
  if (item.suggest) return null;
  if (item.kind === "command") return item.id ? `cmd:${item.id}` : null;
  // The typed-query row: picking it teaches "just search for this".
  if (item.kind === "search") return "search";
  if (item.kind === "bang" || item.kind === "bangHint") return null;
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
function prune<T>(map: Record<string, T>, max: number, last: (v: T) => number) {
  const keys = Object.keys(map);
  if (keys.length <= max) return;
  keys
    .sort((a, b) => last(map[b]!) - last(map[a]!))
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
    prune(usage.picks[q]!, 20, lastUse);
  }
  prune(usage.items, MAX_ITEMS, lastUse);
  prune(usage.picks, MAX_QUERIES, latestPick);
  await browser.storage.local.set({ [STORE_KEY]: usage }).catch(() => {});
}

/** Overall use, decayed: 0 for never used, about 1 per recent use (log). */
export function itemFrecency(item: Item, now = Date.now()): number {
  const key = usageKey(item);
  const u = key ? usage.items[key] : undefined;
  return u ? Math.log2(1 + u.n) * decay(u.last, now) : 0;
}

/**
 * Learned picks for this query, per item key. Earlier queries this one is a
 * prefix of count in proportion to how much of them was typed.
 */
export function queryPicks(raw: string, now = Date.now()): Map<string, number> {
  const q = normQuery(raw);
  const out = new Map<string, number>();
  if (q.length < 2) return out;
  for (const [s, keys] of Object.entries(usage.picks)) {
    if (!s.startsWith(q)) continue;
    const weight = q.length / s.length;
    for (const [key, u] of Object.entries(keys)) {
      const v = u.n * weight * decay(u.last, now);
      out.set(key, (out.get(key) || 0) + v);
    }
  }
  return out;
}
