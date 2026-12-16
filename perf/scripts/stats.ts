// Shared statistics, PRNG, regression detection, and table formatting for
// both the Bun microbenchmarks and the Playwright browser harness.

/** [p50, p95, max, n] in milliseconds, rounded to 2 decimal places. */
export type TimingTuple = [p50: number, p95: number, max: number, n: number];

export interface ComparisonRow {
  name: string;
  base: TimingTuple;
  head: TimingTuple;
  p50DeltaMs: number;
  p95DeltaMs: number;
  p95DeltaPercent: number;
  regression: boolean;
  improved: boolean;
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

/** Median (averaging the middle two when n is even). */
export const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Nearest-rank percentile (matches perf/HARNESS.md: ceil(p * n) - 1). */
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
export const summarize = (samples: number[]): TimingTuple => {
  if (!samples.length) return [0, 0, 0, 0];
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  const p50 =
    n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const p95 = sorted[Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1))]!;
  const max = sorted[n - 1]!;
  return [round2(p50), round2(p95), round2(max), n];
};

/**
 * Regression rule from perf/HARNESS.md:
 * p95 delta > 2 ms OR > 10%, ignoring deltas below 0.2 ms (timer resolution).
 */
export const isRegression = (baseP95: number, headP95: number): boolean => {
  const delta = headP95 - baseP95;
  if (delta < 0.2) return false;
  if (delta > 2) return true;
  if (baseP95 <= 0) return delta > 0.2;
  return (delta / baseP95) * 100 > 10;
};

export const isImprovement = (baseP95: number, headP95: number): boolean => {
  const delta = baseP95 - headP95;
  if (delta < 0.2) return false;
  if (delta > 2) return true;
  if (baseP95 <= 0) return false;
  return (delta / baseP95) * 100 > 10;
};

export const compareTuples = (
  name: string,
  base: TimingTuple,
  head: TimingTuple,
): ComparisonRow => {
  const p50DeltaMs = round2(head[0] - base[0]);
  const p95DeltaMs = round2(head[1] - base[1]);
  const p95DeltaPercent =
    base[1] > 0 ? round2(((head[1] - base[1]) / base[1]) * 100) : 0;
  return {
    name,
    base,
    head,
    p50DeltaMs,
    p95DeltaMs,
    p95DeltaPercent,
    regression: isRegression(base[1], head[1]),
    improved: isImprovement(base[1], head[1]),
  };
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

export const formatSigned = (n: number, suffix = ""): string => {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}${suffix}`;
};
