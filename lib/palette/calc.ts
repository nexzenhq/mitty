// Inline calculator: math, units and percentages in plain language, like
// "32% of 5", "square root of 625" or "3 teaspoons in ml". A small
// recursive-descent parser, since pages' CSP often blocks eval. Currencies
// go through the same engine; see currency.ts.

import { timespan } from "./time";
import { findUnit, sameDims, type Dims, type UnitDef } from "./units";

/** Expression text for the answer card: plain runs and operators. */
export type Part = { text: string } | { op: string };

export interface Calc {
  /** The expression, for display. */
  parts: Part[];
  /** The answer as shown and copied, e.g. "60.1176470588" or "73.66 cm". */
  answer: string;
  /** Caption under the answer: the answer in words, or its unit. */
  words: string;
  /** Caption under the expression: "Sum" for only +, a unit, and so on. */
  label: string;
  /** Destination's clock difference relative to the source zone. */
  timeDifference?: string;
}

export interface CalcOptions {
  units?: boolean;
  /** Resolves currency names and codes; currencies are off without it. */
  currency?: (text: string) => string | undefined;
  remBase?: number;
}

// ---- values ----

/** A unit raised to a power; units multiply, so km/h is [km^1, hour^-1]. */
interface UnitPart {
  def: UnitDef;
  p: number;
}

interface Value {
  n: number;
  /** Units, or empty when dimensionless. */
  u: UnitPart[];
  /** "47%" before an operator decides what it means. */
  pct?: boolean;
}

/** Exchange factors for a run: what one unit of a currency is worth in the
 * base currency. The base itself needs no rate. */
export interface Rates {
  base?: string;
  factors?: Map<string, number>;
}

class CalcError {}
const CALC_ERROR = new CalcError();
const fail = (): never => {
  throw CALC_ERROR;
};

function dimsOf(u: UnitPart[]): Dims {
  const dims: Dims = {};
  for (const { def, p } of u) {
    for (const [k, v] of Object.entries(def.dims) as [keyof Dims, number][]) {
      dims[k] = (dims[k] ?? 0) + v * p;
      if (!dims[k]) delete dims[k];
    }
  }
  return dims;
}

function factorOf(def: UnitDef, rates: Rates) {
  if (!def.currency || def.currency === rates.base) return def.factor;
  // Dry runs (no table) only check that the expression makes sense.
  if (!rates.factors) return 1;
  return rates.factors.get(def.currency) ?? fail();
}

const sameUnits = (a: UnitPart[], b: UnitPart[]) =>
  a.length === b.length &&
  a.every((x, i) => x.def.symbol === b[i]!.def.symbol && x.p === b[i]!.p);

/** `v` expressed in units `to`, which must have the same dimensions. */
function convert(v: Value, to: UnitPart[], rates: Rates): number {
  if (sameUnits(v.u, to)) return v.n;
  if (!sameDims(dimsOf(v.u), dimsOf(to))) fail();
  const [a] = v.u;
  const [b] = to;
  // Temperatures shift as well as scale, when they stand alone.
  if (v.u.length === 1 && to.length === 1 && a!.def.offset !== undefined) {
    const base = v.n * a!.def.factor + a!.def.offset;
    return (base - (b!.def.offset ?? 0)) / b!.def.factor;
  }
  const scale = (u: UnitPart[]) =>
    u.reduce((f, { def, p }) => f * factorOf(def, rates) ** p, 1);
  return (v.n * scale(v.u)) / scale(to);
}

function combine(a: UnitPart[], b: UnitPart[], sign: 1 | -1): UnitPart[] {
  const out = a.map((x) => ({ ...x }));
  for (const { def, p } of b) {
    const same = out.find((x) => x.def.symbol === def.symbol);
    if (same) same.p += sign * p;
    else out.push({ def, p: sign * p });
  }
  return out.filter((x) => x.p);
}

// ---- lexing ----

/** Tokens keep where they were typed, so the card can show the source. */
type Tok = { at: number; end: number } & (
  | { t: "num"; n: number; s: string }
  | { t: "op"; s: string }
  | { t: "word"; s: string }
);

