// Text matching and frecency scores used to rank results.

export const DAY = 24 * 60 * 60 * 1000;

/** Lowercased fields for matching, computed once per entry. */
export interface TextFields {
  t: string;
  u: string;
  host: string;
  /** Vocabulary ids of the title and host words, for typo matching. */
  k: number[];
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
  // Every results page ends in "- Google Search"; don't let that match.
  const t = (title || "").replace(/ - Google Search$/, "").toLowerCase();
  const host = hostWithPort(url);
  return { t, u: (url || "").toLowerCase(), host, k: tokenIds(`${t} ${host}`) };
}

export function matches(
  words: string[],
  ...fields: (string | undefined)[]
): boolean {
  const hay = fields.join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

function isWordChar(text: string, index: number): boolean {
  const c = text.charCodeAt(index);
  if (c < 128) {
    return (
      (c >= 97 && c <= 122) ||
      (c >= 48 && c <= 57) ||
      (c >= 65 && c <= 90)
    );
  }
  return WORD_CHAR.test(text[index]!);
}

// Does some word in t start with w, given the first occurrence at `from`?
function hasWordStartFrom(t: string, w: string, from: number): boolean {
  for (let i = from; i !== -1; i = t.indexOf(w, i + 1)) {
    if (i === 0 || !isWordChar(t, i - 1)) return true;
  }
  return false;
}

// How well the words match: host/title prefix > word start > substring.
// 0 means some word didn't match at all.
export function textScore(
  words: string[],
  { t, u, host, k }: TextFields,
): number {
  let total = 0;
  for (const w of words) {
    const hi = host.indexOf(w);
    if (hi === 0) {
      total += 4;
      continue;
    }
    const ti = t.indexOf(w);
    if (ti === 0) {
      total += 3.5;
      continue;
    }
    if (ti > 0 && hasWordStartFrom(t, w, ti)) {
      total += 2.5;
      continue;
    }
    if (hi > 0) total += 2;
    else if (ti > 0) total += 1;
    else if (u.includes(w)) total += 0.3;
    else {
      // Typo tier: only when the word has no exact match. It scores like
      // a title substring, a bit less, so frecency and learned picks can
      // still lift a site you use a lot.
      const d = typosIn(w, k);
      if (!d) return 0;
      total += d === 1 ? 0.8 : 0.5;
    }
  }
  return total / words.length;
}

// ---- Typo-tolerant matching ----
//
// A word may have up to typoLimit() typos (missing, extra, wrong or swapped
// letter) against the start of a word in the text, so "searh", "saerch" and
// a half-typed "bokmar" all count. Titles and hosts share one vocabulary of
// distinct words; each typed word is checked once against the vocabulary per
// keystroke, and entries then only look up their word ids.

/** Typos allowed in a typed word: 0 up to 3 letters, 1 up to 7, then 2. */
export function typoLimit(len: number): number {
  return len >= 8 ? 2 : len >= 4 ? 1 : 0;
}

/**
 * Fewest typos between `w` and some start of `s` (Damerau-Levenshtein
 * without repeated edits), and how many letters of `s` that start covers.
 * With `whole`, only all of `s` counts. Gives up past `max`: `d` is then
 * Infinity.
 */
export function prefixTypos(
  w: string,
  s: string,
  max: number,
  whole = false,
): { d: number; len: number } {
  const m = w.length;
  const n = Math.min(s.length, m + max);
  const miss = { d: Infinity, len: 0 };
  if (n < m - max || (whole && n < s.length)) return miss;
  let prev2: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= n; j++) {
      const cost = w[i - 1] === s[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && w[i - 1] === s[j - 2] && w[i - 2] === s[j - 1]) {
        v = Math.min(v, prev2[j - 2]! + 1);
      }
      row.push(v);
      if (v < low) low = v;
    }
    if (low > max) return miss;
    prev2 = prev;
    prev = row;
  }
  let d = Infinity;
  let len = 0;
  for (let j = whole ? n : 0; j <= n; j++) {
    if (prev[j]! <= d) [d, len] = [prev[j]!, j];
  }
  return d <= max ? { d, len } : miss;
}

/** Does `w` start `s`, allowing typoLimit() typos? */
export function nearPrefix(w: string, s: string): boolean {
  return s.startsWith(w) || prefixTypos(w, s, typoLimit(w.length)).d < Infinity;
}

/** Is `w` all of `s`, allowing typoLimit() typos? */
export function nearWord(w: string, s: string): boolean {
  if (w === s) return true;
  const max = typoLimit(w.length);
  if (!max || Math.abs(w.length - s.length) > max) return false;
  return prefixTypos(w, s, max, true).d < Infinity;
}

const WORD = /[\p{L}\p{N}]+/gu;
const vocab: string[] = [];
const vocabIds = new Map<string, number>();

