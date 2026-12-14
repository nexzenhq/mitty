/// <reference types="bun" />
import { expect, test } from "bun:test";
import { calculate } from "./palette/calc";
import { colorQuery } from "./palette/color";
import { convertCurrency, parseCurrency } from "./palette/currency";
import { dateQuery, timeZoneQuery } from "./palette/time";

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

test("time zones convert a clock time between places", () => {
  // 17:00 in London on a winter day is 09:00 in San Francisco.
  const winter = Date.UTC(2026, 11, 13, 12);
  const sf = timeZoneQuery("5pm ldn in sf", winter);
  expect(sf?.words).toStartWith("San Francisco · Today · GMT-8");
  expect(sf?.answer).toBe("9:00 am");
  expect(timeZoneQuery("lisbon time", winter)?.answer).toBe("12:00 pm");
  expect(timeZoneQuery("lisbon time", Date.UTC(2026, 11, 13))?.answer).toBe(
    "12:00 am",
  );
  expect(timeZoneQuery("time in tokyo", winter)?.words).toBe("Tokyo · GMT+9");
  expect(timeZoneQuery("screen time", winter)).toBeNull();
});

test("clock expressions label durations and show seconds only when used", () => {
  for (const [duration, expression, answer] of [
    ["1", "3:49 pm + 1 hr", "4:49 pm"],
    ["1:05", "3:49 pm + 1 hr 5 min", "4:54 pm"],
    ["30m", "3:49 pm + 30 min", "4:19 pm"],
    ["1h 2m 3s", "3:49:00 pm + 1 hr 2 min 3 s", "4:51:03 pm"],
    ["45s", "3:49:00 pm + 45 s", "3:49:45 pm"],
  ] as const) {
    expect(timeZoneQuery(`3:49pm + ${duration}`)).toMatchObject({
      parts: [{ text: expression }],
      answer,
    });
  }
});

test("standalone clock math supports optional zones and day rollover", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  for (const [query, answer, words] of [
    ["3:24pm + 4", "7:24 pm", "Today"],
    ["3:24pm + 4:34", "7:58 pm", "Today"],
    ["3:24pm + 4h bdt", "7:24 pm", "Today"],
    ["3:24pm in bdt + 4", "7:24 pm", "Today"],
    ["15:24-30m", "2:54 pm", "Today"],
    ["11pm + 3", "2:00 am", "Tomorrow"],
    ["midnight - 30m bdt", "11:30 pm", "Yesterday"],
    ["now + 45m bdt", "6:45 pm", "Today"],
    ["noon + 4h30m - 15m", "4:15 pm", "Today"],
  ] as const) {
    expect(timeZoneQuery(query, winter)).toMatchObject({ answer, words });
    expect(parseCurrency(query)).toBeNull();
  }
  expect(timeZoneQuery("15:24 + 4h", winter, "24")?.answer).toBe("19:24");
  for (const query of [
    "3pm",
    "3pm +",
    "3pm + 4:60",
    "3pm + 4 usd",
    "3pm + 4h -",
  ]) {
    expect(timeZoneQuery(query, winter)).toBeNull();
  }
});

test("time conversions apply elapsed hours and minutes before converting", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  for (const [query, source, answer] of [
    ["3:24pm + 4:34 bdt to est", "7:58 pm", "8:58 am"],
    ["3:24pm bdt + 4h to est", "7:24 pm", "8:24 am"],
    ["3:24pm + 4 bdt to est", "7:24 pm", "8:24 am"],
    ["12:10am-0:30 bdt to est", "11:40 pm", "12:40 pm"],
  ] as const) {
    expect(timeZoneQuery(query, winter)).toMatchObject({
      parts: [{ text: source }],
      answer,
    });
    expect(parseCurrency(query)).toBeNull();
  }
  expect(timeZoneQuery("3:24pm + 4:60 bdt to est", winter)).toBeNull();
});

test("BDT distinguishes Bangladesh time from taka amounts", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  const query = "3:30 bdt to est";
  expect(timeZoneQuery(query, winter)).toMatchObject({
    label: "Dhaka · GMT+6",
    answer: "4:30 pm",
    words: "Eastern Time · Yesterday · GMT-5",
  });
  expect(parseCurrency(query)).toBeNull();
  for (const amount of ["3 bdt", "3.30 bdt to usd", "3 bdt + 2 bdt"]) {
    expect(timeZoneQuery(amount, winter)).toBeNull();
    expect(parseCurrency(amount)).not.toBeNull();
  }
});

test("time zone conversions accept time after place names", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  for (const query of [
    "3 pm bangladesh time to est",
    "3 pm bangladesh time to est time",
    "3pm in Bangladesh time to EST",
  ]) {
    const result = timeZoneQuery(query, winter);
    expect(result?.answer).toBe("4:00 am");
    expect(result?.parts).toEqual([{ text: "3:00 pm" }]);
    expect(result?.words).toBe("Eastern Time · Today · GMT-5");
  }
  expect(timeZoneQuery("3 pm unknown time to est", winter)).toBeNull();
});

test("24-hour time format applies to city times and conversions", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  expect(timeZoneQuery("lisbon time", winter, "24")?.answer).toBe("12:00");
  expect(
    timeZoneQuery("lisbon time", Date.UTC(2026, 11, 13), "24")?.answer,
  ).toBe("00:00");
  const sf = timeZoneQuery("5pm ldn in sf", winter, "24");
  expect(sf?.answer).toBe("09:00");
  expect(sf?.parts[0]).toEqual({ text: "17:00" });
});

test("time zone differences use the offsets at the converted instant", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  const summer = Date.UTC(2026, 6, 13, 12);
  for (const [query, at, expected] of [
    ["3pm ldn to est", winter, "5h behind"],
    ["3pm dhaka to india", winter, "30m behind"],
    ["3pm ldn to india", winter, "5h 30m ahead"],
    ["3pm ldn to india", summer, "4h 30m ahead"],
    ["3pm ldn to uk", winter, "Same time"],
    ["11pm ldn to tokyo", winter, "9h ahead"],
  ] as const) {
    expect(timeZoneQuery(query, at)?.timeDifference).toBe(expected);
  }
});

test("dates count from the start of today", () => {
  const sunday = new Date(2026, 11, 13, 10);
  expect(dateQuery("days until 25 dec", sunday)?.answer).toBe("12 days");
  expect(dateQuery("monday in 3 weeks", sunday)?.words).toBe("in 22 days");
  expect(dateQuery("35 days ago", sunday)?.words).toBe("35 days ago");
  expect(dateQuery("5 days", sunday)).toBeNull();
  expect(calculate("145 mins to timespan")?.answer).toBe("2 hours 25 minutes");
});

test("colors convert between hex, rgb and hsl", () => {
  expect(colorQuery("#ff8800")?.answer).toBe("rgb(255, 136, 0)");
  expect(colorQuery("#f80 to hsl")?.answer).toBe("hsl(32, 100%, 50%)");
  expect(colorQuery("hsl(32 100% 50%) to hex")?.answer).toBe("#ff8800");
  expect(colorQuery("#12")).toBeNull();
});

test("crypto works only when turned on", () => {
  expect(parseCurrency("5 btc in gbp")).toBeNull();
  expect(parseCurrency("5 btc in gbp", { crypto: true })).toMatchObject({
    from: "BTC",
    to: "GBP",
  });
});
