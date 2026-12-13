import { browser } from "wxt/browser";
import type { CurrencyRate } from "../types";

type Targets = Record<string, { count: number; last: number }>;
type Rates = Record<string, { rate: number; date: string }>;
interface Snapshot {
  rates: Rates;
  fetched: number;
}

const HOUR = 60 * 60 * 1000;
const RECENT = 2 * 60 * 1000;

// A recent choice beats frequency. Otherwise break ties by last use.
export function defaultTarget(
  from: string,
  targets: Targets,
  rates: Rates,
  now: number,
) {
  const choices = Object.entries(targets).filter(
    ([code]) => code !== from && rates[code],
  );
  choices.sort(([, a], [, b]) => {
    if (Math.max(a.last, b.last) > now - RECENT) return b.last - a.last;
    return b.count - a.count || b.last - a.last;
  });
  return choices[0]?.[0] ?? (from === "USD" ? "BDT" : "USD");
}

let targets: Promise<Targets> | undefined;

function loadTargets() {
  return (targets ??= browser.storage.local
    .get("currencyTargets")
    .then(({ currencyTargets }) => (currencyTargets ?? {}) as Targets)
    .catch((): Targets => ({})));
}

export async function recordCurrency(to: string) {
  const usage = await loadTargets();
  usage[to] = { count: (usage[to]?.count ?? 0) + 1, last: Date.now() };
  await browser.storage.local.set({ currencyTargets: usage });
}

// Fetch one USD table for all pairs. Neither the amount nor the pair leaves
// the extension in a rate request.
async function fetchRates(): Promise<Snapshot> {
  const response = await fetch(
    "https://api.frankfurter.dev/v2/rates?base=USD",
    {
      credentials: "omit",
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) throw new Error("Rates unavailable");
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) throw new Error("Invalid rates");
  const rates: Rates = {};
  for (const { base, quote, rate, date } of rows) {
    if (
      base === "USD" &&
      typeof quote === "string" &&
      /^[A-Z]{3}$/.test(quote) &&
      Number.isFinite(rate) &&
      rate > 0 &&
      typeof date === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date))
    )
      rates[quote] = { rate, date };
  }
  if (!rates.BDT || !rates.EUR) throw new Error("Incomplete rates");
  rates.USD = { rate: 1, date: new Date().toISOString().slice(0, 10) };
  return { rates, fetched: Date.now() };
}

let snapshot: Snapshot | undefined;
let pending: Promise<Snapshot | undefined> | undefined;
let retryAfter = 0;

async function loadRates() {
  if (Date.now() < retryAfter) return snapshot;
  if (!snapshot) {
    const stored = await browser.storage.local
      .get("currencyRates")
      .catch(() => null);
    snapshot = stored?.currencyRates as Snapshot | undefined;
  }
  if (snapshot && Date.now() - snapshot.fetched < HOUR) return snapshot;
  try {
    snapshot = await fetchRates();
    browser.storage.local.set({ currencyRates: snapshot }).catch(() => {});
  } catch {
    // Use the last dated table offline without retrying on every keystroke.
    retryAfter = Date.now() + 30_000;
  }
  return snapshot;
}

export async function currencyRate(
  from: string,
  target?: string,
): Promise<CurrencyRate | null> {
  // Successive keystrokes and palettes in other tabs share the same request.
  pending ??= loadRates().finally(() => {
    pending = undefined;
  });
  const [table, usage] = await Promise.all([pending, loadTargets()]);
  if (!table) return null;
  const { rates } = table;
  const to = target ?? defaultTarget(from, usage, rates, Date.now());
  const a = rates[from];
  const b = rates[to];
  if (!a || !b) return null;
  return { to, rate: b.rate / a.rate, date: a.date < b.date ? a.date : b.date };
}
