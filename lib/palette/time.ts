// Time zones and dates for the calculator: "time in tokyo", "5pm ldn in sf",
// "days until 25 dec", "35 days ago", "monday in 3 weeks". Everything comes
// from Intl; nothing leaves the browser.

import { cityCodes } from "./city-codes";
import type { Calc } from "./calc";
import type { Settings } from "../settings";

const DAY = 86_400_000;

// Cities, countries and abbreviations Intl's zone list doesn't spell out.
// Zone ids cover the rest: "Asia/Dhaka" answers to "dhaka".
const PLACES: Record<string, [zone: string, name: string]> = {
  ldn: ["Europe/London", "London"],
  uk: ["Europe/London", "London"],
  england: ["Europe/London", "London"],
  bst: ["Europe/London", "London"],
  sf: ["America/Los_Angeles", "San Francisco"],
  "san francisco": ["America/Los_Angeles", "San Francisco"],
  la: ["America/Los_Angeles", "Los Angeles"],
  seattle: ["America/Los_Angeles", "Seattle"],
  pacific: ["America/Los_Angeles", "Pacific Time"],
  pst: ["America/Los_Angeles", "Pacific Time"],
  pdt: ["America/Los_Angeles", "Pacific Time"],
  pt: ["America/Los_Angeles", "Pacific Time"],
  us: ["America/New_York", "New York"],
  usa: ["America/New_York", "New York"],
  "united states": ["America/New_York", "New York"],
  nyc: ["America/New_York", "New York"],
  ny: ["America/New_York", "New York"],
  dc: ["America/New_York", "Washington, D.C."],
  washington: ["America/New_York", "Washington, D.C."],
  boston: ["America/New_York", "Boston"],
  eastern: ["America/New_York", "Eastern Time"],
  est: ["America/New_York", "Eastern Time"],
  edt: ["America/New_York", "Eastern Time"],
  et: ["America/New_York", "Eastern Time"],
  central: ["America/Chicago", "Central Time"],
  cst: ["America/Chicago", "Central Time"],
  cdt: ["America/Chicago", "Central Time"],
  ct: ["America/Chicago", "Central Time"],
  austin: ["America/Chicago", "Austin"],
  dallas: ["America/Chicago", "Dallas"],
  mountain: ["America/Denver", "Mountain Time"],
  mst: ["America/Denver", "Mountain Time"],
  mdt: ["America/Denver", "Mountain Time"],
  mt: ["America/Denver", "Mountain Time"],
  utc: ["UTC", "UTC"],
  gmt: ["UTC", "GMT"],
  cet: ["Europe/Paris", "Central European Time"],
  cest: ["Europe/Paris", "Central European Time"],
  portugal: ["Europe/Lisbon", "Lisbon"],
  prt: ["Europe/Lisbon", "Lisbon"],
  france: ["Europe/Paris", "Paris"],
  germany: ["Europe/Berlin", "Berlin"],
  spain: ["Europe/Madrid", "Madrid"],
  italy: ["Europe/Rome", "Rome"],
  netherlands: ["Europe/Amsterdam", "Amsterdam"],
  switzerland: ["Europe/Zurich", "Zurich"],
  sweden: ["Europe/Stockholm", "Stockholm"],
  russia: ["Europe/Moscow", "Moscow"],
  turkey: ["Europe/Istanbul", "Istanbul"],
  uae: ["Asia/Dubai", "Dubai"],
  "abu dhabi": ["Asia/Dubai", "Abu Dhabi"],
  saudi: ["Asia/Riyadh", "Riyadh"],
  "saudi arabia": ["Asia/Riyadh", "Riyadh"],
  egypt: ["Africa/Cairo", "Cairo"],
  nigeria: ["Africa/Lagos", "Lagos"],
  kenya: ["Africa/Nairobi", "Nairobi"],
  "south africa": ["Africa/Johannesburg", "Johannesburg"],
  in: ["Asia/Kolkata", "India"],
  india: ["Asia/Kolkata", "India"],
  ist: ["Asia/Kolkata", "India"],
  delhi: ["Asia/Kolkata", "Delhi"],
  "new delhi": ["Asia/Kolkata", "New Delhi"],
  mumbai: ["Asia/Kolkata", "Mumbai"],
  bangalore: ["Asia/Kolkata", "Bangalore"],
  bangladesh: ["Asia/Dhaka", "Dhaka"],
  bd: ["Asia/Dhaka", "Dhaka"],
  bdt: ["Asia/Dhaka", "Dhaka"],
  pakistan: ["Asia/Karachi", "Karachi"],
  lahore: ["Asia/Karachi", "Lahore"],
  islamabad: ["Asia/Karachi", "Islamabad"],
  kathmandu: ["Asia/Kathmandu", "Kathmandu"],
  male: ["Indian/Maldives", "Malé"],
  doha: ["Asia/Qatar", "Doha"],
  "ho chi minh city": ["Asia/Ho_Chi_Minh", "Ho Chi Minh City"],
  nepal: ["Asia/Kathmandu", "Kathmandu"],
  "sri lanka": ["Asia/Colombo", "Colombo"],
  thailand: ["Asia/Bangkok", "Bangkok"],
  vietnam: ["Asia/Ho_Chi_Minh", "Ho Chi Minh City"],
  hanoi: ["Asia/Bangkok", "Hanoi"],
  indonesia: ["Asia/Jakarta", "Jakarta"],
  philippines: ["Asia/Manila", "Manila"],
  malaysia: ["Asia/Kuala_Lumpur", "Kuala Lumpur"],
  sg: ["Asia/Singapore", "Singapore"],
  sgt: ["Asia/Singapore", "Singapore"],
  hk: ["Asia/Hong_Kong", "Hong Kong"],
  hkt: ["Asia/Hong_Kong", "Hong Kong"],
  china: ["Asia/Shanghai", "China"],
  beijing: ["Asia/Shanghai", "Beijing"],
  shenzhen: ["Asia/Shanghai", "Shenzhen"],
  japan: ["Asia/Tokyo", "Tokyo"],
  jst: ["Asia/Tokyo", "Tokyo"],
  korea: ["Asia/Seoul", "Seoul"],
  "south korea": ["Asia/Seoul", "Seoul"],
  kst: ["Asia/Seoul", "Seoul"],
  australia: ["Australia/Sydney", "Sydney"],
  aest: ["Australia/Sydney", "Sydney"],
  aedt: ["Australia/Sydney", "Sydney"],
  "new zealand": ["Pacific/Auckland", "Auckland"],
  nz: ["Pacific/Auckland", "Auckland"],
  canada: ["America/Toronto", "Toronto"],
  brazil: ["America/Sao_Paulo", "São Paulo"],
  "sao paulo": ["America/Sao_Paulo", "São Paulo"],
  "rio de janeiro": ["America/Sao_Paulo", "Rio de Janeiro"],
  mexico: ["America/Mexico_City", "Mexico City"],
  argentina: ["America/Argentina/Buenos_Aires", "Buenos Aires"],
  "buenos aires": ["America/Argentina/Buenos_Aires", "Buenos Aires"],
};

