/// <reference types="bun" />
import { expect, test } from "bun:test";
import { calculate } from "../src/lib/palette/calc";
import { cityCodes } from "../src/lib/palette/city-codes";
import { colorQuery } from "../src/lib/palette/color";
import { convertCurrency, parseCurrency } from "../src/lib/palette/currency";
import {
  dateQuery,
  findZone,
  suggestTimeQueries,
  timeAliasError,
  timeZoneQuery,
} from "../src/lib/palette/time";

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

test("temperature expressions display °C and °F signs on the left side", () => {
  expect(calculate("300 c + 3f")?.parts).toEqual([
    { text: "300 °C" },
    { op: "+" },
    { text: "3 °F" },
  ]);
  expect(calculate("23C to F")?.parts).toEqual([
    { text: "23 °C" },
    { op: "to" },
    { text: "°F" },
  ]);
  expect(calculate("100 deg c + 50 degrees fahrenheit")?.parts).toEqual([
    { text: "100 °C" },
    { op: "+" },
    { text: "50 °F" },
  ]);
  expect(calculate("(100 + 20) c to f")?.parts).toEqual([
    { op: "(" },
    { text: "100" },
    { op: "+" },
    { text: "20" },
    { op: ")" },
    { text: " °C" },
    { op: "to" },
    { text: "°F" },
  ]);
  expect(calculate("0xc + 0xf")?.parts).toEqual([
    { text: "0xc" },
    { op: "+" },
    { text: "0xf" },
  ]);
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

test("elapsed time can appear before and after the destination", () => {
  const winter = Date.UTC(2026, 11, 14, 6);
  const aliases = { home: "Dhaka", office: "Lisbon" };
  for (const [query, equivalent] of [
    ["3pm to lis + 3h", "3pm + 3h to lis"],
    ["3pm bd to in + 3h", "6pm bd to India"],
    ["3pm bd to lis - 30m", "2:30pm bd to lis"],
    ["3pm + 2h to lis + 1h", "3pm + 3h to lis"],
    ["3pm to lis + 1h 30m - 15m", "3pm + 1:15 to lis"],
    ["3pm home in office+45s", "3pm home + 45s in office"],
    ["11pm bd to New York + 3h", "11pm bd + 3h to New York"],
  ] as const) {
    const result = timeZoneQuery(query, winter, "12", aliases);
    expect(result, query).not.toBeNull();
    const { parts: _expression, ...expected } = timeZoneQuery(
      equivalent,
      winter,
      "12",
      aliases,
    )!;
    expect(result).toMatchObject(expected);
  }
  expect(timeZoneQuery("3pm bd to lis + 3 hr", winter)).toMatchObject({
    parts: [{ text: "3:00 pm + 3 hr" }],
    answer: "12:00 pm",
  });
  expect(
    timeZoneQuery("3pm + 2h bd to lis + 1h - 30s", winter, "24"),
  ).toMatchObject({
    parts: [{ text: "15:00:00 + 2 hr + 1 hr - 30 s" }],
    answer: "11:59:30",
  });
  expect(suggestTimeQueries("3pm bd to londn + 3h")).toEqual([
    "3pm bd to London + 3h",
  ]);
  for (const query of [
    "3pm to + 3h",
    "3pm to lis + 1:60",
    "3pm to lis + 3h junk",
    "3 bdt to usd + 4",
  ]) {
    expect(timeZoneQuery(query, winter)).toBeNull();
  }
});

test("time conversions apply elapsed hours and minutes before converting", () => {
  const winter = Date.UTC(2026, 11, 13, 12);
  for (const [query, source, answer] of [
    ["3:24pm + 4:34 bdt to est", "3:24 pm + 4 hr 34 min", "8:58 am"],
    ["3:24pm bdt + 4h to est", "3:24 pm + 4 hr", "8:24 am"],
    ["3:24pm + 4 bdt to est", "3:24 pm + 4 hr", "8:24 am"],
    ["12:10am-0:30 bdt to est", "12:10 am - 0 hr 30 min", "12:40 pm"],
  ] as const) {
    expect(timeZoneQuery(query, winter)).toMatchObject({
      parts: [{ text: source }],
      answer,
    });
    expect(parseCurrency(query)).toBeNull();
  }
  expect(timeZoneQuery("3:24pm + 4:60 bdt to est", winter)).toBeNull();
});

test("personal time abbreviations work in lookups, arithmetic and corrections", () => {
  const aliases = { home: "Dhaka", work: "America/New_York", team: "PT" };
  const winter = Date.UTC(2026, 11, 14, 6);
  expect(timeZoneQuery("time in HOME", winter, "12", aliases)?.answer).toBe(
    "12:00 pm",
  );
  expect(
    timeZoneQuery("3pm work + 1h to home", winter, "24", aliases)?.answer,
  ).toBe("03:00");
  expect(timeZoneQuery("3pm team to home", winter, "12", aliases)?.answer).toBe(
    "5:00 am",
  );
  expect(suggestTimeQueries("3pm home to londn", [], aliases)).toEqual([
    "3pm home to London",
  ]);
  expect(
    suggestTimeQueries("3pm home to pho", ["3pm est to phoenix"], aliases),
  ).toEqual(["3pm home to Phoenix"]);
  expect(timeZoneQuery("time in home", winter)).toBeNull();
});

test("custom time abbreviations cannot replace built-ins or reference unknown places", () => {
  const aliases = { home: "London" };
  for (const key of ["home", "pt", "dhk", "us", "now", "2pm", "a b", "wk"]) {
    expect(timeAliasError(key, "Tokyo", aliases)).toBeDefined();
  }
  expect(timeAliasError("home", "Tokyo", aliases, "home")).toBeUndefined();
  expect(timeAliasError("work", "unknown", aliases)).toBeDefined();
  expect(findZone("pt", { pt: "London" })?.name).toBe("Pacific Time");
});

test("city codes resolve to known places and avoid currency codes", () => {
  for (const [code, city] of Object.entries(cityCodes)) {
    const place = findZone(city);
    expect(place, city).toBeDefined();
    expect(findZone(code), code).toEqual(place);
    expect(parseCurrency(`1 ${code}`, { crypto: true }), code).toBeNull();
  }
});

test("Dhaka shorthand works in both directions with seasonal offsets", () => {
  const winter = Date.UTC(2026, 11, 14, 6);
  const summer = Date.UTC(2026, 6, 14, 6);
  expect(timeZoneQuery("3pm us to dhk", winter)).toMatchObject({
    answer: "2:00 am",
    words: "Dhaka · Tomorrow · GMT+6",
  });
  expect(timeZoneQuery("3pm us to dhk", summer)?.answer).toBe("1:00 am");
  expect(timeZoneQuery("3pm DHK + 1h to LHR", winter)?.answer).toBe("10:00 am");
  expect(timeZoneQuery("3pm dub to dxb", winter)?.answer).toBe("7:00 pm");
});

test("city aliases retain their names and follow regional daylight saving", () => {
  const winter = Date.UTC(2026, 11, 14, 6);
  const summer = Date.UTC(2026, 6, 14, 6);
  const query = "2:30pm bd to philadelphia";
  expect(timeZoneQuery(query, winter)).toMatchObject({
    answer: "3:30 am",
    words: "Philadelphia · Today · GMT-5",
  });
  expect(timeZoneQuery(query, summer)?.answer).toBe("4:30 am");
  expect(timeZoneQuery("time in Porto", winter)?.words).toBe("Porto · GMT+0");
});

test("time corrections preserve the expression and require a valid result", () => {
  for (const [query, corrected] of [
    ["2:30pm to philadelpia", "2:30pm to Philadelphia"],
    ["3pm + 4h bd to londn", "3pm + 4h bd to London"],
    ["3pm dhka to uk", "3pm Dhaka to uk"],
    ["time in berlni", "time in Berlin"],
    ["los angelse time", "Los Angeles time"],
  ] as const) {
    expect(suggestTimeQueries(query)).toEqual([corrected]);
    expect(suggestTimeQueries(corrected)).toEqual([]);
  }
  for (const query of [
    "2pm to pt",
    "3pm to xyz",
    "philadelpia",
    "3 bdt to usd",
    "3pm dhka to londn",
    "25pm to londn",
  ]) {
    expect(suggestTimeQueries(query)).toEqual([]);
  }
});

test("Google can supply a missing city without rewriting the time query", () => {
  const suggestions = [
    "3pm uk to philadelphia",
    "3pm ist to philadelphia time",
  ];
  const query = "3pm + 4h bd to philad";
  expect(suggestTimeQueries(query)).toEqual([]);
  expect(suggestTimeQueries(query, suggestions)).toEqual([
    "3pm + 4h bd to Philadelphia",
  ]);
  expect(suggestTimeQueries("3pm philadlfia to uk", suggestions)).toEqual([
    "3pm Philadelphia to uk",
  ]);
  expect(suggestTimeQueries("3pm to londn", suggestions)).toEqual([
    "3pm to London",
  ]);
  expect(
    suggestTimeQueries("3pm to phil", [...suggestions, "time in philippines"]),
  ).toEqual(["3pm to Philadelphia", "3pm to Philippines"]);
  expect(suggestTimeQueries("3pm to unknown", suggestions)).toEqual([]);
  expect(suggestTimeQueries("3 bdt to usd", suggestions)).toEqual([]);
});

test("short prefixes use Google completions without overriding exact shortcuts", () => {
  const phoenix = ["3pm est to phoenix", "3pm pst to phoenix time"];
  expect(suggestTimeQueries("3pm to pho", phoenix)).toEqual(["3pm to Phoenix"]);
  expect(suggestTimeQueries("3pm to lo", ["3pm to london"])).toEqual([
    "3pm to London",
  ]);
  expect(
    suggestTimeQueries("3pm to lo", ["3pm to london", "3pm to los angeles"]),
  ).toEqual(["3pm to London", "3pm to Los Angeles"]);
  expect(suggestTimeQueries("3pm to p", phoenix)).toEqual([]);
  expect(suggestTimeQueries("3pm to rom")).toEqual([]);
  expect(suggestTimeQueries("3pm to pt", ["3pm to porto"])).toEqual([]);
});

test("Google corrections keep first-seen order, deduplicate and cap at four", () => {
  expect(
    suggestTimeQueries("3pm to ind", [
      "3pm to india time",
      "3pm india time",
      "3pm to indonesia time",
      "3pm to india",
    ]),
  ).toEqual(["3pm to India", "3pm to Indonesia"]);
  const cities = [
    "San Jose",
    "San Diego",
    "San Antonio",
    "San Francisco",
    "San Juan",
  ];
  expect(
    suggestTimeQueries(
      "3pm to san",
      cities.map((city) => `3pm to ${city}`),
    ),
  ).toEqual(cities.slice(0, 4).map((city) => `3pm to ${city}`));
});

test("country codes respect time shortcuts and date units", () => {
  const winter = Date.UTC(2026, 11, 14, 6);
  for (const [code, name] of [
    ["us", "New York"],
    ["in", "India"],
    ["pt", "Pacific Time"],
    ["PRT", "Lisbon"],
    ["Portugal", "Lisbon"],
    ["jp", "Tokyo"],
  ] as const) {
    expect(timeZoneQuery(`2pm bd to ${code}`, winter)?.words).toStartWith(
      `${name} ·`,
    );
  }
  expect(timeZoneQuery("2pm in to bd", winter)?.answer).toBe("2:30 pm");
  expect(timeZoneQuery("2pm in uk", winter)?.words).toStartWith("London ·");
  expect(timeZoneQuery("now + 2 mo", winter)).toBeNull();
  expect(timeZoneQuery("2pm + 4 to", winter)).toBeNull();
});

test("both conversion labels use the original source date", () => {
  const winter = Date.UTC(2026, 11, 14, 6);
  expect(timeZoneQuery("2pm + 10h 24m bd to uk", winter)).toMatchObject({
    label: "Dhaka · Tomorrow · GMT+6",
    words: "London · Today · GMT+0",
    answer: "6:24 pm",
  });
  expect(timeZoneQuery("1am - 2h uk to bd", winter)).toMatchObject({
    label: "London · Yesterday · GMT+0",
    words: "Dhaka · Today · GMT+6",
    answer: "5:00 am",
  });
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
