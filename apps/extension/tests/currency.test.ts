/// <reference types="bun" />
import { expect, test } from "bun:test";
import { defaultTarget } from "../src/lib/background/currency";
import { calculate } from "../src/lib/palette/calc";
import {
  currencyName,
  convertCurrency,
  formatCurrency,
  parseCurrency,
} from "../src/lib/palette/currency";

test("currency queries are complete amounts with an optional explicit target", () => {
  expect(parseCurrency("45 bdt")).toMatchObject({
    amount: 45,
    from: "BDT",
    to: undefined,
  });
  expect(parseCurrency("60 bdt to usd")).toMatchObject({
    amount: 60,
    from: "BDT",
    to: "USD",
  });
  expect(parseCurrency("$1,200.50 in GBP")).toMatchObject({
    amount: 1200.5,
    from: "USD",
    to: "GBP",
  });
  for (const q of [
    "45",
    "5 + 6",
    "45 bdt to",
    "1,2 USD",
    "20 xyz",
    "60 bdt to usd today",
  ]) {
    expect(parseCurrency(q)).toBeNull();
  }
});

test("English names and plurals work alongside symbols and codes", () => {
  for (const [query, from, to] of [
    ["4000 bdt to euro", "BDT", "EUR"],
    ["45 taka", "BDT", undefined],
    ["2 EUROS in Bangladeshi takas", "EUR", "BDT"],
    ["10 dollars to pounds", "USD", "GBP"],
    ["10 Canadian dollars to Egyptian pounds", "CAD", "EGP"],
    ["50 Indian rupees to Pakistani rupees", "INR", "PKR"],
    ["$25 to Danish kroner", "USD", "DKK"],
    ["100 Japanese yen in €", "JPY", "EUR"],
    ["10 Brazilian reais to Swiss francs", "BRL", "CHF"],
    ["5 Moroccan dirhams to UAE dirhams", "MAD", "AED"],
  ] as const) {
    expect(parseCurrency(query)).toMatchObject({ from, to });
  }
  for (const text of [
    "4 euro tickets",
    "5 dollars to",
    "2 euros in pounds to usd",
    "3 euros to dollars today",
  ]) {
    expect(parseCurrency(text)).toBeNull();
  }
});

test("every supported currency's display name resolves to its own code", () => {
  for (const code of Intl.supportedValuesOf("currency")) {
    const name = currencyName(code);
    expect(parseCurrency(`1 ${name}`)?.from).toBe(code);
    expect(parseCurrency(`1 bdt to ${name}`)?.to).toBe(code);
  }
});

test("money arithmetic stays in the input currency without a rate lookup", async () => {
  for (const [text, answer] of [
    ["49,880.00 BDT + 355 BDT", "50,235.00 BDT"],
    ["2 × (500 taka - 25 BDT) ÷ 4", "237.50 BDT"],
    ["$10 + $2 * 3", "$16.00"],
    ["$0.10 + $0.20 - $0.30", "$0.00"],
  ] as const) {
    const result = await convertCurrency(parseCurrency(text)!, async () => {
      throw new Error("Unexpected rate request");
    });
    expect(result?.answer).toBe(answer);
    expect(result?.date).toBeUndefined();
  }
});

test("mixed currencies and explicit targets use full precision until the final answer", async () => {
  const rates: Record<string, number> = { USD: 1, BDT: 125, EUR: 0.9 };
  for (const [text, answer] of [
    ["(100 + 25) bdt to dollars", "$1.00"],
    ["100 / 2 USD in taka", "6,250.00 BDT"],
    ["10 BDT + $1", "135.00 BDT"],
    ["2 * (10 dollars + 125 taka) to euro", "€19.80"],
    ["$1 + 1 bdt + 1 bdt + 1 bdt", "$1.02"],
  ] as const) {
    const result = await convertCurrency(
      parseCurrency(text)!,
      async (from, to) => {
        if (!to) throw new Error("Unexpected default target");
        return { to, rate: rates[to]! / rates[from]!, date: "2026-01-02" };
      },
    );
    expect(result?.answer).toBe(answer);
    expect(result?.date).toBe("2026-01-02");
  }
  expect(
    await convertCurrency(parseCurrency("$1 + €2")!, async () => null),
  ).toBeNull();
});

test("incomplete and invalid money math gives no answer", () => {
  for (const q of [
    "5 usd +",
    "1,2 bdt + 5 bdt",
    "($5 - $2",
    "10 eur / 0",
    "$1 / 0 + $2",
    "$5 * €2",
    "$5 + lunch",
  ]) {
    expect(parseCurrency(q)).toBeNull();
  }
  expect(calculate("2 * (3 + 4)^2")?.answer).toBe("98");
});

test("the latest eligible target wins for two minutes, then frequency wins", () => {
  const now = 500_000;
  const targets = {
    BDT: { count: 100, last: now },
    BTC: { count: 200, last: now },
    GBP: { count: 1, last: now - 1000 },
    USD: { count: 10, last: now - 2000 },
  };
  const base = 1;
  const rates = { BDT: base, GBP: base, USD: base, BTC: 0.00001 };
  expect(defaultTarget("BDT", targets, rates, now + 118_999)).toBe("GBP");
  expect(defaultTarget("BDT", targets, rates, now + 119_000)).toBe("USD");
  expect(defaultTarget("BDT", targets, { USD: base }, now)).toBe("USD");
  expect(defaultTarget("BDT", {}, rates, now)).toBe("USD");
  expect(defaultTarget("USD", {}, rates, now)).toBe("BDT");
});

test("answers use symbols or trailing codes and retain tiny amounts", () => {
  expect(formatCurrency(6245.65, "BDT")).toBe("6,245.65 BDT");
  expect(formatCurrency(60 / 124.913, "USD")).toBe("$0.48");
  expect(formatCurrency(0.01 / 124.913, "USD")).toBe("$0.0000801");
});