// Existing shortcuts win (e.g. PT is Pacific). For countries with multiple
// zones, pick the capital's zone instead of relying on alphabetical order.
const countryZones: Record<string, string> = {
  ar: "America/Argentina/Buenos_Aires",
  au: "Australia/Sydney",
  br: "America/Sao_Paulo",
  ca: "America/Toronto",
  cd: "Africa/Kinshasa",
  cl: "America/Santiago",
  cn: "Asia/Shanghai",
  cy: "Asia/Nicosia",
  de: "Europe/Berlin",
  ec: "America/Guayaquil",
  es: "Europe/Madrid",
  fm: "Pacific/Pohnpei",
  gl: "America/Nuuk",
  id: "Asia/Jakarta",
  ki: "Pacific/Tarawa",
  kz: "Asia/Almaty",
  mh: "Pacific/Majuro",
  mn: "Asia/Ulaanbaatar",
  mx: "America/Mexico_City",
  my: "Asia/Kuala_Lumpur",
  pf: "Pacific/Tahiti",
  pg: "Pacific/Port_Moresby",
  ps: "Asia/Hebron",
  ru: "Europe/Moscow",
  ua: "Europe/Kyiv",
  uz: "Asia/Tashkent",
};

function countryZone(code: string) {
  if (!/^[a-z]{2}$/.test(code)) return undefined;
  if (countryZones[code]) return countryZones[code];
  const zones = new Intl.Locale(`en-${code}`).getTimeZones?.();
  return zones?.length === 1 ? zones[0] : undefined;
}

