#!/usr/bin/env bun
// Generates a self-contained dark-mode HTML visual report (KPI cards + paired
// horizontal median & p95 latency bar charts) from Tier-1 (Bun bench) or
// Tier-2 (Playwright browser) JSON reports.
//
// Usage:
//   bun bench/scripts/report.ts <report.json> [out.html]
//   (or pass `--html <out.html>` directly to `bun run bench` or `bun run bench:browser`)

import { resolve } from "node:path";
import {
  formatSigned,
  formatSignedDelta,
  formatValue,
  type ComparisonRow,
  type DisplayUnit,
  type TimingTuple,
} from "./stats";

export interface ReportKpi {
  label: string;
  value: string;
  sub: string;
  tone: "good" | "bad" | "neutral";
}

export interface ReportScenario {
  name: string;
  unit: DisplayUnit;
  base?: TimingTuple;
  head: TimingTuple;
  p50DeltaPercent?: number;
  p50DeltaMs?: number;
  p95DeltaPercent?: number;
  p95DeltaMs?: number;
  investigate?: boolean;
  regression?: boolean;
  improved?: boolean;
  tailWarning?: boolean;
  failures?: number;
}

export interface UnifiedReportData {
  tier: "tier1" | "tier2";
  title: string;
  subtitle: string;
  baseLabel?: string;
  headLabel: string;
  kpis: ReportKpi[];
  scenarios: ReportScenario[];
  notes?: string[];
  summary: {
    regressions: number;
    improved: number;
    total: number;
    correctness?: string;
  };
}

const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const barColorHead = (s: ReportScenario): string => {
  if (s.investigate || s.tailWarning) return "var(--r-gold)";
  if (s.regression) return "#f87171";
  return "#34d399";
};

const renderBarSection = (opts: {
  title: string;
  subtitle: string;
  rows: ReportScenario[];
  mode: "p50" | "p95";
  baseLabel?: string;
  headLabel: string;
}): string => {
  const { title, subtitle, rows, mode, baseLabel, headLabel } = opts;
  if (!rows.length) return "";
  const idx = mode === "p50" ? 0 : 1;
  const maxVal = Math.max(
    0.0001,
    ...rows.flatMap((r) => [r.head[idx], r.base ? r.base[idx] : 0]),
  );
  const isAB = Boolean(baseLabel && rows.some((r) => r.base));

  const legendHtml = isAB
    ? `<div class="legend">
        <span class="leg-item"><span class="swatch base"></span>${esc(baseLabel!)}</span>
        <span class="leg-item"><span class="swatch head"></span>${esc(headLabel)}</span>
        <span class="leg-item"><span class="swatch reg"></span>regression</span>
      </div>`
    : `<div class="legend">
        <span class="leg-item"><span class="swatch head"></span>${esc(headLabel)}</span>
      </div>`;

  const rowsHtml = rows
    .map((r) => {
      const headVal = r.head[idx];
      const baseVal = r.base ? r.base[idx] : null;
      const headPct = Math.max(1.5, (headVal / maxVal) * 100);
      const basePct =
        baseVal !== null ? Math.max(1.5, (baseVal / maxVal) * 100) : 0;
      const badge =
        mode === "p50" && r.investigate
          ? '<span class="pill warn">INVESTIGATE</span>'
          : mode === "p50" && r.regression
            ? `<span class="pill reg">REGRESS</span>`
            : mode === "p50" && r.improved
              ? `<span class="pill ok">FASTER</span>`
              : mode === "p95" && r.tailWarning
                ? `<span class="pill warn">TAIL</span>`
                : "";

      if (isAB && baseVal !== null) {
        const delta = mode === "p50" ? r.p50DeltaPercent : r.p95DeltaPercent;
        const deltaText =
          delta !== undefined && Math.abs(delta) >= 0.5
            ? `<span class="delta ${r.regression && mode === "p50" ? "bad" : r.improved && mode === "p50" ? "good" : ""}">${esc(formatSigned(delta, "%"))}</span>`
            : "";
        return `<div class="bar-row">
          <div class="bar-label" title="${esc(r.name)}">${esc(r.name)} ${badge} ${mode === "p95" ? "n=" + r.base?.[3] + "/" + r.head[3] : ""}</div>
          <div class="bar-tracks">
            <div class="track"><div class="fill base" style="width:${basePct.toFixed(1)}%"></div></div>
            <div class="track"><div class="fill" style="width:${headPct.toFixed(1)}%;background:${barColorHead(r)}"></div></div>
          </div>
          <div class="bar-vals">
            <div class="val-base">${esc(formatValue(baseVal, r.unit))}</div>
            <div class="val-head">${esc(formatValue(headVal, r.unit))} ${deltaText}</div>
          </div>
        </div>`;
      }

      return `<div class="bar-row single">
        <div class="bar-label" title="${esc(r.name)}">${esc(r.name)}</div>
        <div class="bar-tracks">
          <div class="track"><div class="fill" style="width:${headPct.toFixed(1)}%;background:#34d399"></div></div>
        </div>
        <div class="bar-vals">
          <div class="val-head">${esc(formatValue(headVal, r.unit))}</div>
        </div>
      </div>`;
    })
    .join("\n");

  return `<section class="card">
    <div class="card-head">
      <h2>${esc(title)}</h2>
      <span class="card-sub">${esc(subtitle)}</span>
    </div>
    ${legendHtml}
    <div class="bars">${rowsHtml}</div>
  </section>`;
};

