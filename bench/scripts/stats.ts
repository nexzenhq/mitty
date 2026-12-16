// Shared statistics, PRNG, verdict rules, and table formatting for
// both the Bun microbenchmarks (Tier 1) and the Playwright harness (Tier 2).

/** [p50, p95, max, n] in milliseconds, rounded to 4 decimals internally (2 in ms display). */
export type TimingTuple = [p50: number, p95: number, max: number, n: number];

export type DisplayUnit = "ms" | "us";

export interface ComparisonRow {
  name: string;
  unit: DisplayUnit;
  base: TimingTuple;
  head: TimingTuple;
  p50DeltaMs: number;
  p50DeltaPercent: number;
  p95DeltaMs: number;
  p95DeltaPercent: number;
  sessionPairs?: SessionPair[];
  invalid: boolean;
  investigate: boolean;
  regression: boolean;
  improved: boolean;
  /** True when n >= 40 and p95 crossed the HARNESS.md tail rule even if p50 is ok. */
  tailWarning: boolean;
}

/** Deterministic Mulberry32 PRNG for reproducible synthetic datasets. */
export const makeRng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const round4 = (n: number): number => Math.round(n * 10000) / 10000;

/** Median (averaging the middle two when n is even). */
export const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Nearest-rank percentile (matches bench/HARNESS.md: ceil(p * n) - 1). */
export const percentile = (values: number[], p: number): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  );
  return sorted[idx]!;
};

/** Summarize raw millisecond samples into [p50, p95, max, n]. */
export const summarize = (
  samples: number[],
  precision: 2 | 4 = 2,
): TimingTuple => {
  if (!samples.length) return [0, 0, 0, 0];
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  const p50 =
    n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const p95 = sorted[Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1))]!;
  const max = sorted[n - 1]!;
  const round = precision === 4 ? round4 : round2;
  return [round(p50), round(p95), round(max), n];
};

const minBrowserDeltaMs = 0.35;
const minChangePercent = 15;
export const minBrowserPairs = 6;

export interface VerdictOptions {
  unit?: DisplayUnit;
  /** Minimum absolute p50 change (in ms) before flagging. */
  minAbsMs?: number;
  /** Minimum relative p50 percent change before flagging (default: 15%). */
  minPercent?: number;
  /**
   * Optional per-pair p50 deltas (head - base) from alternating A/B rounds.
   * Tier 1 requires agreement on the sign across at least two pairs.
   */
  pairDeltasMs?: number[];
}

/**
 * Verdict rule driven by p50 (stable even at n=12..30), with optional
 * multi-pair consistency check. p95 is only flagged as a tail warning when
 * n >= 40 (matching bench/HARNESS.md).
 */
export const compareTuples = (
  name: string,
  base: TimingTuple,
  head: TimingTuple,
  opts: VerdictOptions = {},
): ComparisonRow => {
  const unit: DisplayUnit = opts.unit ?? "ms";
  const minAbsMs = opts.minAbsMs ?? (unit === "us" ? 0.005 : minBrowserDeltaMs);
  const minPercent = opts.minPercent ?? minChangePercent;

  const invalid = !base[3] || !head[3];
  const p50DeltaMs = invalid ? 0 : round4(head[0] - base[0]);
  const p50DeltaPercent =
    !invalid && base[0] > 0 ? round2(((head[0] - base[0]) / base[0]) * 100) : 0;
  const p95DeltaMs = invalid ? 0 : round4(head[1] - base[1]);
  const p95DeltaPercent =
    !invalid && base[1] > 0 ? round2(((head[1] - base[1]) / base[1]) * 100) : 0;

  const pairs = opts.pairDeltasMs;
  const allSlower = !pairs || (pairs.length >= 2 && pairs.every((d) => d > 0));
  const allFaster = !pairs || (pairs.length >= 2 && pairs.every((d) => d < 0));

  const slowdown = p50DeltaMs >= minAbsMs && p50DeltaPercent > minPercent;

  const regression = slowdown && allSlower;
  const improved =
    allFaster && -p50DeltaMs >= minAbsMs && -p50DeltaPercent > minPercent;

  const enoughForP95 = Math.min(base[3], head[3]) >= 40;
  const tailWarning =
    enoughForP95 &&
    p95DeltaMs >= Math.max(minAbsMs, 0.2) &&
    (p95DeltaMs > 2 || p95DeltaPercent > 10);

  return {
    name,
    unit,
    base,
    head,
    p50DeltaMs,
    p50DeltaPercent,
    p95DeltaMs,
    p95DeltaPercent,
    invalid,
    investigate: slowdown && !allSlower,
    regression,
    improved,
    tailWarning,
  };
};

