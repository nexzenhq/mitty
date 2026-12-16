// Past calculator answers and currency conversions, for the "Calculator
// History" view. The palette saves one when its answer is copied or stays
// on screen for a second; answers are kept as shown, never recomputed.

import { browser } from "wxt/browser";
import type { CalcEntry, Item } from "../types";

const KEY = "calcHistory";
const MAX = 200;

const norm = (expr: string) => expr.trim().toLowerCase().replace(/\s+/g, " ");

const load = async (): Promise<CalcEntry[]> => {
  const { [KEY]: saved } = await browser.storage.local.get(KEY);
  return Array.isArray(saved) ? (saved as CalcEntry[]) : [];
};

// Writes run one at a time so a save and a delete can't drop each other.
let queue = Promise.resolve();
const update = (change: (entries: CalcEntry[]) => CalcEntry[]) => {
  queue = queue
    .then(async () => {
      const entries = change(await load());
      await browser.storage.local.set({ [KEY]: entries.slice(0, MAX) });
    })
    .catch(() => {});
  return queue;
};

/** Newest first; saving the same expression again moves it to the top. */
export const recordCalc = (entry: CalcEntry) => {
  const key = norm(entry.expr);
  if (!key || !entry.answer) return queue;
  return update((all) => [entry, ...all.filter((e) => norm(e.expr) !== key)]);
};

export const removeCalc = (expr: string) =>
  update((all) => all.filter((e) => norm(e.expr) !== norm(expr)));

export const clearCalc = () => update(() => []);

/** "Today", "Yesterday", or a date like "Dec 10" (with the year if older). */
const dayLabel = (at: number, now: Date) => {
  const day = new Date(at);
  const start = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(day)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return day.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: day.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
};

/** Rows for the view: entries whose expression or answer has every word. */
export const calcHistoryRows = async (
  words: string[],
  now = new Date(),
): Promise<Item[]> => {
  const hits = (await load()).filter((e) => {
    const hay = `${e.expr} ${e.answer}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  let last = "";
  return hits.map((e) => {
    const group = dayLabel(e.at, now);
    const row: Item = {
      kind: "calcEntry",
      title: e.expr,
      label: e.answer,
      glyph: e.kind === "currency" ? "⇄" : "=",
      ...(group !== last && { group }),
    };
    last = group;
    return row;
  });
};