// Major cities without a dedicated IANA zone.
const cities: Record<string, string[]> = {
  "America/New_York": [
    "Philadelphia",
    "Pittsburgh",
    "Atlanta",
    "Miami",
    "Orlando",
    "Tampa",
    "Charlotte",
    "Raleigh",
    "Baltimore",
    "Cleveland",
    "Columbus",
    "Cincinnati",
    "Buffalo",
    "Brooklyn",
    "Manhattan",
    "Newark",
    "Jacksonville",
  ],
  "America/Chicago": [
    "Houston",
    "San Antonio",
    "Minneapolis",
    "Kansas City",
    "Nashville",
    "Memphis",
    "New Orleans",
    "St Louis",
    "Milwaukee",
    "Oklahoma City",
  ],
  "America/Denver": ["Salt Lake City", "Albuquerque", "Boulder"],
  "America/Los_Angeles": [
    "San Diego",
    "San Jose",
    "Portland",
    "Las Vegas",
    "Sacramento",
    "Oakland",
    "Palo Alto",
    "Mountain View",
  ],
  "America/Toronto": ["Montreal", "Ottawa", "Quebec City"],
  "America/Edmonton": ["Calgary"],
  "America/Sao_Paulo": ["Brasilia"],
  "Europe/London": [
    "Manchester",
    "Birmingham",
    "Liverpool",
    "Leeds",
    "Bristol",
    "Glasgow",
    "Edinburgh",
    "Cardiff",
    "Cambridge",
    "Oxford",
    "Belfast",
  ],
  "Europe/Lisbon": ["Porto", "Faro", "Coimbra"],
  "Europe/Madrid": ["Barcelona", "Valencia", "Seville"],
  "Europe/Paris": ["Lyon", "Nice", "Marseille"],
  "Europe/Berlin": ["Munich", "Hamburg", "Frankfurt", "Cologne", "Dusseldorf"],
  "Europe/Rome": ["Milan", "Venice", "Florence", "Naples"],
  "Europe/Zurich": ["Geneva", "Bern"],
  "Europe/Amsterdam": ["Rotterdam", "The Hague"],
  "Asia/Dhaka": [
    "Chittagong",
    "Chattogram",
    "Sylhet",
    "Khulna",
    "Rajshahi",
    "Rangpur",
    "Barisal",
    "Cox's Bazar",
  ],
  "Asia/Kolkata": [
    "Kolkata",
    "Bengaluru",
    "Chennai",
    "Hyderabad",
    "Ahmedabad",
    "Pune",
    "Jaipur",
    "Kochi",
    "Goa",
  ],
  "Asia/Shanghai": ["Guangzhou", "Chengdu", "Wuhan", "Hangzhou"],
  "Asia/Tokyo": ["Osaka", "Kyoto", "Yokohama"],
  "Asia/Dubai": ["Sharjah"],
  "Asia/Riyadh": ["Jeddah", "Mecca"],
  "Africa/Johannesburg": ["Cape Town", "Pretoria"],
  "Africa/Lagos": ["Abuja"],
  "Australia/Sydney": ["Canberra"],
  "Pacific/Auckland": ["Wellington", "Christchurch"],
};

function placeKey(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[.,]/g, "")
    .trim()
    .replace(/\s+time$/, "");
}

for (const [zone, names] of Object.entries(cities)) {
  for (const name of names) PLACES[placeKey(name)] ??= [zone, name];
}

let zoneNames: Map<string, string> | undefined;

/** A zone for a place name, or "here" for the local zone. */
export function findZone(text: string, aliases?: Settings["timeAliases"]) {
  const input = placeKey(text);
  const builtin = builtinZone(input);
  if (builtin || !aliases || !Object.hasOwn(aliases, input)) return builtin;
  return builtinZone(placeKey(aliases[input]!));
}

