/// <reference types="bun" />
import { expect, test } from "bun:test";
import { calculate } from "./palette/calc";
import { convertCurrency, parseCurrency } from "./palette/currency";

const answer = (q: string) => calculate(q)?.answer ?? null;

test("plain-language math and percentages", () => {
  for (const [q, a] of [
    ["4 power 6", "4096"],
    ["square root of 625", "25"],
    ["32% of 5", "1.6"],
    ["50 + 10%", "55"],
    ["20% off 50", "40"],
    ["5!", "120"],
    ["3 x 4", "12"],
    ["sin(30°)", "0.5"],
    ["255 to hex", "0xff"],
  ] as const) {
    expect(answer(q)).toBe(a);
  }
});

test("unit conversions and unit arithmetic", () => {
  for (const [q, a] of [
    ["23C to F", "73.4 °F"],
    ["29 inches to cm", "73.66 cm"],
    ["3 teaspoon in ml", "14.78676 ml"],
    ["19m + 47%", "27.93 m"],
    ["45 + 34c", "79 °C"],
    ["5 ft + 3 in", "5.25 ft"],
    ["1 in in cm", "2.54 cm"],
    ["5 pounds to kg", "2.267962 kg"],
    ["145 mins to hours", "2.416667 hours"],
    ["100 km/h to mph", "62.13712 mph"],
    ["25 mbps to MB/s", "3.125 MB/s"],
  ] as const) {
    expect(answer(q)).toBe(a);
  }
  expect(calculate("2rem to px", { units: true, remBase: 10 })?.answer).toBe(
    "20 px",
  );
});

test("plain searches and lone values are not calculations", () => {
  for (const q of [
    "e",
    "5 days",
    "best 2 in 1",
    "log in",
    "10 ft",
    "5 cm to kg",
  ])
    expect(answer(q)).toBeNull();
  expect(calculate("23C to F", { units: false })).toBeNull();
});

test("money per unit converts only the money", async () => {
  const query = parseCurrency("8 dollars/hour in gbp")!;
  const result = await convertCurrency(query, async (from, to) => ({
    to: to!,
    rate: 0.75,
    date: "2026-12-13",
  }));
  expect(result?.answer).toBe("£6.00/hour");
});