/** Render a standalone dark-mode HTML visual dashboard for any Tier-1 or Tier-2 report. */
export const renderHtmlReport = (data: UnifiedReportData): string => {
  const valid = data.scenarios.filter(
    (r) => r.head[3] && (!r.base || r.base[3]),
  );
  const invalid = data.scenarios.length - valid.length;
  const warnings = valid.filter((r) => r.investigate || r.tailWarning).length;
  const msRows = valid.filter((s) => s.unit === "ms");
  const usRows = valid.filter((s) => s.unit === "us");

  // Top tail rows: show top 10 highest p95 ms scenarios (plus any flagged tail warnings).
  const tailRows = [...msRows]
    .sort(
      (a, b) =>
        Math.max(b.head[1], b.base?.[1] ?? 0) -
        Math.max(a.head[1], a.base?.[1] ?? 0),
    )
    .filter((r, i) => i < 10 || r.tailWarning);

  const tailNote = "Nearest rank · informational below 40 samples per side";
  const kpiHtml = data.kpis
    .map(
      (k) => `<div class="kpi">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-val ${k.tone}">${esc(k.value)}</div>
        <div class="kpi-sub">${esc(k.sub)}</div>
      </div>`,
    )
    .join("\n");

  const notesHtml = data.notes?.length
    ? `<div class="notes">${data.notes.map((n) => `<span>${esc(n)}</span>`).join("")}</div>`
    : "";

  const statusTone =
    invalid || data.summary.regressions ? "bad" : warnings ? "warn" : "good";
  const statusText = invalid
    ? `${invalid} invalid scenario(s)`
    : warnings
      ? `${data.summary.regressions} regression(s) · ${warnings} to investigate`
      : data.summary.regressions > 0
        ? `${data.summary.regressions} regression(s)`
        : data.summary.improved > 0
          ? `0 regressions · ${data.summary.improved} faster`
          : "0 regressions";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(data.title)}</title>