function builtinZone(input: string) {
  const alias = Object.hasOwn(cityCodes, input) && cityCodes[input];
  const key = alias ? placeKey(alias) : input;
  if (!key) return undefined;
  if (key === "here" || key === "local") {
    const zone = localZone();
    return { zone, name: cityOf(zone) };
  }
  const place = Object.hasOwn(PLACES, key) && PLACES[key];
  if (place) return { zone: place[0], name: place[1] };
  if (!zoneNames) {
    zoneNames = new Map();
    for (const zone of Intl.supportedValuesOf("timeZone")) {
      zoneNames.set(placeKey(cityOf(zone)), zone);
    }
  }
  const zone = key.includes("/")
    ? Intl.supportedValuesOf("timeZone").find((id) => id.toLowerCase() === key)
    : (zoneNames.get(key) ?? countryZone(key));
  return zone ? { zone, name: cityOf(zone) } : undefined;
}

const cityOf = (zone: string) =>
  zone.slice(zone.lastIndexOf("/") + 1).replaceAll("_", " ");

export function timeAliasError(
  code: string,
  target: string,
  aliases: Settings["timeAliases"],
  editing?: string,
) {
  if (!/^[a-z][a-z0-9]*$/.test(code))
    return "Start with a letter and use only letters and numbers.";
  if (code !== editing && Object.hasOwn(aliases, code))
    return "You already use this abbreviation.";
  const existing = findZone(code);
  if (existing) return `Already used for ${existing.name}.`;
  if (
    Object.hasOwn(UNITS, code) ||
    /^(time|now|noon|midnight|am|pm|to|at|h|hr|m|min|s)$/.test(code)
  )
    return "This word is part of a time expression.";
  if (!findZone(target))
    return "Try a known city or time zone, like Dhaka or EST.";
}

export function timePlaces() {
  return [
    ...new Set([
      ...Object.values(PLACES).map(([, name]) => name),
      ...Intl.supportedValuesOf("timeZone").map(cityOf),
    ]),
  ]
    .filter((name) => findZone(name))
    .sort();
}

let cachedLocalZone: string | undefined;
const localZone = () =>
  (cachedLocalZone ??= Intl.DateTimeFormat().resolvedOptions().timeZone);

const wallFmt = new Map<string, Intl.DateTimeFormat>();
const clockFmt = new Map<string, Intl.DateTimeFormat>();
const weekdayFmt = new Map<string, Intl.DateTimeFormat>();

/** Wall-clock fields of `at` in `zone`. */
function wall(at: number, zone: string) {
  let fmt = wallFmt.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    wallFmt.set(zone, fmt);
  }
  let y = 0;
  let m = 0;
  let d = 0;
  let h = 0;
  let min = 0;
  for (const p of fmt.formatToParts(at)) {
    if (p.type === "year") y = Number(p.value);
    else if (p.type === "month") m = Number(p.value) - 1;
    else if (p.type === "day") d = Number(p.value);
    else if (p.type === "hour") h = Number(p.value);
    else if (p.type === "minute") min = Number(p.value);
  }
  return { y, m, d, h, min };
}

/** Minutes `zone` is ahead of UTC at `at`. */
function offset(at: number, zone: string) {
  const w = wall(at, zone);
  return Math.round(
    (Date.UTC(w.y, w.m, w.d, w.h, w.min) - Math.floor(at / 60000) * 60000) /
      60000,
  );
}

/** The instant a wall-clock time today in `zone` happens. */
function instant(h: number, min: number, zone: string, now: number) {
  const today = wall(now, zone);
  const guess = Date.UTC(today.y, today.m, today.d, h, min);
  // Twice, in case the offset differs across a DST change that day.
  const first = guess - offset(guess, zone) * 60000;
  return guess - offset(first, zone) * 60000;
}