function tokenIds(text: string): number[] {
  // Runs for every history entry at startup, so it stays lean: one regex
  // pass, no Set (titles have few words, so includes() is cheap).
  const ids: number[] = [];
  for (const tok of text.match(WORD) ?? []) {
    if (tok.length < 2) continue;
    // Numbers only ever match exactly.
    const c = tok.charCodeAt(0);
    if (c >= 48 && c <= 57 && /^\d+$/.test(tok)) continue;
    let id = vocabIds.get(tok);
    if (id === undefined) {
      id = vocab.push(tok) - 1;
      vocabIds.set(tok, id);
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

interface TypoHits {
  /** Vocabulary words checked so far. */
  n: number;
  /** Ids of words within the limit, exact prefixes included. */
  near: number[];
  /** Word id -> typos, 0 for none. Exact prefixes stay 0: an entry with one
   * already matched exactly, so only real typos are worth looking up. */
  typos: Uint8Array;
  /** Any word with typos > 0? If not, no entry can be a typo match. */
  any: boolean;
}
const typoCache = new Map<string, TypoHits>();
// textScore asks once per entry for the same few words: skip the Map then.
let lastWord = "";
let lastHits: TypoHits | null = null;

function addHit(c: TypoHits, id: number, d: number) {
  c.near.push(id);
  if (!d) return;
  if (id >= c.typos.length) {
    const grown = new Uint8Array(Math.max(vocab.length, id + 1) * 1.5);
    grown.set(c.typos);
    c.typos = grown;
  }
  c.typos[id] = d;
  c.any = true;
}

function typoHits(w: string): TypoHits {
  if (w === lastWord && lastHits && lastHits.n === vocab.length) {
    return lastHits;
  }
  const max = typoLimit(w.length);
  let c = typoCache.get(w);
  if (!c) {
    if (typoCache.size > 64) typoCache.clear();
    c = { n: 0, near: [], typos: new Uint8Array(0), any: false };
    // "bokma" after "bokm": with the same limit, only words that were near
    // the shorter prefix can be near the longer one.
    const parent = typoCache.get(w.slice(0, -1));
    if (parent && typoLimit(w.length - 1) === max) {
      for (const id of parent.near) {
        const { d } = prefixTypos(w, vocab[id]!, max);
        if (d < Infinity) addHit(c, id, d);
      }
      c.n = parent.n;
    }
    typoCache.set(w, c);
  }
  for (; c.n < vocab.length; c.n++) {
    const { d } = prefixTypos(w, vocab[c.n]!, max);
    if (d < Infinity) addHit(c, c.n, d);
  }
  lastWord = w;
  lastHits = c;
  return c;
}

/** Fewest typos for `w` against the entry's words; 0 for no match. */
function typosIn(w: string, ids: number[]): number {
  if (!typoLimit(w.length)) return 0;
  const { any, typos } = typoHits(w);
  if (!any) return 0;
  let best = 0;
  for (const id of ids) {
    const d = typos[id] ?? 0;
    if (d && (!best || d < best)) best = d;
  }
  return best;
}

/** Does every word appear in the text, exactly or within typoLimit()? */
export function looseMatches(words: string[], text: string): boolean {
  const hay = text.toLowerCase();
  let toks: string[] | undefined;
  return words.every((w) => {
    if (hay.includes(w)) return true;
    // Short words only match exactly; skip splitting the text for them.
    if (!typoLimit(w.length)) return false;
    toks ??= hay.match(WORD) ?? [];
    return toks.some((t) => nearPrefix(w, t));
  });
}

/**
 * Character ranges of `text` the words matched, for bolding: the exact match
 * (a word start if there is one), or else the closest typo match.
 */
export function matchRanges(words: string[], text: string): [number, number][] {
  const hay = text.toLowerCase();
  const out: [number, number][] = [];
  for (const w of words) {
    if (!w) continue;
    let at = -1;
    for (let i = hay.indexOf(w); i !== -1; i = hay.indexOf(w, i + 1)) {
      if (at === -1) at = i;
      if (i === 0 || !isWordChar(hay, i - 1)) {
        at = i;
        break;
      }
    }
    if (at !== -1) {
      out.push([at, at + w.length]);
      continue;
    }
    const max = typoLimit(w.length);
    if (!max) continue;
    let best: { d: number; at: number; len: number } | null = null;
    for (const m of hay.matchAll(WORD)) {
      const { d, len } = prefixTypos(w, m[0], max);
      if (d < (best?.d ?? Infinity)) best = { d, at: m.index, len };
    }
    if (best) out.push([best.at, best.at + best.len]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }
  return merged;
}

// Visits, typed count and recency, roughly like Chrome's frecency.
export function frecency(c: Signals, now: number): number {
  return (
    Math.log2(1 + c.visits) +
    1.5 * Math.log2(1 + c.typed) +
    3 * Math.exp(-(now - c.last) / (14 * DAY))
  );
}
