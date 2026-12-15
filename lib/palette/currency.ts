import { CRYPTO } from "../crypto";
import type { CurrencyRate } from "../types";
import { evaluateQuery, parseQuery, unitSuffix } from "./calc";
import { findUnit } from "./units";

const symbols: Record<string, string> = {
  $: "USD",
  "£": "GBP",
  "€": "EUR",
  "৳": "BDT",
  "₹": "INR",
  "¥": "JPY",
};
let codes: Set<string> | undefined;
let names: Intl.DisplayNames | undefined;
let aliases: Map<string, string> | undefined;

const cryptoNames = new Map(
  Object.entries(CRYPTO).flatMap(([code, name]) => [
    [code.toLowerCase(), code],
    [name.toLowerCase(), code],
  ]),
);
cryptoNames.set("ether", "ETH");
cryptoNames.set("bitcoins", "BTC");

/** A coin's code from its code or name ("btc", "Bitcoin"). */
export function cryptoCode(input: string) {
  return cryptoNames.get(input.toLowerCase().trim());
}

export function currencyName(code: string) {
  if (CRYPTO[code]) return CRYPTO[code];
  names ??= new Intl.DisplayNames("en", { type: "currency" });
  return names.of(code) ?? code;
}

// ISO currency codes start with the region (including EU for EUR).
// X codes and the former Netherlands Antilles have no single flag here.
export function currencyFlag(code: string) {
  if (code.startsWith("X") || code === "ANG" || CRYPTO[code]) return;
  return code.slice(0, 2).toLowerCase();
}

function normalizeName(name: string) {
  return name
    .toLowerCase()
    .replace(/^króna$/, "icelandic krona")
    .normalize("NFD")
    .replace(/\p{M}|[.ʼʻ’']/gu, "")
    .replace(/&/g, " and ")
    .replace(/[\s-]+/g, " ");
}

// Only build this index on the first name lookup in a palette. Codes and
// symbols don't need it. Intl supplies irregular plurals like "Danish kroner".
function currencyAliases(currencies: Set<string>) {
  const full = new Map<string, string>();
  const short = new Map<string, string | null>();
  for (const code of currencies) {
    const name = currencyName(code);
    // Some runtimes also list retired currencies with dates in parentheses.
    if (name.includes("(")) {
      full.set(normalizeName(name), code);
      continue;
    }
    const plural = new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      currencyDisplay: "name",
    })
      .formatToParts(2)
      .find((part) => part.type === "currency")?.value;
    for (const form of [name, plural, name + "s"]) {
      if (!form || !/^\p{L}/u.test(form)) continue;
      const key = normalizeName(form);
      full.set(key, code);
      const unit = key.slice(key.lastIndexOf(" ") + 1);
      short.set(
        unit,
        short.has(unit) && short.get(unit) !== code ? null : code,
      );
    }
  }
  // Unqualified names must not depend on the order of the currency list.
  for (const [unit, code] of short) {
    if (code && !full.has(unit)) full.set(unit, code);
  }
  for (const [unit, code] of Object.entries({
    dollar: "USD",
    "american dollar": "USD",
    "united states dollar": "USD",
    pound: "GBP",
    "pound sterling": "GBP",
    "pounds sterling": "GBP",
    sterling: "GBP",
    rupee: "INR",
    franc: "CHF",
    dirham: "AED",
    riyal: "SAR",
    peso: "MXN",
    won: "KRW",
    ruble: "RUB",
    lira: "TRY",
    krona: "SEK",
    yuan: "CNY",
    renminbi: "CNY",
    "uae dirham": "AED",
    koruna: "CZK",
    kyat: "MMK",
  })) {
    full.set(unit, code);
    full.set(unit + "s", code);
  }
  full.set("reais", "BRL");
  full.set("brazilian reais", "BRL");
  return full;
}

function currencyCode(input: string) {
  if (Object.hasOwn(symbols, input)) return symbols[input];
  if (input.length === 3) {
    codes ??= new Set(Intl.supportedValuesOf("currency"));
    const code = input.toUpperCase();
    if (codes.has(code)) return code;
  }
  if (!/^\p{L}/u.test(input) || input.length < 3) return;
  // Avoid building the ~300-currency Intl alias table on physical unit probes.
  // "pound"/"pounds" is the only unit alias that overlaps with a currency name.
  if (!aliases && findUnit(input) && !/^pounds?$/i.test(input)) return;
  codes ??= new Set(Intl.supportedValuesOf("currency"));
  aliases ??= currencyAliases(codes);
  return aliases.get(normalizeName(input));
}

// Grouped amounts can be pasted straight back from the result card.
function parseAmount(text: string) {
  const match =
    /^([$£€৳₹¥])?\s*([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+))\s*(.*)$/.exec(
      text,
    );
  if (!match) return null;
  const [, symbol, number, source = ""] = match;
  if (symbol && source) return null;
  const unit = symbol || source;
  const currency = unit ? currencyCode(unit) : undefined;
  const num = Number(number!.replaceAll(",", ""));
  if (!Number.isFinite(num) || (unit && !currency)) return null;
  return { num, text, currency };
}