<style>
  :root {
    --r-card: var(--card, #11161d);
    --r-border: var(--border, #1f2733);
    --r-track: var(--secondary, #1b222c);
    --r-text: var(--foreground, #e6edf3);
    --r-muted: var(--muted-foreground, #8b949e);
    --r-gold: var(--warning, #eab308);
    --r-green: var(--success, #34d399);
    --r-red: var(--destructive, #f87171);
    --r-radius: var(--radius, 10px);
    --r-sans: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    --r-mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    color: var(--r-text);
    font: 13px/1.45 var(--r-sans);
  }
  .wrap { width: 100%; display: flex; flex-direction: column; gap: 12px; }
  .header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  .header h1 { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
  .header-meta { color: var(--r-muted); font-size: 12px; display: flex; gap: 10px; align-items: center; }
  .status-badge {
    font: 600 11px/1 var(--r-mono);
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--r-border);
  }
  .status-badge.warn { color: var(--r-gold); }
  .status-badge.good { color: var(--r-green); background: color-mix(in srgb, var(--r-green) 12%, transparent); border-color: color-mix(in srgb, var(--r-green) 35%, transparent); }
  .status-badge.bad { color: var(--r-red); background: color-mix(in srgb, var(--r-red) 12%, transparent); border-color: color-mix(in srgb, var(--r-red) 35%, transparent); }
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  @media (max-width: 640px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .kpi {
    background: var(--r-card);
    border: 1px solid var(--r-border);
    border-radius: var(--r-radius);
    padding: 14px 16px;
  }
  .kpi-label { color: var(--r-muted); font-size: 11.5px; margin-bottom: 6px; }
  .kpi-val {
    font: 700 22px/1.1 var(--r-mono);
    margin-bottom: 6px;
  }
  .kpi-val.good { color: var(--r-green); }
  .kpi-val.bad { color: var(--r-red); }
  .kpi-val.neutral { color: var(--r-text); }
  .kpi-sub { color: var(--r-muted); font-size: 11px; }
  .card {
    background: var(--r-card);
    border: 1px solid var(--r-border);
    border-radius: var(--r-radius);
    padding: 16px;
  }
  .card-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 10px; flex-wrap: wrap; }
  .card-head h2 { margin: 0; font-size: 14px; font-weight: 600; }
  .card-sub { color: var(--r-muted); font-size: 11.5px; }
  .legend { display: flex; gap: 16px; margin-bottom: 12px; font-size: 11.5px; color: var(--r-muted); }
  .leg-item { display: inline-flex; align-items: center; gap: 6px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .swatch.base { background: var(--r-gold); }
  .swatch.head { background: var(--r-green); }
  .swatch.reg { background: var(--r-red); }
  .bars { display: flex; flex-direction: column; gap: 10px; }
  .bar-row {
    display: grid;
    grid-template-columns: minmax(140px, 210px) minmax(0, 1fr) 130px;
    align-items: center;
    gap: 12px;
  }
  .bar-label {
    text-align: right;
    color: var(--r-text);
    opacity: 0.9;
    font: 11.5px/1.3 var(--r-mono);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar-tracks { display: flex; flex-direction: column; gap: 4px; }
  .track { height: 8px; border-radius: 4px; background: var(--r-track); overflow: hidden; }
  .fill { height: 100%; border-radius: 4px; }
  .fill.base { background: var(--r-gold); }
  .bar-vals {
    font: 11.5px/1.35 var(--r-mono);
    text-align: right;
    white-space: nowrap;
  }
  .val-base { color: var(--r-muted); }
  .val-head { color: var(--r-text); font-weight: 600; }
  .delta { font-size: 10.5px; margin-left: 4px; color: var(--r-muted); font-weight: 500; }
  .delta.good { color: var(--r-green); }
  .delta.bad { color: var(--r-red); }
  .pill {
    display: inline-block;
    font: 700 9px/1 var(--r-mono);
    padding: 2px 5px;
    border-radius: 4px;
    margin-left: 4px;
    vertical-align: middle;
  }
  .pill.reg { color: var(--r-red); background: color-mix(in srgb, var(--r-red) 16%, transparent); }
  .pill.ok { color: var(--r-green); background: color-mix(in srgb, var(--r-green) 14%, transparent); }
  .pill.warn { color: var(--r-gold); background: color-mix(in srgb, var(--r-gold) 15%, transparent); }
  .notes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    color: var(--r-muted);
    font-size: 11.5px;
    padding: 2px;
  }
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div>
      <h1>${esc(data.title)}</h1>
      <div class="header-meta">${esc(data.subtitle)}</div>
    </div>
    <span class="status-badge ${statusTone}">${esc(statusText)}</span>
  </div>
  <div class="kpis">${kpiHtml}</div>
  ${renderBarSection({
    title: "Median Latency (ms, lower is better)",
    subtitle: `${msRows.length} scenarios · verdict driven by p50`,
    rows: msRows,
    mode: "p50",
    baseLabel: data.baseLabel,
    headLabel: data.headLabel,
  })}
  ${renderBarSection({
    title: "Sub-millisecond Micro-Operations (µs/op, lower is better)",
    subtitle: `${usRows.length} batched scenarios`,
    rows: usRows,
    mode: "p50",
    baseLabel: data.baseLabel,
    headLabel: data.headLabel,
  })}
  ${renderBarSection({
    title: "Tail Latency (p95, ms)",
    subtitle: tailNote,
    rows: tailRows,
    mode: "p95",
    baseLabel: data.baseLabel,
    headLabel: data.headLabel,
  })}
  ${renderBarSection({ title: "Tail warnings (µs/op)", subtitle: tailNote, rows: usRows.filter((r) => r.tailWarning), mode: "p95", baseLabel: data.baseLabel, headLabel: data.headLabel })}
  ${notesHtml}
</div>
</body>
</html>`;
};

/** Helper to turn ComparisonRows into ReportScenarios. */
export const rowsToReportScenarios = (
  rows: ComparisonRow[],
): ReportScenario[] =>
  rows.map((r) => ({
    name: r.name,
    unit: r.unit,
    base: r.base,
    head: r.head,
    p50DeltaMs: r.p50DeltaMs,
    p50DeltaPercent: r.p50DeltaPercent,
    p95DeltaMs: r.p95DeltaMs,
    p95DeltaPercent: r.p95DeltaPercent,
    regression: r.regression,
    improved: r.improved,
    investigate: r.investigate,
    tailWarning: r.tailWarning,
  }));

/** Helper for KPI delta subtext. */
export const formatKpiDelta = (
  baseMs: number | undefined,
  headMs: number,
  unit: DisplayUnit = "ms",
): { sub: string; tone: "good" | "bad" | "neutral" } => {
  if (baseMs === undefined || baseMs <= 0) {
    return { sub: "single-build baseline", tone: "neutral" };
  }
  const pct = ((headMs - baseMs) / baseMs) * 100;
  const delta = headMs - baseMs;
  const tone =
    delta < -0.05 && pct < -5
      ? "good"
      : delta > 0.2 && pct > 10
        ? "bad"
        : "neutral";
  return {
    sub: `${formatSigned(pct, "%")} (${formatSignedDelta(delta, unit)}) vs ${formatValue(baseMs, unit)}`,
    tone,
  };
};

// Standalone CLI: `bun bench/scripts/report.ts <report.json> [out.html]`
if (import.meta.main) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error(
      "Usage: bun bench/scripts/report.ts <report.json> [out.html]",
    );
    process.exit(1);
  }
  const raw = JSON.parse(await Bun.file(resolve(inputPath)).text()) as {
    visual?: UnifiedReportData;
  };
  if (!raw.visual) {
    console.error(
      `No "visual" payload found in ${inputPath}. Regenerate the JSON report with the latest bench/browser script.`,
    );
    process.exit(1);
  }
  const html = renderHtmlReport(raw.visual);
  const outPath = process.argv[3]
    ? resolve(process.argv[3])
    : resolve(inputPath.replace(/\.json$/i, ".html"));
  await Bun.write(outPath, html);
  console.log(`Wrote HTML visual -> ${outPath}`);
}