const OPS: Record<string, string> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "*": "*",
  "×": "*",
  "·": "*",
  "/": "/",
  "÷": "/",
  "^": "^",
  "**": "^",
  "(": "(",
  ")": ")",
  "%": "%",
  "!": "!",
  "√": "sqrt",
  ",": ",",
};

// Plain-language operators, rewritten before lexing.
const PHRASES: [RegExp, string][] = [
  [/\bsquare root of\b/gi, " sqrt "],
  [/\bcube root of\b/gi, " cbrt "],
  [/\b(?:to the )?power of\b/gi, " ^ "],
  [/\bpower\b/gi, " ^ "],
  [/\bsquared\b/gi, " ^ 2"],
  [/\bcubed\b/gi, " ^ 3"],
  [/\bmultiplied by\b|\btimes\b/gi, " * "],
  [/\bdivided by\b|\bover\b/gi, " / "],
  [/\bplus\b/gi, " + "],
  [/\bminus\b/gi, " - "],
  [/\bper\b/gi, " / "],
  [/\bmodulo\b/gi, " mod "],
  // "3 x 4": x between numbers multiplies.
  [/(\d|\))\s+x\s+(?=[\d(.])/gi, "$1 * "],
];

const LEX =
  /\s*(?:(0x[\da-f]+|0b[01]+|(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|(\*\*|[-+−*×·/÷^()%!√,])|([$£€৳₹¥])|(°[a-z]?|["'℃℉]|[\p{L}µ][\p{L}\p{N}²³]*(?:[-'’][\p{L}]+)*))/iuy;

function lex(text: string): Tok[] | null {
  const out: Tok[] = [];
  // "$10" reads as "10 $": a currency symbol is a unit typed first.
  let symbol: Tok | undefined;
  LEX.lastIndex = 0;
  while (!/^\s*$/.test(text.slice(LEX.lastIndex))) {
    const m = LEX.exec(text);
    if (!m) return null;
    const [all, num, op, sym, word] = m;
    const tok = all.trimStart();
    const span = { at: m.index + all.length - tok.length, end: LEX.lastIndex };
    if (symbol && !num) return null;
    if (num) {
      const clean = num.replaceAll(",", "");
      const n = /^0[xb]/i.test(clean)
        ? parseInt(clean.slice(2), /^0x/i.test(clean) ? 16 : 2)
        : Number(clean);
      out.push({ ...span, t: "num", n, s: num });
      if (symbol) out.push(symbol);
      symbol = undefined;
    } else if (op) out.push({ ...span, t: "op", s: OPS[op]! });
    else if (sym) symbol = { ...span, t: "word", s: sym };
    else out.push({ ...span, t: "word", s: word! });
  }
  return symbol ? null : out;
}

// ---- parsing and evaluation ----

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  π: Math.PI,
  e: Math.E,
  tau: 2 * Math.PI,
};

type Fn = (x: number) => number;
const FUNCTIONS: Record<string, Fn> = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
};
// These keep their argument's units; roots halve or third them.
const KEEPS_UNITS = new Set(["abs", "round", "floor", "ceil"]);
const TRIG = new Set(["sin", "cos", "tan"]);

const NAMES: Record<string, string> = {
  "+": "Sum",
  "-": "Difference",
  "*": "Product",
  "/": "Quotient",
  "^": "Power",
  of: "Percentage",
  off: "Discount",
};

interface UnitSpan {
  end: number;
  def: UnitDef;
}

const isDegreeTemp = (def: UnitDef) =>
  def.symbol === "°C" || def.symbol === "°F";

interface Parsed {
  /** Evaluates the expression; throws CalcError when it makes no sense. */
  run: (rates: Rates) => Value;
  /** Operators used, for the caption ("Sum"). */
  ops: Set<string>;
  /** Did anything get calculated, beyond reading one value? */
  acted: boolean;
  /** Units typed, in order. */
  units: UnitDef[];
  /** Token ranges consumed as units, keyed by starting token index. */
  unitSpans: Map<number, UnitSpan>;
}

function parse(tokens: Tok[], opts: CalcOptions, prefer?: Dims): Parsed {
  let i = 0;
  let acted = false;
  const ops = new Set<string>();
  const units: UnitDef[] = [];
  const unitSpans = new Map<number, UnitSpan>();
  const peek = () => tokens[i];
  const isOp = (s: string) => {
    const t = tokens[i];
    return t?.t === "op" && t.s === s;
  };
  const isWord = (s: string) => {
    const t = tokens[i];
    return t?.t === "word" && t.s.toLowerCase() === s;
  };

  // The longest run of words (up to four) that names a unit, if any.
  // "pound" is money unless the target asks for a weight.
  const unitAt = (): UnitDef | undefined => {
    const start = i;
    for (let len = 4; len >= 1; len--) {
      const words = tokens.slice(i, i + len);
      if (words.length < len || words.some((w) => w.t !== "word")) continue;
      const text = words.map((w) => w.s).join(" ");
      const unit = resolveUnit(text, opts, prefer);
      if (!unit) continue;
      i += len;
      // "km/h" or "kbit/s" as one unit, before reading "/" as division.
      const slash = tokens[i];
      const next = tokens[i + 1];
      if (slash?.t === "op" && slash.s === "/" && next?.t === "word") {
        const pair = resolveUnit(`${text}/${next.s}`, opts, prefer);
        if (pair) {
          i += 2;
          unitSpans.set(start, { end: i, def: pair });
          return pair;
        }
      }
      unitSpans.set(start, { end: i, def: unit });
      return unit;
    }
    return undefined;
  };

  type Node = (rates: Rates) => Value;

  const withUnit = (node: Node): Node => {
    const unit = unitAt();
    if (!unit) return node;
    units.push(unit);
    return (r) => {
      const v = node(r);
      if (v.u.length || v.pct) fail();
      return { n: v.n, u: [{ def: unit, p: 1 }] };
    };
  };

  const sum = (): Node => {
    let left = product();
    for (
      let t = peek();
      t?.t === "op" && (t.s === "+" || t.s === "-");
      t = peek()
    ) {
      i++;
      acted = true;
      ops.add(t.s);
      const right = product();
      const sign = t.s === "+" ? 1 : -1;
      const l = left;
      left = (r) => add(l(r), right(r), sign, r);
    }
    return left;
  };

  const product = (): Node => {
    let left = unary();
    for (;;) {
      const t = peek();
      let op: string | undefined;
      if (t?.t === "op" && (t.s === "*" || t.s === "/")) op = t.s;
      else if (isWord("mod")) op = "mod";
      else if (isWord("of")) op = "of";
      else if (isWord("off")) op = "off";
      if (!op) return left;
      i++;
      acted = true;
      ops.add(op);
      // "8 dollars / hour": a bare unit after "/" means one of it.
      const unit = op === "/" ? unitAt() : undefined;
      if (unit) units.push(unit);
      const right: Node = unit
        ? () => ({ n: 1, u: [{ def: unit, p: 1 }] })
        : unary();
      const l = left;
      const o = op;
      left = (r) => multiply(l(r), right(r), o);
    }
  };

  const unary = (): Node => {
    if (isOp("-") || isOp("+")) {
      const minus = isOp("-");
      i++;
      const v = unary();
      return minus
        ? (r) => {
            const x = v(r);
            return { ...x, n: -x.n };
          }
        : v;
    }
    return power();
  };

  const power = (): Node => {
    const base = postfix();
    if (!isOp("^")) return base;
    i++;
    acted = true;
    ops.add("^");
    const exp = unary();
    return (r) => {
      const b = base(r);
      const e = exp(r);
      if (e.u.length || b.pct || e.pct) fail();
      if (b.u.length && !Number.isInteger(e.n)) fail();
      return { n: b.n ** e.n, u: b.u.map((x) => ({ ...x, p: x.p * e.n })) };
    };
  };

  const postfix = (): Node => {
    let node = atom();
    for (;;) {
      if (isOp("!")) {
        i++;
        acted = true;
        const inner = node;
        node = (r) => {
          const v = inner(r);
          if (v.u.length || !Number.isInteger(v.n) || v.n < 0 || v.n > 170)
            fail();
          let f = 1;
          for (let k = 2; k <= v.n; k++) f *= k;
          return { n: f, u: [] };
        };
      } else if (isOp("%")) {
        i++;
        const inner = node;
        node = (r) => {
          const v = inner(r);
          return { ...v, n: v.n / 100, pct: true };
        };
      } else return node;
    }
  };

  const atom = (): Node => {
    const t = tokens[i++];
    if (!t) return fail();
    if (t.t === "num") {
      const n = t.n;
      return withUnit(() => ({ n, u: [] }));
    }
    if (t.t === "op" && t.s === "(") {
      const inner = sum();
      if (!isOp(")")) fail();
      i++;
      return withUnit(inner);
    }
    if (t.t === "op" && t.s === "sqrt") return fn("sqrt");
    if (t.t === "word") {
      const name = t.s.toLowerCase();
      if (name in FUNCTIONS) return fn(name);
      if (name in CONSTANTS) {
        const n = CONSTANTS[name]!;
        return withUnit(() => ({ n, u: [] }));
      }
    }
    return fail();
  };

  const fn = (name: string): Node => {
    acted = true;
    const arg = unary();
    const f = FUNCTIONS[name]!;
    return (r) => {
      const v = arg(r);
      if (v.pct) fail();
      if (TRIG.has(name) && v.u.length) {
        // Angles: "sin 30°" or "cos(1 rad)".
        return {
          n: f(convert(v, [{ def: findUnit("rad")!, p: 1 }], r)),
          u: [],
        };
      }
      if (KEEPS_UNITS.has(name)) return { n: f(v.n), u: v.u };
      if (name === "sqrt" || name === "cbrt") {
        const k = name === "sqrt" ? 2 : 3;
        if (v.u.some((x) => x.p % k)) fail();
        return { n: f(v.n), u: v.u.map((x) => ({ ...x, p: x.p / k })) };
      }
      if (v.u.length) fail();
      return { n: f(v.n), u: [] };
    };
  };

  const root = sum();
  if (i !== tokens.length) fail();
  return { run: root, ops, acted, units, unitSpans };
}

// Operators as styled spans; runs of numbers and units as typed, with
// Celsius and Fahrenheit normalized to °C / °F.
function partsOf(
  tokens: Tok[],
  text: string,
  unitSpans: Map<number, UnitSpan>,
): Part[] {
  const parts: Part[] = [];
  // Source range of the current run; "$10" lexes as "10 $", out of order.
  let run: [number, number] | undefined;
  let chunks: string[] = [];
  const flushRun = () => {
    if (run) chunks.push(text.slice(...run));
    run = undefined;
  };
  const flush = () => {
    flushRun();
    if (chunks.length) parts.push({ text: chunks.join("") });
    chunks = [];
  };
  for (let k = 0; k < tokens.length;) {
    const span = unitSpans.get(k);
    if (span && isDegreeTemp(span.def)) {
      flushRun();
      const prev = parts.at(-1);
      const needsSpace =
        chunks.length > 0 ||
        (prev !== undefined && "op" in prev && prev.op === ")");
      chunks.push((needsSpace ? " " : "") + span.def.symbol);
      k = span.end;
      continue;
    }
    const t = tokens[k++]!;
    const op =
      t.t === "op" && t.s !== "%" && t.s !== "!"
        ? t.s === "sqrt"
          ? "√"
          : t.s
        : t.t === "word" && /^(mod|of|off)$/i.test(t.s)
          ? t.s
          : undefined;
    if (op) {
      flush();
      parts.push({ op });
    } else {
      run = run
        ? [Math.min(run[0], t.at), Math.max(run[1], t.end)]
        : [t.at, t.end];
    }
  }
  flush();
  return parts;
}

function resolveUnit(text: string, opts: CalcOptions, prefer?: Dims) {
  const unit = opts.units ? findUnit(text, opts.remBase) : undefined;
  const code = opts.currency?.(text);
  const money: UnitDef | undefined = code
    ? { symbol: code, label: code, dims: { $: 1 }, factor: 1, currency: code }
    : undefined;
  // Ambiguous words like "pounds": money, unless the target is a weight.
  if (unit && money)
    return prefer && sameDims(unit.dims, prefer) ? unit : money;
  return unit ?? money;
}

function add(a: Value, b: Value, sign: 1 | -1, r: Rates): Value {
  // "19 m + 47%" grows 19 m by 47%.
  if (b.pct && !a.pct) return { n: a.n * (1 + sign * b.n), u: a.u };
  if (a.pct !== b.pct) fail();
  // Bare numbers take the other side's unit: "$10 + 5" is $15.
  const u = a.u.length ? a.u : b.u;
  const bn = a.u.length && b.u.length ? convert(b, a.u, r) : b.n;
  const n = a.n + sign * bn;
  // Cancelling decimal amounts can leave a fraction of a cent from
  // floating-point noise (e.g. $0.10 + $0.20 - $0.30).
  const noise = u.length
    ? Math.min(1e-10, Number.EPSILON * (Math.abs(a.n) + Math.abs(bn)))
    : 0;
  return { n: Math.abs(n) <= noise ? 0 : n, u, pct: a.pct };
}

function multiply(a: Value, b: Value, op: string): Value {
  if (op === "of") {
    // "32% of 5"
    if (!a.pct) fail();
    return { n: a.n * b.n, u: b.u };
  }
  if (op === "off") {
    // "20% off 50"
    if (!a.pct) fail();
    return { n: b.n * (1 - a.n), u: b.u };
  }
  if (op === "mod") {
    if (b.u.length) fail();
    return { n: a.n % b.n, u: a.u };
  }
  if (a.pct && b.pct) fail();
  const n = op === "*" ? a.n * b.n : a.n / b.n;
  return { n, u: combine(a.u, b.u, op === "*" ? 1 : -1) };
}

// ---- queries ----

/** "x in y": the expression and a conversion target, split at the last
 * "to"/"in"/"as"/"into" whose right side is a target. */
function splitTarget(q: string, isTarget: (text: string) => boolean) {
  // The lookahead lets "1 in in cm" find both "in"s.
  const re = /\s+(to|in|into|as)(?=\s)/gi;
  const cuts = [...q.matchAll(re)].reverse();
  for (const m of cuts) {
    const target = q.slice(m.index + m[0].length).trim();
    if (target && isTarget(target))
      return { text: q.slice(0, m.index).trim(), join: m[1]!, target };
  }
  return { text: q.trim(), join: undefined, target: undefined };
}

const RADIX: Record<string, [base: number, prefix: string, label: string]> = {
  hex: [16, "0x", "Hexadecimal"],
  hexadecimal: [16, "0x", "Hexadecimal"],
  binary: [2, "0b", "Binary"],
  bin: [2, "0b", "Binary"],
  octal: [8, "0o", "Octal"],
  decimal: [10, "", "Decimal"],
};

/** A conversion target: units like "cm", "fl oz", "km/h" or "gbp/hour". */
function parseTarget(text: string, opts: CalcOptions): UnitPart[] | null {
  const whole = resolveUnit(text, opts);
  if (whole) return [{ def: whole, p: 1 }];
  const pieces = text.split("/").map((piece) => piece.trim());
  if (pieces.length < 2) return null;
  const parts: UnitPart[] = [];
  for (const [k, piece] of pieces.entries()) {
    const def = resolveUnit(piece, opts);
    if (!def) return null;
    parts.push({ def, p: k ? -1 : 1 });
  }
  return parts;
}

export interface Query {
  text: string;
  parts: Part[];
  join?: string;
  target?: string;
  /** Target units, when converting. */
  to: UnitPart[] | null;
  /** "145 mins to timespan": hours and minutes. */
  span?: boolean;
  /** Hex, binary or octal output. */
  radix?: (typeof RADIX)[string];
  parsed: Parsed;
  currencies: Set<string>;
}

const CALC_HINT = /[\d+−*×·/÷^()%!√$£€৳₹¥π]|\b(?:pi|e|tau)\b/i;

/** Parses a query without evaluating it; null if it isn't calculator input. */
export function parseQuery(q: string, opts: CalcOptions): Query | null {
  if (!CALC_HINT.test(q)) return null;
  let normalized = q;
  for (const [re, to] of PHRASES) normalized = normalized.replace(re, to);
  // Set inside the callback, which TypeScript can't see through.
  let to = null as UnitPart[] | null;
  let radix = undefined as Query["radix"];
  let span = false;
  const split = splitTarget(normalized, (target) => {
    radix = RADIX[target.toLowerCase()];
    span = /^(time ?span|duration)$/i.test(target);
    if (radix || span) return true;
    to = parseTarget(target, opts);
    return !!to;
  });
  if (!split.target) {
    radix = undefined;
    span = false;
  }
  const tokens = lex(split.text);
  if (!tokens?.length) return null;
  const prefer = to ? dimsOf(to) : undefined;
  let parsed: Parsed;
  try {
    parsed = parse(tokens, opts, prefer);
  } catch {
    return null;
  }
  // A single trailing unit labels the whole expression: "100 / 2 USD".
  const last = tokens.at(-1);
  if (parsed.units.length === 1 && last?.t === "word" && parsed.acted) {
    const unit = parsed.units[0]!;
    const bare = tokens.slice(0, -countUnitWords(tokens, unit, opts));
    try {
      const inner = parse(bare, opts, prefer);
      if (!inner.units.length) {
        const run = inner.run;
        parsed = {
          ...parsed,
          run: (r) => {
            const v = run(r);
            if (v.u.length || v.pct) fail();
            return { n: v.n, u: [{ def: unit, p: 1 }] };
          },
        };
      }
    } catch {}
  }
  const currencies = new Set(
    parsed.units.flatMap((u) => (u.currency ? [u.currency] : [])),
  );
  for (const part of to ?? []) {
    if (part.def.currency) currencies.add(part.def.currency);
  }
  return {
    text: split.text,
    parts: partsOf(tokens, split.text, parsed.unitSpans),
    join: split.join,
    target: split.target,
    to,
    radix,
    span,
    parsed,
    currencies,
  };
}

// How many words the trailing unit took ("Canadian dollars" is two).
function countUnitWords(tokens: Tok[], unit: UnitDef, opts: CalcOptions) {
  for (let len = 1; len <= 4; len++) {
    const words = tokens.slice(-len);
    if (words.some((w) => w.t !== "word")) break;
    const found = resolveUnit(words.map((w) => w.s).join(" "), opts);
    if (found?.symbol === unit.symbol) return len;
  }
  return 1;
}

/** Evaluates a parsed query in its own units, or the target's. */
export function evaluateQuery(query: Query, rates: Rates = {}): Value | null {
  try {
    const v = query.parsed.run(rates);
    if (v.pct || !Number.isFinite(v.n)) return null;
    // Money only makes sense to the first power: no $², no $ × €, no 1/$.
    const moneyDim = dimsOf(v.u).$ ?? 0;
    if (moneyDim > 1 || v.u.some((x) => x.def.currency && x.p !== 1))
      return null;
    if (!query.to) return v;
    // A currency target swaps only the money: "$8/hour in gbp".
    const money = query.to.length === 1 && query.to[0]!.def.currency;
    const to = money
      ? v.u.map((x) => (x.def.currency ? query.to![0]! : x))
      : query.to;
    if (money && !v.u.some((x) => x.def.currency)) return null;
    const n = convert(v, to, rates);
    return Number.isFinite(n) ? { n, u: to } : null;
  } catch (e) {
    if (e instanceof CalcError) return null;
    throw e;
  }
}

/** "km/h" from its parts; time units read as words ("$5/hour", "2 hours"). */
export function unitSuffix(u: UnitPart[], n: number, skipMoney = false) {
  const name = (x: UnitPart, plural: boolean) =>
    x.def.word && plural ? `${x.def.symbol}s` : x.def.symbol;
  const pow = (x: UnitPart, p: number) =>
    p === 1 ? "" : p === 2 ? "²" : p === 3 ? "³" : `^${p}`;
  const up = u.filter((x) => x.p > 0 && !(skipMoney && x.def.currency));
  const down = u.filter((x) => x.p < 0);
  const top = up.map(
    (x) => name(x, Math.abs(n) !== 1 && u.length === 1) + pow(x, x.p),
  );
  const bottom = down.map((x) => name(x, false) + pow(x, -x.p));
  return (
    (top.join("·") || (bottom.length && !skipMoney ? "1" : "")) +
    (bottom.length ? `/${bottom.join("·")}` : "")
  );
}

const plain = (n: number) => String(Number(n.toPrecision(12)));

const numberFmt = new Map<number, Intl.NumberFormat>();

/** A number with a unit: grouped, at least 7 significant digits. */
export function formatNumber(n: number) {
  const digits = Math.min(
    21,
    Math.max(7, Math.floor(Math.log10(Math.abs(n) || 1)) + 1),
  );
  let fmt = numberFmt.get(digits);
  if (!fmt) {
    fmt = new Intl.NumberFormat("en-US", {
      maximumSignificantDigits: digits,
    });
    numberFmt.set(digits, fmt);
  }
  return fmt.format(n);
}

function labelFor(ops: Set<string>) {
  const [only] = ops;
  return ops.size === 1 && only && NAMES[only] ? NAMES[only] : "Expression";
}

function unitLabel(u: UnitPart[]) {
  return u.length === 1 && u[0]!.p === 1 ? u[0]!.def.label : unitSuffix(u, 2);
}

/** The calculator result for a query, or null when it isn't math. */
export function calculate(
  q: string,
  opts: CalcOptions = { units: true },
): Calc | null {
  const query = parseQuery(q, { ...opts, currency: undefined });
  // "42", "-5" or "10 ft" alone isn't a calculation; a target makes it one.
  if (!query || (!query.parsed.acted && !query.target)) return null;
  const v = evaluateQuery(query);
  if (!v) return null;
  const parts: Part[] = [...query.parts];
  if (query.join && query.target) {
    const target =
      query.to?.length === 1 && isDegreeTemp(query.to[0]!.def)
        ? query.to[0]!.def.symbol
        : query.target;
    parts.push({ op: query.join }, { text: target });
  }
  if (query.span) {
    const sec = [{ def: findUnit("sec")!, p: 1 }];
    if (!sameDims(dimsOf(v.u), { T: 1 })) return null;
    const answer = timespan(convert(v, sec, {}));
    return { parts, answer, words: "Timespan", label: unitLabel(v.u) };
  }
  if (query.radix) {
    const [base, prefix, words] = query.radix;
    if (v.u.length || !Number.isSafeInteger(v.n)) return null;
    const answer = (v.n < 0 ? "-" : "") + prefix + Math.abs(v.n).toString(base);
    return {
      parts,
      answer,
      words,
      label: labelFor(query.parsed.ops),
    };
  }
  if (!v.u.length) {
    const answer = plain(v.n);
    return {
      parts,
      answer,
      words: toWords(answer),
      label: labelFor(query.parsed.ops),
    };
  }
  const suffix = unitSuffix(v.u, v.n);
  const answer = `${formatNumber(v.n)} ${suffix}`;
  // "29 inches to cm": captions name both units.
  const [first] = query.parsed.units;
  const label =
    !query.parsed.acted && first ? first.label : labelFor(query.parsed.ops);
  return { parts, answer, words: unitLabel(v.u), label };
}

const ONES =
  "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
    " ",
  );
const TENS = "  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(
  " ",
);
const SCALES = ["", "Thousand", "Million", "Billion", "Trillion"];

function under1000(n: number): string[] {
  const out: string[] = [];
  if (n >= 100) out.push(ONES[Math.floor(n / 100)]!, "Hundred");
  n %= 100;
  if (n >= 20) {
    const tens = TENS[Math.floor(n / 10)]!;
    out.push(n % 10 ? `${tens}-${ONES[n % 10]}` : tens);
  } else if (n || !out.length) out.push(ONES[n]!);
  return out;
}

// "60.1176" -> "Sixty Point One One Seven Six". Empty past the trillions
// or in exponent form.
function toWords(answer: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(answer);
  if (!m || m[2]!.length > 15) return "";
  const [, sign, int, frac] = m;
  let n = Number(int);
  const words: string[] = [];
  for (let s = 0; n > 0 || s === 0; s++, n = Math.floor(n / 1000)) {
    const chunk = n % 1000;
    if (chunk || (s === 0 && !words.length && n === 0))
      words.unshift(...under1000(chunk), ...(SCALES[s] ? [SCALES[s]!] : []));
  }
  if (sign) words.unshift("Minus");
  if (frac) words.push("Point", ...[...frac].map((d) => ONES[Number(d)]!));
  return words.join(" ");
}
