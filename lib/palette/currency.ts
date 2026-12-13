import type { CurrencyRate } from "../types";
import { evaluate, OPS, type Token } from "./calc";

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

export function currencyName(code: string) {
  names ??= new Intl.DisplayNames("en", { type: "currency" });
  return names.of(code) ?? code;
}

// ISO currency codes start with the region (including EU for EUR).
// X codes and the former Netherlands Antilles have no single flag here.
export function currencyFlag(code: string) {
  if (code.startsWith("X") || code === "ANG") return;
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
  codes ??= new Set(Intl.supportedValuesOf("currency"));
  const code = input.toUpperCase();
  if (codes.has(code)) return code;
  if (!/^\p{L}/u.test(input) || input.length < 3) return;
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

function moneyTokens(text: string) {
  const tokens: Token[] = [];
  const currencies = new Set<string>();
  // Keep hyphens inside currency names, e.g. Bosnia-Herzegovina.
  for (const part of text.split(/([+−*/×÷^()]|-(?!\p{L})|(?<!\p{L})-)/u)) {
    const value = part.trim();
    if (!value) continue;
    if (Object.hasOwn(OPS, value)) {
      tokens.push({ op: OPS[value]! });
      continue;
    }
    // "(10 + 5) USD" supplies a currency for the parenthesized subtotal.
    const last = tokens.at(-1);
    if (last && "op" in last && last.op === ")") {
      const currency = currencyCode(value);
      if (!currency) return null;
      currencies.add(currency);
      last.currency = currency;
      continue;
    }
    const amount = parseAmount(value);
    if (!amount) return null;
    if (amount.currency) currencies.add(amount.currency);
    tokens.push(amount);
  }
  const [from] = currencies;
  if (!from) return null;
  const amount = evaluate(tokens);
  if (amount === null) return null;
  return { from, amount, math: { tokens, currencies } };
}

/** A single amount or arithmetic expression with an optional target. */
export function parseCurrency(q: string) {
  const [text, join, target, extra] = q.trim().split(/\s+(to|in)\s+/i, 4);
  if (
    !text ||
    extra ||
    !/^[+−($£€৳₹¥.\d-]/.test(text) ||
    !/[\p{L}$£€৳₹¥]/u.test(text)
  )
    return null;
  const to = target && currencyCode(target);
  if (target && !to) return null;
  const single = parseAmount(text);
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
  const math = moneyTokens(text);
  if (!math) return null;
  return { text, join, target, to, ...math };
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

  // Normalize all operands to the first currency. Bare addends use that
  // currency too. Only the final answer is rounded.
  const dest = to ?? from;
  const codes = new Set(math.currencies);
  codes.add(dest);
  codes.delete(from);
  const quotes = await Promise.all(
    [...codes].map((code) => lookup(from, code)),
  );
  const rates = new Map([[from, 1]]);
  let date: string | undefined;
  for (const quote of quotes) {
    if (!quote) return null;
    rates.set(quote.to, quote.rate);
    if (!date || quote.date < date) date = quote.date;
  }
  const result =
    math.currencies.size > 1 ? evaluate(math.tokens, rates) : amount;
  const rate = rates.get(dest);
  if (result === null || !rate) return null;
  return { to: dest, date, answer: formatCurrency(result * rate, dest) };
}

export function formatCurrency(value: number, to: string) {
  if (!Number.isFinite(value)) return "";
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