const gmt = (minutes: number) => {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  const m = abs % 60;
  return `GMT${sign}${Math.floor(abs / 60)}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
};

const clock = (
  at: number,
  zone: string,
  format: Settings["timeFormat"],
  showSeconds = false,
) => {
  const key = `${zone}|${format}|${showSeconds ? 1 : 0}`;
  let fmt = clockFmt.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: format === "12" ? "numeric" : "2-digit",
      minute: "2-digit",
      second: showSeconds ? "2-digit" : undefined,
      hourCycle: format === "12" ? "h12" : "h23",
    });
    clockFmt.set(key, fmt);
  }
  return fmt.format(at).toLowerCase();
};

/** "Today", "Tomorrow", "Yesterday", or a weekday: `at` in `zone` versus
 * `ref` in `refZone`. */
function dayWord(at: number, zone: string, ref: number, refZone: string) {
  const a = wall(at, zone);
  const b = wall(ref, refZone);
  const diff = Math.round(
    (Date.UTC(a.y, a.m, a.d) - Date.UTC(b.y, b.m, b.d)) / DAY,
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  let fmt = weekdayFmt.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "long",
    });
    weekdayFmt.set(zone, fmt);
  }
  return fmt.format(at);
}

const TIME =
  /^(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm)|(\d{1,2}):(\d{2})|(noon|midnight|now))(?=$|[ +-])/i;

function parseClock(m: RegExpExecArray): [number, number] | "now" | null {
  if (m[6]) {
    const word = m[6].toLowerCase();
    return word === "now" ? "now" : word === "noon" ? [12, 0] : [0, 0];
  }
  const h = Number(m[1] ?? m[4]);
  const min = Number(m[2] ?? m[5] ?? 0);
  const ampm = m[3]?.toLowerCase();
  if (min > 59 || (ampm ? h < 1 || h > 12 : h > 23)) return null;
  return [ampm ? (h % 12) + (ampm === "pm" ? 12 : 0) : h, min];
}

// Bare numbers are hours. Consume each signed duration before reading a trailing zone.
function parseTimeMath(text: string) {
  const first = text.search(/[+-] *\d/);
  let seconds = 0;
  let showSeconds = false;
  const terms: string[] = [];
  const before = first < 0 ? text : text.slice(0, first).trim();
  let rest = first < 0 ? "" : text.slice(first);
  while (rest.startsWith("+") || rest.startsWith("-")) {
    const sign = rest[0];
    rest = rest.slice(1).trimStart();
    const term =
      /^(?:(\d{1,6}) *hr? *)?(?:(\d{1,6}) *m(?:in)? *)?(?:(\d{1,6}) *s)?(?=$|[ +-])/i.exec(
        rest,
      ) ?? /^(\d{1,6})(?::([0-5]\d)(?::([0-5]\d))?)?(?=$|[ +-])/.exec(rest);
    if (!term?.[0]) return null;
    const hr = Number(term[1] ?? 0);
    const min = Number(term[2] ?? 0);
    const sec = Number(term[3] ?? 0);
    showSeconds ||= term[3] !== undefined;
    seconds += (sign === "-" ? -1 : 1) * (hr * 3600 + min * 60 + sec);
    const units = [
      term[1] && `${hr} hr`,
      term[2] && `${min} min`,
      term[3] && `${sec} s`,
    ].filter(Boolean);
    terms.push(`${sign} ${units.join(" ")}`);
    rest = rest.slice(term[0].length).trimStart();
  }
  if (before && rest) return null;
  return {
    place: before || rest,
    seconds,
    showSeconds,
    math: terms.join(" "),
  };
}

/** "time in dubai", "5pm ldn in sf", "17:30 in tokyo", "9am est to ist". */
export function timeZoneQuery(
  q: string,
  now = Date.now(),
  format: Settings["timeFormat"] = "12",
  aliases?: Settings["timeAliases"],
  onMissing?: (name: string) => void,
): Calc | null {
  function resolve(name: string) {
    const place = findZone(name, aliases);
    if (!place) onMissing?.(name);
    return place;
  }
  const text = q.trim().replace(/\s+/g, " ");
  const current =
    /^(?:what(?:'s| is) the )?(?:current )?time (?:in|at) (.+)$/i.exec(text) ??
    /^(.+) time$/i.exec(text) ??
    /^now (?:in|at) (.+)$/i.exec(text);
  if (current) {
    const place = resolve(current[1]!);
    if (place)
      return {
        parts: [{ text: `Time in ${place.name}` }],
        answer: clock(now, place.zone, format),
        label: dayWord(now, place.zone, now, localZone()),
        words: `${place.name} · ${gmt(offset(now, place.zone))}`,
      };
  }
  const prefix = TIME.exec(text);
  if (!prefix) return null;
  const time = parseClock(prefix);
  if (!time) return null;

  // The last "in" or "to" separates the optional destination.
  // "3pm in Dhaka + 1h" still means standalone math in Dhaka.
  const split = /^(.*) (in|to) (?![+-])(.+)$/i.exec(text);
  const standalone =
    split &&
    split[1] === prefix[0] &&
    split[2]?.toLowerCase() === "in" &&
    /[+-] *\d/.test(split[3]!);
  const conversion = standalone ? null : split;
  const expression = conversion?.[1] ?? text;
  const parsed = parseTimeMath(expression.slice(prefix[0].length).trim());
  if (!parsed || (!parsed.math && !conversion)) return null;
  const destination = conversion ? parseTimeMath(conversion[3]!) : null;
  if (conversion && !destination?.place) return null;
  // Keep an unfinished "to" and date expressions like "now + 2 mo" out of country lookup.
  if (
    !conversion &&
    (/^to$/i.test(parsed.place) ||
      (time === "now" && /^mo$/i.test(parsed.place)))
  )
    return null;
  const from = resolve(parsed.place.replace(/^in /i, "") || "here");
  if (!from) return null;
  const start =
    time === "now" ? now : instant(time[0], time[1], from.zone, now);
  const at = start + (parsed.seconds + (destination?.seconds ?? 0)) * 1000;
  const showSeconds = parsed.showSeconds || destination?.showSeconds;
  const textParts = [
    clock(start, from.zone, format, showSeconds),
    parsed.math,
    destination?.math,
  ];
  const parts = [{ text: textParts.filter(Boolean).join(" ") }];
  if (!destination) {
    return {
      parts,
      answer: clock(at, from.zone, format, showSeconds),
      label: from.name,
      words: dayWord(at, from.zone, start, from.zone),
    };
  }
  const to = resolve(destination.place);
  if (!to) return null;
  const sourceDay = dayWord(at, from.zone, start, from.zone);
  const fromOffset = offset(at, from.zone);
  const toOffset = offset(at, to.zone);
  const difference = toOffset - fromOffset;
  const hours = Math.floor(Math.abs(difference) / 60);
  const minutes = Math.abs(difference) % 60;
  const duration = [hours && `${hours}h`, minutes && `${minutes}m`]
    .filter(Boolean)
    .join(" ");
  return {
    parts,
    answer: clock(at, to.zone, format, showSeconds),
    label: [
      from.name,
      sourceDay !== "Today" && sourceDay,
      gmt(fromOffset),
    ]
      .filter(Boolean)
      .join(" · "),
    words: `${to.name} · ${dayWord(at, to.zone, start, from.zone)} · ${gmt(toOffset)}`,
    timeDifference: difference
      ? `${duration} ${difference > 0 ? "ahead" : "behind"}`
      : "Same time",
  };
}

// Only explore one or two edits, including swapped adjacent letters.
function withinEdits(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  if (!limit) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length || i === b.length) return true;
  return (
    withinEdits(a.slice(i + 1), b.slice(i + 1), limit - 1) ||
    withinEdits(a.slice(i), b.slice(i + 1), limit - 1) ||
    withinEdits(a.slice(i + 1), b.slice(i), limit - 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      withinEdits(a.slice(i + 2), b.slice(i + 2), limit - 1))
  );
}

/** Prefer a unique local correction, then offer up to four in Google order. */
export function suggestTimeQueries(
  q: string,
  suggestions: readonly string[] = [],
  aliases?: Settings["timeAliases"],
) {
  const text = q.trim().replace(/\s+/g, " ");
  let missing = "";
  const exact = timeZoneQuery(text, undefined, undefined, aliases, (name) => {
    missing = name;
  });
  if (exact || !missing || !zoneNames) return [];
  const key = placeKey(missing);
  const prefixOnly = key.length < 4;
  if (
    key.length < 2 ||
    (prefixOnly && !suggestions.length) ||
    key.length > 40 ||
    !/^[a-z '-]+$/.test(key)
  )
    return [];
  const candidates = [
    ...new Set([...Object.keys(PLACES), ...zoneNames.keys()]),
  ].filter((name) => name.length >= 4);
  const maxEdits = prefixOnly ? 0 : key.length >= 8 ? 2 : 1;
  let matches: string[] = [];
  for (let limit = 1; limit <= maxEdits && !matches.length; limit++) {
    matches = candidates.filter((name) => withinEdits(key, name, limit));
  }

  // Borrow only the place name. Google may change the clock or source zone.
  if (matches.length !== 1) {
    if (!suggestions.length) return [];
    const pool = matches.length ? matches : candidates;
    const ranked = new Set<string>();
    for (const suggestion of suggestions) {
      const phrase = ` ${placeKey(suggestion).replace(/\s+/g, " ")} `;
      for (const name of pool) {
        if (!phrase.includes(` ${name} `)) continue;
        const sameStart = name.slice(0, 2) === key.slice(0, 2);
        if (
          name.startsWith(key) ||
          (!prefixOnly &&
            withinEdits(key, name, sameStart ? maxEdits + 1 : maxEdits))
        ) {
          ranked.add(name);
        }
      }
    }
    matches = [...ranked];
  }
  const corrections: string[] = [];
  for (const match of matches) {
    const name = match.replace(/(^|[ -])[a-z]/g, (part) => part.toUpperCase());
    const corrected = text.replace(
      missing,
      name + (/ time$/i.test(missing) ? " time" : ""),
    );
    if (timeZoneQuery(corrected, undefined, undefined, aliases))
      corrections.push(corrected);
    if (corrections.length === 4) break;
  }
  return corrections;
}

// ---- dates ----

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const UNITS: Record<string, "day" | "week" | "month" | "year"> = {
  day: "day",
  days: "day",
  d: "day",
  week: "week",
  weeks: "week",
  w: "week",
  wk: "week",
  wks: "week",
  month: "month",
  months: "month",
  mo: "month",
  year: "year",
  years: "year",
  y: "year",
  yr: "year",
  yrs: "year",
};

/** Midnight (local) of the day `d` falls on. */
const startOf = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

function shift(d: Date, n: number, unit: string) {
  const out = new Date(d);
  if (unit === "day") out.setDate(out.getDate() + n);
  else if (unit === "week") out.setDate(out.getDate() + 7 * n);
  else if (unit === "month") out.setMonth(out.getMonth() + n);
  else out.setFullYear(out.getFullYear() + n);
  return out;
}

const weekday = (word: string) =>
  WEEKDAYS.findIndex((d) => d.startsWith(word) && word.length >= 3);
const month = (word: string) =>
  word.length >= 3 ? MONTHS.findIndex((m) => word.startsWith(m)) : -1;

/** A date: today, tomorrow, a weekday (the next one), "25 dec", "dec 25
 * 2027", "2027-01-05", "christmas". Without a year, the next one. */
export function parseDate(text: string, today: Date): Date | null {
  const t = text.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();
  if (t === "today" || t === "now") return today;
  if (t === "tomorrow") return shift(today, 1, "day");
  if (t === "yesterday") return shift(today, -1, "day");
  if (/^christmas( day)?$/.test(t)) return next(11, 25, today);
  if (/^new years?( day)?$/.test(t)) return next(0, 1, today);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (iso) return new Date(+iso[1]!, +iso[2]! - 1, +iso[3]!);
  const rel = /^(next|this|last)? ?([a-z]+)$/.exec(t);
  if (rel && weekday(rel[2]!) >= 0) {
    const target = weekday(rel[2]!);
    let diff = (target - today.getDay() + 7) % 7;
    if (rel[1] === "last") diff = diff ? diff - 7 : -7;
    else if (rel[1] === "next" && !diff) diff = 7;
    return shift(today, diff, "day");
  }
  const dm =
    /^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)(?: (\d{4}))?$/.exec(t) ?? null;
  const md = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(t);
  const [day, mon, year] = dm
    ? [+dm[1]!, month(dm[2]!), dm[3]]
    : md
      ? [+md[2]!, month(md[1]!), md[3]]
      : [0, -1, undefined];
  if (mon < 0 || day < 1 || day > 31) return null;
  return year ? new Date(+year, mon, day) : next(mon, day, today);
}

function next(mon: number, day: number, today: Date) {
  const d = new Date(today.getFullYear(), mon, day);
  return d < today ? new Date(today.getFullYear() + 1, mon, day) : d;
}

let dateFmtSameYear: Intl.DateTimeFormat | undefined;
let dateFmtWithYear: Intl.DateTimeFormat | undefined;
let relFmt: Intl.RelativeTimeFormat | undefined;

const dateText = (d: Date, today: Date) => {
  if (d.getFullYear() === today.getFullYear()) {
    dateFmtSameYear ??= new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    return dateFmtSameYear.format(d);
  }
  dateFmtWithYear ??= new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return dateFmtWithYear.format(d);
};

const relative = (d: Date, today: Date) => {
  const days = Math.round((d.getTime() - today.getTime()) / DAY);
  relFmt ??= new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  return relFmt.format(days, "day");
};

const DATE_HINT =
  /\d|\b(?:today|tomorrow|yesterday|next|last|this|days|weeks|months|hours)\b/;

/** "days until 25 dec", "35 days ago", "in 2 weeks", "monday in 3 weeks",
 * "next friday", "tomorrow + 10 days", "weeks since 1 jan". */
export function dateQuery(q: string, now?: Date): Calc | null {
  const t = q.trim().replace(/\s+/g, " ").toLowerCase();
  if (!t || !DATE_HINT.test(t)) return null;
  const current = now ?? new Date();
  const today = startOf(current);
  const result = (date: Date): Calc => ({
    parts: [{ text: q.trim() }],
    answer: dateText(date, today),
    label: "Date",
    words: relative(date, today),
  });

  const count =
    /^(days|weeks|months|hours) (until|till|to|before|since|after|from) (.+)$/.exec(
      t,
    );
  if (count) {
    const date = parseDate(count[3]!, today);
    if (!date) return null;
    const unit = count[1]!;
    // Hours count from now; the rest from the start of today.
    const ms = date.getTime() - (unit === "hours" ? current : today).getTime();
    const n = (/since|after|from/.test(count[2]!) ? -ms : ms) / DAY;
    const value =
      unit === "weeks"
        ? n / 7
        : unit === "months"
          ? n / 30.4375
          : unit === "hours"
            ? n * 24
            : n;
    const shown = Number(value.toFixed(1));
    return {
      parts: [{ text: q.trim() }],
      answer: `${shown.toLocaleString("en-US")} ${shown === 1 ? unit.slice(0, -1) : unit}`,
      label: "Duration",
      words: dateText(date, today),
    };
  }

  const ago =
    /^(\d+) ([a-z]+) (ago|from now|later|from today|before|after)(?: (.+))?$/.exec(
      t,
    );
  if (ago && UNITS[ago[2]!]) {
    const base = ago[4] ? parseDate(ago[4], today) : today;
    if (!base || (ago[4] && !/before|after/.test(ago[3]!))) return null;
    const back = ago[3] === "ago" || ago[3] === "before";
    return result(shift(base, (back ? -1 : 1) * +ago[1]!, UNITS[ago[2]!]!));
  }

  const inN = /^in (\d+) ([a-z]+)$/.exec(t);
  if (inN && UNITS[inN[2]!]) {
    return result(shift(today, +inN[1]!, UNITS[inN[2]!]!));
  }

  // "monday in 3 weeks": the coming Monday, three weeks on.
  const dayIn = /^([a-z]+) in (\d+) (weeks?|wks?)$/.exec(t);
  if (dayIn && weekday(dayIn[1]!) >= 0) {
    const ahead = (weekday(dayIn[1]!) - today.getDay() + 7) % 7;
    return result(shift(today, ahead + 7 * +dayIn[2]!, "day"));
  }

  const plus = /^(.+?) (\+|-|plus|minus) (\d+) ([a-z]+)$/.exec(t);
  if (plus && UNITS[plus[4]!]) {
    const base = parseDate(plus[1]!, today);
    if (!base) return null;
    const sign = plus[2] === "+" || plus[2] === "plus" ? 1 : -1;
    return result(shift(base, sign * +plus[3]!, UNITS[plus[4]!]!));
  }

  // "next friday", "tomorrow": a lone date that needed working out.
  if (/^(next|last|this) [a-z]+$|^(tomorrow|yesterday)$/.test(t)) {
    const date = parseDate(t, today);
    return date ? result(date) : null;
  }
  return null;
}

/** "2 hours 25 minutes" for a number of seconds. */
export function timespan(seconds: number) {
  const units: [string, number][] = [
    ["year", 31_557_600],
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ];
  let left = Math.round(Math.abs(seconds));
  const out: string[] = [];
  for (const [name, size] of units) {
    const n = Math.floor(left / size);
    left -= n * size;
    if (n) out.push(`${n} ${name}${n === 1 ? "" : "s"}`);
  }
  return (seconds < 0 ? "-" : "") + (out.join(" ") || "0 seconds");
}