export interface CurrencyOptions {
  units?: boolean;
  remBase?: number;
  crypto?: boolean;
}

/** A single amount or arithmetic expression with an optional target. */
export function parseCurrency(q: string, opts: CurrencyOptions = {}) {
  const [text, join, target, extra] = q.trim().split(/\s+(to|in)\s+/i, 4);
  if (!text || !/^[+−($£€৳₹¥.\d-]/.test(text) || !/[\p{L}$£€৳₹¥]/u.test(text))
    return null;
  // One amount: any currency name works, even "US Dollar (Next day)".
  const to = target ? currencyCode(target) : undefined;
  const single = extra || (target && !to) ? null : parseAmount(text);
  if (single?.currency) {
    return {
      text,
      join,
      target,
      to,
      from: single.currency,
      amount: single.num,
      math: null,
    };
  }
  // Arithmetic, and money per unit like "8 dollars/hour in gbp".
  const query = parseQuery(q, {
    units: opts.units ?? true,
    remBase: opts.remBase,
    currency: opts.crypto
      ? (text) => currencyCode(text) ?? cryptoCode(text)
      : currencyCode,
  });
  if (!query?.currencies.size) return null;
  // A dry run checks the expression makes sense before asking for rates.
  const dry = evaluateQuery(query);
  const money = dry?.u.find((x) => x.def.currency);
  if (!dry || !money) return null;
  const [from] = query.currencies;
  // A lone amount, like "5 btc": convert it to the usual target.
  if (!query.parsed.acted && !query.to && query.parsed.units.length === 1) {
    return {
      text: query.text,
      join: undefined,
      target: undefined,
      to: undefined,
      from: from!,
      amount: dry.n,
      math: null,
    };
  }
  return {
    text: query.text,
    join: query.join,
    target: query.target,
    to: query.to?.find((x) => x.def.currency)?.def.currency,
    from: from!,
    amount: dry.n,
    math: query,
  };
}

export type CurrencyQuery = NonNullable<ReturnType<typeof parseCurrency>>;

type Lookup = (from: string, to?: string) => Promise<CurrencyRate | null>;

export async function convertCurrency(query: CurrencyQuery, lookup: Lookup) {
  const { from, to, math, amount } = query;
  if (!math) {
    const rate = await lookup(from, to);
    if (!rate) return null;
    return {
      to: rate.to,
      date: rate.date,
      answer: formatCurrency(amount * rate.rate, rate.to),
    };
  }

  // Everything is worth something in the first currency. Only the final
  // answer is rounded.
  const codes = new Set(math.currencies);
  codes.delete(from);
  const quotes = await Promise.all(
    [...codes].map((code) => lookup(from, code)),
  );
  const factors = new Map<string, number>();
  let date: string | undefined;
  for (const quote of quotes) {
    if (!quote) return null;
    factors.set(quote.to, 1 / quote.rate);
    if (!date || quote.date < date) date = quote.date;
  }
  const result = evaluateQuery(math, { base: from, factors });
  const money = result?.u.find((x) => x.def.currency)?.def.currency;
  if (!result || !money) return null;
  return {
    to: money,
    date,
    answer:
      formatCurrency(result.n, money) + unitSuffix(result.u, result.n, true),
  };
}

export function formatCurrency(value: number, to: string) {
  if (!Number.isFinite(value)) return "";
  // Coins trade in tiny fractions; Intl only knows ISO currencies.
  if (CRYPTO[to]) {
    const digits = Math.max(
      6,
      Math.floor(Math.log10(Math.abs(value) || 1)) + 1,
    );
    return `${new Intl.NumberFormat("en-US", { maximumSignificantDigits: Math.min(21, digits) }).format(value)} ${to}`;
  }
  const options = { style: "currency", currency: to } as const;
  const money = new Intl.NumberFormat("en-US", options);
  // Keep small conversions readable even below one minor unit.
  const digits = money.resolvedOptions().maximumFractionDigits ?? 2;
  const formatted =
    value && Math.abs(value) < 10 ** -digits
      ? new Intl.NumberFormat("en-US", {
          ...options,
          maximumSignificantDigits: 3,
        }).format(value)
      : money.format(value);
  // Place ISO codes after the amount while leaving symbols like $ in front.
  return formatted.replace(/^(-?)([A-Z]{3})\s+(.+)$/, "$1$3 $2");
}

export function rateDate(date: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (date === today) return "Updated today";
  if (Date.parse(today) - Date.parse(date) === 86400000)
    return "Updated yesterday";
  return (
    "As of " +
    new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
      timeZone: "UTC",
    })
  );
}
