// Time zones and dates for the calculator: "time in tokyo", "5pm ldn in sf",
// "days until 25 dec", "35 days ago", "monday in 3 weeks". Everything comes
// from Intl; nothing leaves the browser.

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
  pst: ["America/Los_Angeles", "Pacific Time"],
  pdt: ["America/Los_Angeles", "Pacific Time"],
  pt: ["America/Los_Angeles", "Pacific Time"],
  nyc: ["America/New_York", "New York"],
  ny: ["America/New_York", "New York"],
  dc: ["America/New_York", "Washington, D.C."],
  washington: ["America/New_York", "Washington, D.C."],
  boston: ["America/New_York", "Boston"],
  est: ["America/New_York", "Eastern Time"],
  edt: ["America/New_York", "Eastern Time"],
  et: ["America/New_York", "Eastern Time"],
  cst: ["America/Chicago", "Central Time"],
  cdt: ["America/Chicago", "Central Time"],
  ct: ["America/Chicago", "Central Time"],
  austin: ["America/Chicago", "Austin"],
  dallas: ["America/Chicago", "Dallas"],
  mst: ["America/Denver", "Mountain Time"],
  mdt: ["America/Denver", "Mountain Time"],
  mt: ["America/Denver", "Mountain Time"],
  utc: ["UTC", "UTC"],
  gmt: ["UTC", "GMT"],
  cet: ["Europe/Paris", "Central European Time"],
  cest: ["Europe/Paris", "Central European Time"],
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

let zoneNames: Map<string, string> | undefined;

/** A zone for a place name, or "here" for the local zone. */
export function findZone(text: string) {
  const key = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[.,]/g, "")
    .trim()
    .replace(/\s+time$/, "");
  if (!key) return undefined;
  if (key === "here" || key === "local") {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return { zone, name: cityOf(zone) };
  }
  const place = PLACES[key];
  if (place) return { zone: place[0], name: place[1] };
  if (!zoneNames) {
    zoneNames = new Map();
    for (const zone of Intl.supportedValuesOf("timeZone")) {
      zoneNames.set(cityOf(zone).toLowerCase(), zone);
    }
  }
  const zone = zoneNames.get(key);
  return zone ? { zone, name: cityOf(zone) } : undefined;
}

const cityOf = (zone: string) =>
  zone.slice(zone.lastIndexOf("/") + 1).replaceAll("_", " ");

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Wall-clock fields of `at` in `zone`. */
function wall(at: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(at);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    y: get("year"),
    m: get("month") - 1,
    d: get("day"),
    h: get("hour"),
    min: get("minute"),
  };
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
) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: format === "12" ? "numeric" : "2-digit",
    minute: "2-digit",
    second: showSeconds ? "2-digit" : undefined,
    hourCycle: format === "12" ? "h12" : "h23",
  })
    .format(at)
    .toLowerCase();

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
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "long",
  }).format(at);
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
    source: before || rest,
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
): Calc | null {
  const text = q.trim().replace(/\s+/g, " ");
  const current =
    /^(?:what(?:'s| is) the )?(?:current )?time (?:in|at) (.+)$/i.exec(text) ??
    /^(.+) time$/i.exec(text) ??
    /^now (?:in|at) (.+)$/i.exec(text);
  if (current) {
    const place = findZone(current[1]!);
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
  const conversion = /^(.*) (?:in|to) ((?!.*[+-] *\d).+)$/i.exec(text);
  const expression = conversion?.[1] ?? text;
  const parsed = parseTimeMath(expression.slice(prefix[0].length).trim());
  if (!parsed || (!parsed.math && !conversion)) return null;
  const from = findZone(parsed.source.replace(/^in /i, "") || "here");
  if (!from) return null;
  const start =
    time === "now" ? now : instant(time[0], time[1], from.zone, now);
  const at = start + parsed.seconds * 1000;
  if (!conversion) {
    return {
      parts: [
        {
          text: `${clock(start, from.zone, format, parsed.showSeconds)} ${parsed.math}`,
        },
      ],
      answer: clock(at, from.zone, format, parsed.showSeconds),
      label: from.name,
      words: dayWord(at, from.zone, start, from.zone),
    };
  }
  const to = findZone(conversion[2]!);
  if (!to) return null;
  const difference = offset(at, to.zone) - offset(at, from.zone);
  const hours = Math.floor(Math.abs(difference) / 60);
  const minutes = Math.abs(difference) % 60;
  const duration = [hours && `${hours}h`, minutes && `${minutes}m`]
    .filter(Boolean)
    .join(" ");
  return {
    parts: [{ text: clock(at, from.zone, format, parsed.showSeconds) }],
    answer: clock(at, to.zone, format, parsed.showSeconds),
    label: `${from.name} · ${gmt(offset(at, from.zone))}`,
    words: `${to.name} · ${dayWord(at, to.zone, at, from.zone)} · ${gmt(offset(at, to.zone))}`,
    timeDifference: difference
      ? `${duration} ${difference > 0 ? "ahead" : "behind"}`
      : "Same time",
  };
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

const dateText = (d: Date, today: Date) =>
  d.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });

const relative = (d: Date, today: Date) => {
  const days = Math.round((d.getTime() - today.getTime()) / DAY);
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(
    days,
    "day",
  );
};

/** "days until 25 dec", "35 days ago", "in 2 weeks", "monday in 3 weeks",
 * "next friday", "tomorrow + 10 days", "weeks since 1 jan". */
export function dateQuery(q: string, now = new Date()): Calc | null {
  const today = startOf(now);
  const t = q.trim().replace(/\s+/g, " ").toLowerCase();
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
    const ms = date.getTime() - (unit === "hours" ? now : today).getTime();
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
