import { browser } from "wxt/browser";
import { CRYPTO } from "../crypto";
import type { CurrencyRate } from "../types";

type Targets = Record<string, { count: number; last: number }>;
type Rates = Record<string, number>;
interface Snapshot {
  rates: Rates;
  fetched: number;
}

const CACHE_TTL = 10 * 60_000;
const RECENT = 2 * 60 * 1000;

// A recent choice beats frequency. Otherwise break ties by last use.
export const defaultTarget = (
  from: string,
  targets: Targets,
  rates: Rates,
  now: number,
) => {
  const choices = Object.entries(targets).filter(
    ([code]) => code !== from && !CRYPTO[code] && rates[code],
  );
  choices.sort(([, a], [, b]) => {
    if (Math.max(a.last, b.last) > now - RECENT) return b.last - a.last;
    return b.count - a.count || b.last - a.last;
  });
  return choices[0]?.[0] ?? (from === "USD" ? "BDT" : "USD");
};

let targets: Promise<Targets> | undefined;

const loadTargets = () =>
  (targets ??= browser.storage.local
    .get("currencyTargets")
    .then(({ currencyTargets }) => (currencyTargets ?? {}) as Targets)
    .catch((): Targets => ({})));

export const recordCurrency = async (to: string) => {
  const usage = await loadTargets();
  usage[to] = { count: (usage[to]?.count ?? 0) + 1, last: Date.now() };
  await browser.storage.local.set({ currencyTargets: usage });
};

// Fetch one USD table for all pairs. Neither the amount nor the pair leaves
// the extension in a rate request.
const fetchRates = async (): Promise<Snapshot> => {
  const response = await fetch(
    "https://api.coinbase.com/v2/exchange-rates?currency=USD",
    { credentials: "omit", signal: AbortSignal.timeout(5000) },
  );
  if (!response.ok) throw new Error("Rates unavailable");
  const { data } = (await response.json()) as {
    data?: { currency?: string; rates?: Record<string, string> };
  };
  if (data?.currency !== "USD" || !data.rates) throw new Error("Invalid rates");
  const rates: Rates = {};
  for (const code of [
    ...Intl.supportedValuesOf("currency"),
    ...Object.keys(CRYPTO),
  ]) {
    const rate = Number(data.rates[code]);
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate;
  }
  if (!rates.BDT || !rates.EUR || !rates.BTC)
    throw new Error("Incomplete rates");
  rates.USD = 1;
  return { rates, fetched: Date.now() };
};

let snapshot: Snapshot | undefined;
let pending: Promise<Snapshot | undefined> | undefined;
let retryAfter = 0;

const loadRates = async () => {
  if (Date.now() < retryAfter) return snapshot;
  if (!snapshot) {
    const stored = await browser.storage.local
      .get("currencyRates")
      .catch(() => null);
    // Older caches stored dated objects instead of numeric rates.
    const cached = stored?.currencyRates as Snapshot | undefined;
    if (cached?.rates?.USD === 1) snapshot = cached;
  }
  if (snapshot && Date.now() - snapshot.fetched < CACHE_TTL) return snapshot;
  try {
    snapshot = await fetchRates();
    browser.storage.local.set({ currencyRates: snapshot }).catch(() => {});
  } catch {
    // Use the last dated table offline without retrying on every keystroke.
    retryAfter = Date.now() + 30_000;
  }
  return snapshot;
};

export const currencyRate = async (
  from: string,
  target?: string,
): Promise<CurrencyRate | null> => {
  // Successive keystrokes and palettes in other tabs share the same request.
  pending ??= loadRates().finally(() => {
    pending = undefined;
  });
  const [table, usage] = await Promise.all([pending, loadTargets()]);
  if (!table) return null;
  const { rates, fetched } = table;
  const to = target ?? defaultTarget(from, usage, rates, Date.now());
  if (!rates[from] || !rates[to]) return null;
  return {
    to,
    rate: rates[to] / rates[from],
    date: new Date(fetched).toISOString().slice(0, 10),
  };
};
