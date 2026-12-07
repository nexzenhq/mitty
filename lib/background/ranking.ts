// Text matching and frecency scores used to rank results.

export const DAY = 24 * 60 * 60 * 1000;

/** Lowercased fields for matching, computed once per entry. */
export interface TextFields {
  t: string;
  u: string;
  host: string;
}

/** Visit signals for frecency. */
export interface Signals {
  visits: number;
  typed: number;
  last: number;
}

export function hostOf(url: string | undefined): string {
  try {
    return new URL(url ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Host with its port ("localhost:5173"), so the port can be matched too. */
function hostWithPort(url: string | undefined): string {
  try {
    return new URL(url ?? "").host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function textFields(
  title: string | undefined,
  url: string | undefined,
): TextFields {
  return {
    // Every results page ends in "- Google Search"; don't let that match.
    t: (title || "").replace(/ - Google Search$/, "").toLowerCase(),
    u: (url || "").toLowerCase(),
    host: hostWithPort(url),
  };
}

export function matches(
  words: string[],
  ...fields: (string | undefined)[]
): boolean {
  const hay = fields.join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

// Does some word in t start with w?
function hasWordStart(t: string, w: string): boolean {
  for (let i = t.indexOf(w); i !== -1; i = t.indexOf(w, i + 1)) {
    if (i === 0 || !WORD_CHAR.test(t[i - 1] ?? "")) return true;
  }
  return false;
}

// How well the words match: host/title prefix > word start > substring.
// 0 means some word didn't match at all.
export function textScore(words: string[], { t, u, host }: TextFields): number {
  let total = 0;
  for (const w of words) {
    if (host.startsWith(w)) total += 4;
    else if (t.startsWith(w)) total += 3.5;
    else if (hasWordStart(t, w)) total += 2.5;
    else if (host.includes(w)) total += 2;
    else if (t.includes(w)) total += 1;
    else if (u.includes(w)) total += 0.3;
    else return 0;
  }
  return total / words.length;
}

// Visits, typed count and recency, roughly like Chrome's frecency.
export function frecency(c: Signals, now: number): number {
  return (
    Math.log2(1 + c.visits) +
    1.5 * Math.log2(1 + c.typed) +
    3 * Math.exp(-(now - c.last) / (14 * DAY))
  );
}