export interface SessionPair {
  baseMs: number;
  headMs: number;
}

// Each new profile is an independent run. Repeated keystrokes in one
// profile improve its median but do not add independent session pairs.
export const browserComparison = (
  name: string,
  base: TimingTuple,
  head: TimingTuple,
  sessionPairs: SessionPair[],
  complete: boolean,
): ComparisonRow => {
  const row = compareTuples(name, base, head);
  const direction = Math.sign(row.p50DeltaMs);
  // Sub-resolution differences, including floating-point residue, are ties.
  const deltas = sessionPairs.map(
    ({ baseMs, headMs }) => round2(headMs - baseMs) * direction,
  );
  const repeated = deltas.filter((delta, i) => {
    const baseMs = sessionPairs[i]!.baseMs;
    return (
      delta >= minBrowserDeltaMs && delta > (baseMs * minChangePercent) / 100
    );
  }).length;
  const confirmed =
    complete &&
    sessionPairs.length >= minBrowserPairs &&
    deltas.every((delta) => delta >= 0.2) &&
    repeated >= Math.ceil((sessionPairs.length * 2) / 3);
  return {
    ...row,
    sessionPairs,
    investigate: !confirmed && (row.regression || row.improved),
    regression: confirmed && row.regression,
    improved: confirmed && row.improved,
  };
};

export const formatValue = (ms: number, unit: DisplayUnit = "ms"): string => {
  if (unit === "us") return `${(ms * 1000).toFixed(1)} µs`;
  return `${ms.toFixed(2)} ms`;
};

export const formatPair = (
  tuple: TimingTuple,
  unit: DisplayUnit = "ms",
): string => {
  if (!tuple[3]) return "INVALID";
  if (unit === "us") {
    return `${(tuple[0] * 1000).toFixed(1)} / ${(tuple[1] * 1000).toFixed(1)} µs`;
  }
  return `${tuple[0].toFixed(2)} / ${tuple[1].toFixed(2)} ms`;
};

export const formatSignedDelta = (
  ms: number,
  unit: DisplayUnit = "ms",
): string => {
  const sign = ms > 0 ? "+" : "";
  if (unit === "us") return `${sign}${(ms * 1000).toFixed(1)} µs`;
  return `${sign}${ms.toFixed(2)} ms`;
};

export const formatSigned = (n: number, suffix = ""): string => {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}${suffix}`;
};

const pad = (s: string, width: number, right = false): string =>
  right ? s.padStart(width) : s.padEnd(width);

/** Render an aligned ASCII table for terminal output. */
export const formatTable = (
  headers: string[],
  rows: string[][],
  rightAlign: boolean[] = [],
): string => {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)),
  );
  const line = (cells: string[]) =>
    cells.map((c, i) => pad(c, widths[i]!, rightAlign[i])).join("  ");
  const sep = widths.map((w) => "-".repeat(w)).join("  ");
  return [line(headers), sep, ...rows.map(line)].join("\n");
};

export const verdict = (row: ComparisonRow) => {
  if (row.invalid) return "INVALID";
  const label = row.regression
    ? "REGRESS"
    : row.investigate
      ? "INVESTIGATE"
      : row.improved
        ? "FASTER"
        : "ok";
  return row.tailWarning ? label + " · p95!" : label;
};
