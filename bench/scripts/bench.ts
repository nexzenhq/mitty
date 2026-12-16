#!/usr/bin/env bun
// Tier 1: Fast, deterministic Bun microbenchmarks for Mitty's hot paths.
// Runs against the real production modules with an in-memory wxt/browser mock
// and a seeded ~18.3k history / 136 bookmark / 13.5k bang / saturated usage dataset.
//
// Usage:
//   bun run bench                              # single run (~1.5s)
//   bun run bench --base main                  # alternating A,B,B,A subprocess comparison (~7s)
//   bun run bench --base main --html out.html  # A/B comparison + dark-mode HTML visual report
//   bun run bench --filter palette             # sub-second filtered iteration
//   bun run bench --save [path]                # save baseline JSON (default bench/.local-baseline.json)
//   bun run bench --compare [path]             # compare against saved baseline JSON
//   bun run bench --build                      # run wxt build first for fresh bundle sizes
//   bun run bench --json                       # machine-readable JSON (includes `visual` payload)

import { plugin } from "bun";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { environment } from "./environment";
import { generateDataset, type SyntheticBookmark } from "./dataset";
import {
  formatKpiDelta,
  renderHtmlReport,
  rowsToReportScenarios,
  type ReportKpi,
  type ReportScenario,
  type UnifiedReportData,
} from "./report";
import {
  compareTuples,
  verdict,
  formatPair,
  formatSigned,
  formatSignedDelta,
  formatTable,
  formatValue,
  median,
  round2,
  summarize,
  type ComparisonRow,
  type DisplayUnit,
  type TimingTuple,
} from "./stats";

const ROOT = resolve(import.meta.dir, "../..");
const DEFAULT_BASELINE = join(ROOT, "bench/.local-baseline.json");

interface CliArgs {
  base: string | null;
  rounds: number;
  filter: string | null;
  save: string | null;
  compare: string | null;
  html: string | null;
  runs: number;
  warmup: number;
  json: boolean;
  build: boolean;
  noFail: boolean;
}

const parseArgs = (argv: string[]): CliArgs => {
  const args: CliArgs = {
    base: null,
    rounds: 3,
    filter: null,
    save: null,
    compare: null,
    html: null,
    runs: 30,
    warmup: 5,
    json: false,
    build: false,
    noFail: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--base" && argv[i + 1]) {
      args.base = argv[++i]!;
    } else if (a === "--rounds" && argv[i + 1]) {
      args.rounds = Math.max(1, Number(argv[++i]) || 2);
    } else if (a === "--filter" && argv[i + 1]) {
      args.filter = argv[++i]!.toLowerCase();
    } else if (a === "--save") {
      const next = argv[i + 1];
      args.save =
        next && !next.startsWith("--") ? argv[++i]! : DEFAULT_BASELINE;
    } else if (a === "--compare") {
      const next = argv[i + 1];
      args.compare =
        next && !next.startsWith("--") ? argv[++i]! : DEFAULT_BASELINE;
    } else if (a === "--html" && argv[i + 1]) {
      args.html = resolve(argv[++i]!);
    } else if (a === "--runs" && argv[i + 1]) {
      args.runs = Math.max(5, Number(argv[++i]) || 30);
    } else if (a === "--warmup" && argv[i + 1]) {
      args.warmup = Math.max(1, Number(argv[++i]) || 5);
    } else if (a === "--json") {
      args.json = true;
    } else if (a === "--build") {
      args.build = true;
    } else if (a === "--no-fail") {
      args.noFail = true;
    } else if (a === "--help" || a === "-h") {
      console.log(`Mitty fast Bun microbenchmarks (Tier 1)

Options:
  --base <ref>       Compare against git ref via alternating A,B,B,A subprocesses
  --rounds <n>       Number of A/B pairs for --base (default: 3 -> 6 runs)
  --filter <str>     Only run scenarios whose name/group includes <str>
  --runs <n>         Samples per scenario (default: 30)
  --warmup <n>       Warmup iterations before timing (default: 5)
  --save [path]      Save results JSON (default: bench/.local-baseline.json)
  --compare [path]   Compare against baseline JSON (default: bench/.local-baseline.json)
  --html <path>      Generate a dark-mode HTML visual report at <path>
  --build            Run \`bun run build\` first and report bundle sizes
  --json             Emit JSON report to stdout
  --no-fail          Exit 0 even when regressions are detected`);
      process.exit(0);
    }
  }
  return args;
};

interface BenchReport {
  environment: ReturnType<typeof environment>;
  samples: Record<string, number[]>;
  warnings?: string[];
  date: string;
  commit: string;
  dataset: {
    history: number;
    bookmarks: number;
    bangs: number;
    usageKeys: number;
    usageBytesKb: number;
  };
  heapDeltaMiB: number;
  units: Record<string, DisplayUnit>;
  results: Record<string, TimingTuple>;
  bundlesKb: Record<string, number> | null;
  visual?: UnifiedReportData;
}

const gitCommit = (ref = "HEAD", cwd = ROOT): string => {
  const proc = Bun.spawnSync(["git", "rev-parse", "--short", ref], { cwd });
  return proc.stdout.toString().trim() || "unknown";
};

const buildTier1Visual = (opts: {
  title: string;
  subtitle: string;
  baseLabel?: string;
  headLabel: string;
  headReport: BenchReport;
  baseReport?: BenchReport;
  compared?: ComparisonRow[];
}): UnifiedReportData => {
  const {
    title,
    subtitle,
    baseLabel,
    headLabel,
    headReport,
    baseReport,
    compared,
  } = opts;

  const scenarios: ReportScenario[] = compared
    ? rowsToReportScenarios(compared)
    : Object.entries(headReport.results).map(([name, tuple]) => ({
        name,
        unit: headReport.units[name] ?? "ms",
        head: tuple,
      }));

  const findTuple = (
    rep: BenchReport | undefined,
    key: string,
  ): TimingTuple | undefined => rep?.results[key];

  const kpis: ReportKpi[] = [];
  const ghHead = findTuple(headReport, 'query "github"');
  const ghBase = findTuple(baseReport, 'query "github"');
  if (ghHead) {
    const d = formatKpiDelta(ghBase?.[0], ghHead[0], "ms");
    kpis.push({
      label: 'Query "github" (p50)',
      value: formatValue(ghHead[0], "ms"),
      sub: d.sub,
      tone: d.tone,
    });
  }

  const typoHead = findTuple(headReport, "query (cold typo vocab)");
  const typoBase = findTuple(baseReport, "query (cold typo vocab)");
  if (typoHead) {
    const d = formatKpiDelta(typoBase?.[0], typoHead[0], "ms");
    kpis.push({
      label: "Cold Typo Vocab (p50)",
      value: formatValue(typoHead[0], "ms"),
      sub: d.sub,
      tone: d.tone,
    });
  }

  const bootHead = findTuple(headReport, "boot:snapshot+bangs");
  const bootBase = findTuple(baseReport, "boot:snapshot+bangs");
  if (bootHead) {
    const d = formatKpiDelta(bootBase?.[0], bootHead[0], "ms");
    kpis.push({
      label: "Worker Boot (p50)",
      value: formatValue(bootHead[0], "ms"),
      sub: d.sub,
      tone: d.tone,
    });
  }

  const bundles = headReport.bundlesKb;
  kpis.push({
    label: bundles ? "Extension Bundles" : "Index Heap Delta",
    value: bundles
      ? `${bundles["background.js"]} / ${bundles["overlay.js"]} kB`
      : `${headReport.heapDeltaMiB} MiB`,
    sub: bundles
      ? `bg / overlay · heap Δ ${headReport.heapDeltaMiB} MiB`
      : `${headReport.dataset.history} history · ${headReport.dataset.bangs} bangs`,
    tone: "neutral",
  });

  const regCount = compared ? compared.filter((r) => r.regression).length : 0;
  const impCount = compared ? compared.filter((r) => r.improved).length : 0;

  return {
    tier: "tier1",
    title,
    subtitle,
    baseLabel,
    headLabel,
    kpis,
    scenarios,
    notes: [
      ...(headReport.warnings ?? []),
      `Heap: ${baseReport ? baseReport.heapDeltaMiB + " → " : ""}${headReport.heapDeltaMiB} MiB · Packed usage: ${baseReport ? baseReport.dataset.usageBytesKb + " → " : ""}${headReport.dataset.usageBytesKb} kB`,
      `Dataset: ${headReport.dataset.history} history, ${headReport.dataset.bookmarks} bookmarks, ${headReport.dataset.bangs} bangs, ${headReport.dataset.usageKeys} usage keys (${headReport.dataset.usageBytesKb} kB)`,
      `${headReport.environment.cpu} · ${headReport.environment.os} · dataset ${headReport.environment.datasetHash.slice(0, 12)}`,
      `Runtime: Bun ${Bun.version} (JSC) · confirm V8/DOM wins with \`bun run bench:browser\``,
    ],
    summary: {
      regressions: regCount,
      improved: impCount,
      total: scenarios.length,
    },
  };
};

// ---- Alternating A/B subprocess orchestrator (`--base <ref>`) ----
const readBundleSizes = (): Record<string, number> | null => {
  const dir = join(ROOT, ".output/chrome-mv3");
  if (!existsSync(dir)) return null;
  const sizes: Record<string, number> = {};
  const walk = (base: string, rel = "") => {
    for (const entry of readdirSync(base)) {
      const full = join(base, entry);
      const nextRel = rel ? `${rel}/${entry}` : entry;
      const st = statSync(full);
      if (st.isDirectory()) walk(full, nextRel);
      else sizes[nextRel] = st.size;
    }
  };
  walk(dir);
  const totalBytes = Object.values(sizes).reduce((a, b) => a + b, 0);
  const pickKb = (file: string) =>
    file in sizes ? round2(sizes[file]! / 1000) : 0;
  return {
    "background.js": pickKb("background.js"),
    "overlay.js": pickKb("overlay.js"),
    "total (kB)": round2(totalBytes / 1000),
  };
};

const runBaseComparison = async (args: CliArgs): Promise<number> => {
  const baseRef = args.base!;
  const baseSha = gitCommit(baseRef);
  const headSha = gitCommit("HEAD");
  const tmpRoot = mkdtempSync(join(tmpdir(), "mitty-bench-ab-"));

  const cleanup = () => {
    try {
      rmSync(tmpRoot, { recursive: true, force: true });
    } catch {}
  };
  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    cleanup();
    process.exit(143);
  });

  try {
    const baseDir = join(tmpRoot, "base");
    const headDir = join(tmpRoot, "head");
    mkdirSync(baseDir, { recursive: true });
    mkdirSync(headDir, { recursive: true });

    const archive = Bun.spawnSync(["git", "archive", baseRef], {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (archive.exitCode !== 0) {
      throw new Error(
        `git archive ${baseRef} failed: ${archive.stderr.toString().trim()}`,
      );
    }
    const tar = Bun.spawnSync(["tar", "-xf", "-", "-C", baseDir], {
      stdin: archive.stdout,
      stderr: "pipe",
    });
    if (tar.exitCode !== 0) {
      throw new Error(`tar extract failed: ${tar.stderr.toString().trim()}`);
    }

    // Expose the same serializer in temporary checkouts predating the export.
    const usagePath = join(baseDir, "lib/background/usage.ts");
    const usageSource = await Bun.file(usagePath).text();
    if (!usageSource.includes("export function pack(")) {
      await Bun.write(
        usagePath,
        usageSource.replace(
          "function pack(u: Usage)",
          "export function pack(u: Usage = usage)",
        ),
      );
    }

    // Mirror WORKTREE into a sibling temp dir so both base and head run from
    // identical %TEMP% paths and symlinked node_modules (eliminates Windows
    // path/cwd/Defender asymmetry).
    for (const entry of [
      "lib",
      "entrypoints",
      "components",
      "package.json",
      "tsconfig.json",
    ]) {
      const src = join(ROOT, entry);
      if (existsSync(src)) {
        cpSync(src, join(headDir, entry), { recursive: true });
      }
    }

    const linkType = process.platform === "win32" ? "junction" : "dir";
    for (const dir of [baseDir, headDir]) {
      symlinkSync(
        join(ROOT, "node_modules"),
        join(dir, "node_modules"),
        linkType,
      );
      mkdirSync(join(dir, "bench"), { recursive: true });
      cpSync(join(ROOT, "bench/scripts"), join(dir, "bench/scripts"), {
        recursive: true,
      });
    }

    const childFlags = [
      "--json",
      "--runs",
      String(args.runs),
      "--warmup",
      String(args.warmup),
    ];
    if (args.filter) childFlags.push("--filter", args.filter);

    const runOne = (dir: string, label: string): BenchReport => {
      const proc = Bun.spawnSync(
        ["bun", "bench/scripts/bench.ts", ...childFlags],
        { cwd: dir, stdout: "pipe", stderr: "pipe" },
      );
      if (proc.exitCode !== 0) {
        throw new Error(
          `Bench subprocess (${label}) failed:\n${proc.stderr.toString()}\n${proc.stdout.toString()}`,
        );
      }
      return JSON.parse(proc.stdout.toString()) as BenchReport;
    };

    // Alternating schedule: A, B, B, A, A, B, ...
    const baseRuns: BenchReport[] = [];
    const headRuns: BenchReport[] = [];
    const started = performance.now();

    for (let r = 0; r < args.rounds; r++) {
      if (r % 2 === 0) {
        baseRuns.push(runOne(baseDir, `base:${baseRef}`));
        headRuns.push(runOne(headDir, "head:WORKTREE"));
      } else {
        headRuns.push(runOne(headDir, "head:WORKTREE"));
        baseRuns.push(runOne(baseDir, `base:${baseRef}`));
      }
    }
    const elapsedSec = ((performance.now() - started) / 1000).toFixed(2);

    const aggregateReports = (runs: BenchReport[]): BenchReport => {
      const first = runs[0]!;
      const results: Record<string, TimingTuple> = {};
      const samples: BenchReport["samples"] = {};
      for (const name of Object.keys(first.results)) {
        const pooled = runs.flatMap((run) => run.samples[name]!);
        samples[name] = pooled;
        results[name] = summarize(pooled, first.units[name] === "us" ? 4 : 2);
      }
      return {
        ...first,
        samples,
        heapDeltaMiB: round2(median(runs.map((r) => r.heapDeltaMiB))),
        results,
      };
    };

    const baseAgg = aggregateReports(baseRuns);
    const headAgg = aggregateReports(headRuns);
    baseAgg.commit = baseSha;
    headAgg.commit = headSha;
    if (args.build) headAgg.bundlesKb = readBundleSizes();
    const names = Object.keys(headAgg.results).filter(
      (n) => n in baseAgg.results,
    );

    const compared = names.map((name) => {
      const unit = headAgg.units[name] ?? "ms";
      const pairDeltasMs = baseRuns.map(
        (b, i) => headRuns[i]!.results[name]![0] - b.results[name]![0],
      );
      return compareTuples(
        name,
        baseAgg.results[name]!,
        headAgg.results[name]!,
        {
          unit,
          pairDeltasMs,
        },
      );
    });

    const baseLabel = `${baseRef} (${baseSha})`;
    const headLabel = `WORKTREE (${headSha})`;
    const visual = buildTier1Visual({
      title: `Tier-1 Bun Bench A/B: ${baseRef} vs WORKTREE`,
      subtitle: `${args.rounds * 2} alternating subprocesses (A, B, B, A) · ${args.runs} samples/run · ${elapsedSec}s`,
      baseLabel,
      headLabel,
      baseReport: baseAgg,
      headReport: headAgg,
      compared,
    });

    if (args.html) {
      mkdirSync(dirname(args.html), { recursive: true });
      await Bun.write(args.html, renderHtmlReport(visual));
    }

    if (args.save) {
      mkdirSync(dirname(args.save), { recursive: true });
      await Bun.write(
        args.save,
        JSON.stringify(
          { base: baseAgg, head: headAgg, compared, visual },
          null,
          2,
        ) + "\n",
      );
    }

    const regCount = compared.filter((r) => r.regression).length;
    const impCount = compared.filter((r) => r.improved).length;

    if (args.json) {
      console.log(
        JSON.stringify(
          { base: baseAgg, head: headAgg, compared, visual },
          null,
          2,
        ),
      );
    } else {
      console.log(
        `\nMitty Tier-1 Bench A/B: ${baseLabel} vs ${headLabel} · ${args.rounds * 2} alternating runs in ${elapsedSec}s\n`,
      );
      const rows = compared.map((r) => [
        r.name,
        formatPair(r.base, r.unit),
        formatPair(r.head, r.unit),
        formatSignedDelta(r.p50DeltaMs, r.unit),
        formatSigned(r.p50DeltaPercent, "%"),
        verdict(r),
      ]);
      console.log(
        formatTable(
          [
            "Scenario",
            `Base ${baseSha} (p50/p95)`,
            `Head ${headSha} (p50/p95)`,
            "p50 Δ",
            "p50 %",
            "Status",
          ],
          rows,
          [false, true, true, true, true, false],
        ),
      );
      console.log(
        `\nSummary: ${regCount} regression(s), ${impCount} faster, ${compared.filter((r) => r.investigate).length} to investigate, ${compared.filter((r) => r.tailWarning).length} p95 warning(s) across ${compared.length} scenarios.`,
      );
      if (headAgg.bundlesKb) {
        console.log(
          `Bundles (.output/chrome-mv3): background.js ${headAgg.bundlesKb["background.js"]} kB · overlay.js ${headAgg.bundlesKb["overlay.js"]} kB · total ${headAgg.bundlesKb["total (kB)"]} kB`,
        );
      }
      if (args.html) console.log(`Wrote HTML visual -> ${args.html}`);
      if (args.save) console.log(`Saved JSON -> ${args.save}`);
      console.log("");
    }

    return regCount > 0 && !args.noFail ? 1 : 0;
  } finally {
    cleanup();
  }
};

// Handle `--base <ref>` BEFORE registering browser mocks and running in-process.
const cliArgs = parseArgs(process.argv.slice(2));
if (cliArgs.build) {
  const res = Bun.spawnSync(["bun", "run", "build"], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "inherit",
  });
  if (res.exitCode !== 0) {
    console.error(res.stdout.toString());
    process.exit(res.exitCode);
  }
}

if (cliArgs.base) {
  process.exit(await runBaseComparison(cliArgs));
}

// ---- Single-process benchmark runner ----

interface MockBookmarkNode {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  dateLastUsed?: number;
  children?: MockBookmarkNode[];
}

const buildBookmarkTree = (
  bookmarks: SyntheticBookmark[],
): MockBookmarkNode[] => {
  let nextId = 10;
  const bar: MockBookmarkNode = {
    id: "1",
    parentId: "0",
    title: "Bookmarks bar",
    children: [],
  };
  const folders = new Map<string, MockBookmarkNode>();

  const ensureFolder = (segments: string[]): MockBookmarkNode => {
    let parent = bar;
    let key = "";
    for (const seg of segments) {
      key = key ? `${key}/${seg}` : seg;
      let node = folders.get(key);
      if (!node) {
        node = {
          id: String(nextId++),
          parentId: parent.id,
          title: seg,
          children: [],
        };
        folders.set(key, node);
        parent.children!.push(node);
      }
      parent = node;
    }
    return parent;
  };

  for (const b of bookmarks) {
    const folder = ensureFolder(b.folder);
    folder.children!.push({
      id: String(nextId++),
      parentId: folder.id,
      title: b.title,
      url: b.url,
      dateAdded: b.dateAdded,
      dateLastUsed: b.dateLastUsed,
    });
  }

  return [{ id: "0", title: "", children: [bar] }];
};

const dataset = generateDataset();
const localStore = new Map<string, unknown>([
  ["bangs", dataset.bangs],
  ["bangsFetchedAt", dataset.now],
  ["usage", dataset.saturatedUsage],
]);
const sessionStore = new Map<string, unknown>();
const syncStore = new Map<string, unknown>();

const makeStorageArea = (map: Map<string, unknown>) => ({
  async get(keys?: string | string[] | Record<string, unknown> | null) {
    if (keys == null) return Object.fromEntries(map.entries());
    if (typeof keys === "string") {
      return map.has(keys) ? { [keys]: map.get(keys) } : {};
    }
    if (Array.isArray(keys)) {
      const out: Record<string, unknown> = {};
      for (const k of keys) if (map.has(k)) out[k] = map.get(k);
      return out;
    }
    const out: Record<string, unknown> = {};
    for (const [k, def] of Object.entries(keys)) {
      out[k] = map.has(k) ? map.get(k) : def;
    }
    return out;
  },
  async set(items: Record<string, unknown>) {
    for (const [k, v] of Object.entries(items)) map.set(k, v);
  },
  async remove(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) map.delete(k);
  },
});

const noopEvent = () => ({
  addListener() {},
  removeListener() {},
});

const bookmarkTree = buildBookmarkTree(dataset.bookmarks);

const mockBrowser = {
  storage: {
    local: makeStorageArea(localStore),
    session: makeStorageArea(sessionStore),
    sync: makeStorageArea(syncStore),
    onChanged: noopEvent(),
  },
  history: {
    async search(opts: {
      text?: string;
      startTime?: number;
      maxResults?: number;
    }) {
      const start = opts.startTime ?? 0;
      const limit = opts.maxResults ?? 100;
      const text = (opts.text ?? "").toLowerCase();
      const filtered = dataset.history.filter(
        (h) =>
          h.lastVisitTime >= start &&
          (!text ||
            h.title.toLowerCase().includes(text) ||
            h.url.toLowerCase().includes(text)),
      );
      return filtered.slice(0, limit);
    },
    async deleteUrl() {},
    onVisited: noopEvent(),
    onVisitRemoved: noopEvent(),
  },
  bookmarks: {
    async getTree() {
      return bookmarkTree;
    },
    onCreated: noopEvent(),
    onRemoved: noopEvent(),
    onChanged: noopEvent(),
    onMoved: noopEvent(),
    onImportEnded: noopEvent(),
  },
  tabs: {
    async query() {
      return dataset.tabs;
    },
    onUpdated: noopEvent(),
  },
  topSites: {
    async get() {
      return dataset.history.slice(0, 8).map((h) => ({
        url: h.url,
        title: h.title,
      }));
    },
  },
  management: {
    async getAll() {
      return dataset.extensions;
    },
  },
  runtime: {
    getURL(path: string) {
      return `chrome-extension://mitty-bench/${path.replace(/^\//, "")}`;
    },
    onInstalled: noopEvent(),
  },
};

plugin({
  name: "mitty-bench-browser-mock",
  setup(build) {
    build.module("wxt/browser", () => ({
      exports: { browser: mockBrowser },
      loader: "object",
    }));
  },
});

const [
  ranking,
  historyMod,
  searchMod,
  usageMod,
  settingsMod,
  operatorsMod,
  calcMod,
  currencyMod,
  timeMod,
  colorMod,
  weatherMod,
] = await Promise.all([
  import("../../lib/background/ranking"),
  import("../../lib/background/history"),
  import("../../lib/background/search"),
  import("../../lib/background/usage"),
  import("../../lib/settings"),
  import("../../lib/background/operators"),
  import("../../lib/palette/calc"),
  import("../../lib/palette/currency"),
  import("../../lib/palette/time"),
  import("../../lib/palette/color"),
  import("../../lib/palette/weather"),
]);

interface BenchCase {
  name: string;
  group: string;
  unit?: DisplayUnit;
  /** Inner loop count for sub-millisecond cases so each sample takes ~0.5-2ms. */
  batch?: number;
  runs?: number;
  warmup?: number;
  fn: () => unknown | Promise<unknown>;
}

const timeCase = async (
  c: BenchCase,
  defaultRuns: number,
  defaultWarmup: number,
): Promise<number[]> => {
  const warmup = c.warmup ?? defaultWarmup;
  const runs = c.runs ?? defaultRuns;
  const batch = c.batch ?? 1;

  // Flush GC from previous case so allocations don't skew the next measurement.
  Bun.gc(true);

  for (let i = 0; i < warmup; i++) {
    for (let b = 0; b < batch; b++) await c.fn();
  }
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = Bun.nanoseconds();
    for (let b = 0; b < batch; b++) await c.fn();
    samples.push((Bun.nanoseconds() - t0) / 1e6 / batch);
  }
  return samples;
};

const assert = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(`Correctness assertion failed: ${msg}`);
};

const main = async () => {
  const args = cliArgs;

  // Measure relative heap delta across index + usage load.
  Bun.gc(true);
  const heapBefore = process.memoryUsage().heapUsed;
  await settingsMod.loadSettings();
  await usageMod.loadUsage();
  await historyMod.loadHistory();
  Bun.gc(true);
  const heapDeltaMiB = round2(
    Math.max(0, process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024),
  );

  // Pre-build serialized history snapshot + bangs JSON for the worker boot bench.
  const historySnapJson = JSON.stringify(
    dataset.history.map((h) => [
      h.url,
      h.title,
      h.visitCount,
      h.typedCount,
      h.lastVisitTime,
    ]),
  );
  const bangsSnapJson = JSON.stringify(dataset.bangs);

  // ---- Correctness guards (fail fast with exit 1 if ranking or add-ons break) ----
  const [resGihub, resSearchBangs, resExtensions, resBangsT3, resBangsYt] =
    await Promise.all([
      searchMod.query("gihub"),
      searchMod.query("searh bangs"),
      searchMod.query("extentions"),
      searchMod.scopedQuery("t3", "bangs"),
      searchMod.scopedQuery("yuotube", "bangs"),
    ]);

  assert(
    resGihub.some((i) => i.url?.includes("github.com")),
    '"gihub" must return a github.com result',
  );
  assert(
    resSearchBangs[0]?.title === "Search Bangs",
    `"searh bangs" must rank "Search Bangs" #1 (got "${resSearchBangs[0]?.title ?? "none"}")`,
  );
  assert(
    resExtensions.some((i) => i.title === "Extensions"),
    '"extentions" must include "Extensions"',
  );
  assert(
    resBangsT3[0]?.title === "!t3",
    `scoped bangs "t3" must rank "!t3" #1 (got "${resBangsT3[0]?.title ?? "none"}")`,
  );
  assert(
    resBangsYt.some((i) => i.sub === "YouTube"),
    'scoped bangs "yuotube" must match YouTube',
  );
  assert(
    calcMod.calculate("25% of 400", { units: true, remBase: 16 })?.answer ===
      "100",
    'calculate("25% of 400") must equal "100"',
  );
  assert(
    calcMod.calculate("10 km to miles", { units: true, remBase: 16 }) !== null,
    'calculate("10 km to miles") must resolve',
  );
  assert(
    timeMod.timeZoneQuery("3pm EST in BDT", dataset.now, "12", {}) !== null,
    'timeZoneQuery("3pm EST in BDT") must resolve',
  );
  assert(
    timeMod.dateQuery("100 days from now") !== null,
    'dateQuery("100 days from now") must resolve',
  );
  assert(
    colorMod.colorQuery("#ff9d52") !== null,
    'colorQuery("#ff9d52") must resolve',
  );
  assert(
    currencyMod.parseCurrency("100 usd to eur", { units: true }) !== null,
    'parseCurrency("100 usd to eur") must resolve',
  );

  const packed = usageMod.pack();
  assert(
    packed.items.length === dataset.saturatedUsage.items.length &&
      packed.picks.length === dataset.saturatedUsage.picks.length,
    "saturated usage did not round-trip",
  );
  const usageBytesKb = round2(
    new TextEncoder().encode(JSON.stringify(packed)).length / 1000,
  );
  assert(
    usageBytesKb < 250,
    `saturated usage store size regression (${usageBytesKb} kB >= 250 kB)`,
  );

  const sampleTitles = dataset.history.slice(0, 14).map((h) => h.title);
  const normalQueries = [
    "github",
    "react hooks",
    "a",
    "newta",
    "stackoverflwo",
    "searh bangs",
  ];
  const calcOpts = { units: true, remBase: 16, crypto: false };

  let coldQueryIdx = 0;
  let coldBangIdx = 0;
  const coldWords = Array.from({ length: 200 }, (_, i) => {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    return `gith${letters[i % 26]!}${letters[Math.floor(i / 26) % 26]!}`;
  });
  const coldBangWords = Array.from({ length: 200 }, (_, i) => {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    return `yout${letters[i % 26]!}${letters[Math.floor(i / 26) % 26]!}`;
  });

  const cases: BenchCase[] = [
    // ---- Worker boot & indexing ----
    {
      name: "boot:snapshot+bangs",
      group: "boot",
      runs: Math.min(args.runs, 8),
      warmup: 2,
      fn: () => {
        const rows = JSON.parse(historySnapJson) as [
          string,
          string,
          number,
          number,
          number,
        ][];
        const idx = new Map<string, unknown>();
        for (const [url, title, visits, typed, last] of rows) {
          idx.set(url, {
            url,
            title,
            visits,
            typed,
            last,
            f: ranking.textFields(title, url),
          });
        }
        const bangs = JSON.parse(bangsSnapJson) as [
          string,
          string,
          string,
          string,
          number,
        ][];
        const byTrig = new Map<string, unknown>();
        for (const [t, s, d, u, r] of bangs) {
          byTrig.set(t, { t, s, d, u, r });
        }
        return idx.size + byTrig.size;
      },
    },
    {
      name: "index:tokenize (18.3k)",
      group: "index",
      runs: Math.min(args.runs, 8),
      warmup: 2,
      fn: () => {
        for (const h of dataset.history) ranking.textFields(h.title, h.url);
      },
    },
    {
      name: "history:recent top-100",
      group: "history",
      unit: "us",
      batch: 10,
      fn: () => historyMod.recentHistory(100),
    },

    // ---- End-to-end root query() ----
    {
      name: 'query "github"',
      group: "query",
      fn: () => searchMod.query("github"),
    },
    {
      name: 'query "react hooks"',
      group: "query",
      fn: () => searchMod.query("react hooks"),
    },
    {
      name: 'query "a"',
      group: "query",
      fn: () => searchMod.query("a"),
    },
    {
      name: 'query "newta"',
      group: "query",
      fn: () => searchMod.query("newta"),
    },
    {
      name: 'query ">"',
      group: "query",
      unit: "us",
      batch: 50,
      fn: () => searchMod.query(">"),
    },
    {
      name: 'query ">set"',
      group: "query",
      unit: "us",
      batch: 50,
      fn: () => searchMod.query(">set"),
    },
    {
      name: 'query "gihub" (typo)',
      group: "query",
      fn: () => searchMod.query("gihub"),
    },
    {
      name: 'query "raect hooks" (typo)',
      group: "query",
      fn: () => searchMod.query("raect hooks"),
    },
    {
      name: 'query "searh bangs" (typo)',
      group: "query",
      fn: () => searchMod.query("searh bangs"),
    },
    {
      name: 'query "stackoverflwo" (typo)',
      group: "query",
      fn: () => searchMod.query("stackoverflwo"),
    },
    {
      name: 'query "qzxwv" (no-match)',
      group: "query",
      fn: () => searchMod.query("qzxwv"),
    },
    {
      name: "query (cold typo vocab)",
      group: "query",
      fn: () => {
        const w = coldWords[coldQueryIdx++ % coldWords.length]!;
        return searchMod.query(w);
      },
    },

    // ---- Scoped views ----
    {
      name: 'scoped:history "gihub"',
      group: "scoped",
      fn: () => searchMod.scopedQuery("gihub", "history"),
    },
    {
      name: 'scoped:history "react"',
      group: "scoped",
      fn: () => searchMod.scopedQuery("react", "history"),
    },
    {
      name: 'scoped:history "" (empty)',
      group: "scoped",
      unit: "us",
      batch: 10,
      fn: () => searchMod.scopedQuery("", "history"),
    },
    {
      name: 'scoped:bookmarks "bokmarks"',
      group: "scoped",
      unit: "us",
      batch: 40,
      fn: () => searchMod.scopedQuery("bokmarks", "bookmarks"),
    },
    {
      name: 'scoped:bangs "yuotube"',
      group: "scoped",
      fn: () => searchMod.scopedQuery("yuotube", "bangs"),
    },
    {
      name: 'scoped:bangs "t3"',
      group: "scoped",
      fn: () => searchMod.scopedQuery("t3", "bangs"),
    },
    {
      name: "scoped:bangs (cold typo)",
      group: "scoped",
      fn: () => {
        const w = coldBangWords[coldBangIdx++ % coldBangWords.length]!;
        return searchMod.scopedQuery(w, "bangs");
      },
    },

    // ---- Learned ranking (saturated: 500 items x 500 queries x 5 picks) ----
    {
      name: 'usage:queryPicks "github"',
      group: "usage",
      unit: "us",
      batch: 20,
      fn: () => usageMod.queryPicks("github", dataset.now),
    },
    {
      name: 'usage:queryPicks "gihub"',
      group: "usage",
      unit: "us",
      batch: 20,
      fn: () => usageMod.queryPicks("gihub", dataset.now),
    },
    {
      name: "usage:recordUse (saturated)",
      group: "usage",
      unit: "us",
      batch: 50,
      fn: () =>
        usageMod.recordUse("github", {
          kind: "history",
          title: dataset.history[0]!.title,
          url: dataset.history[0]!.url,
        }),
    },

    // ---- Palette local per-keystroke add-ons (batched -> µs/op) ----
    {
      name: "palette:normalReject (6x)",
      group: "palette",
      unit: "us",
      batch: 100,
      fn: () => {
        for (const q of normalQueries) {
          currencyMod.parseCurrency(q, calcOpts);
          calcMod.calculate(q, calcOpts);
          timeMod.timeZoneQuery(q, dataset.now, "12", {});
          timeMod.dateQuery(q);
          colorMod.colorQuery(q);
          weatherMod.weatherPlace(q);
        }
      },
    },
    {
      name: "palette:calcMath (3x)",
      group: "palette",
      unit: "us",
      batch: 50,
      fn: () => {
        calcMod.calculate("25% of 400", calcOpts);
        calcMod.calculate("(12 + 8) * 3.5", calcOpts);
        calcMod.calculate("square root of 625", calcOpts);
      },
    },
    {
      name: "palette:calcUnits (3x)",
      group: "palette",
      unit: "us",
      batch: 50,
      fn: () => {
        calcMod.calculate("10 km to miles", calcOpts);
        calcMod.calculate("72 f to c", calcOpts);
        calcMod.calculate("3 teaspoons in ml", calcOpts);
      },
    },
    {
      name: "palette:calcCurrency (2x)",
      group: "palette",
      unit: "us",
      batch: 100,
      fn: () => {
        currencyMod.parseCurrency("100 usd to eur", calcOpts);
        currencyMod.parseCurrency("$45 + €20 in bdt", calcOpts);
      },
    },
    {
      name: "palette:calcTime (3x)",
      group: "palette",
      unit: "us",
      batch: 50,
      fn: () => {
        timeMod.timeZoneQuery("3pm EST in BDT", dataset.now, "12", {});
        timeMod.timeZoneQuery("time in tokyo", dataset.now, "12", {});
        timeMod.timeZoneQuery(
          "2 hours after 9pm london in dhaka",
          dataset.now,
          "12",
          {},
        );
      },
    },
    {
      name: "palette:calcDate (2x)",
      group: "palette",
      unit: "us",
      batch: 100,
      fn: () => {
        timeMod.dateQuery("days until dec 25");
        timeMod.dateQuery("100 days from now");
      },
    },
    {
      name: "palette:calcColor (2x)",
      group: "palette",
      unit: "us",
      batch: 200,
      fn: () => {
        colorMod.colorQuery("#ff9d52");
        colorMod.colorQuery("rgb(255, 157, 82)");
      },
    },
    {
      name: "palette:matchRanges (14 rows)",
      group: "palette",
      unit: "us",
      batch: 50,
      fn: () => {
        for (const t of sampleTitles) {
          ranking.matchRanges(["github"], t);
          ranking.matchRanges(["stackoverflwo"], t);
        }
      },
    },
    {
      name: "palette:operators",
      group: "palette",
      unit: "us",
      batch: 100,
      fn: () => {
        const hosts = ["github.com", "react.dev", "stackoverflow.com"];
        operatorsMod.toneSpans("@week site:github.com filetype:ts react");
        operatorsMod.builderRows("site:github.com react", hosts);
        operatorsMod.operatorHints("@w", hosts);
      },
    },
  ];

  const selected = args.filter
    ? cases.filter(
        (c) =>
          c.name.toLowerCase().includes(args.filter!) ||
          c.group.toLowerCase().includes(args.filter!),
      )
    : cases;

  if (!selected.length) {
    console.error(`No benchmarks matched filter "${args.filter}".`);
    process.exit(1);
  }

  const results: Record<string, TimingTuple> = {};
  const samples: BenchReport["samples"] = {};
  const units: Record<string, DisplayUnit> = {};
  const started = performance.now();
  for (const c of selected) {
    units[c.name] = c.unit ?? "ms";
    const values = await timeCase(c, args.runs, args.warmup);
    samples[c.name] = values;
    results[c.name] = summarize(values, c.unit === "us" ? 4 : 2);
  }
  const elapsedMs = round2(performance.now() - started);

  const report: BenchReport = {
    date: new Date().toISOString(),
    commit: gitCommit(),
    samples,
    environment: environment(dataset),
    dataset: {
      history: dataset.history.length,
      bookmarks: dataset.bookmarks.length,
      bangs: dataset.bangs.length,
      usageKeys: dataset.saturatedUsage.keys.length,
      usageBytesKb,
    },
    heapDeltaMiB,
    units,
    results,
    bundlesKb: args.build ? readBundleSizes() : null,
  };

  let compared: ComparisonRow[] | undefined;
  let baseReport: BenchReport | undefined;

  if (args.compare) {
    if (!existsSync(args.compare)) {
      console.error(
        `Baseline not found at ${args.compare}. Run with --save first.`,
      );
      process.exit(1);
    }
    baseReport = JSON.parse(await Bun.file(args.compare).text()) as BenchReport;
    if (!baseReport.results)
      throw new Error("Expected a single Tier 1 baseline from --save.");
    const warnings: string[] = [];
    const added = Object.keys(results).filter(
      (n) => !(n in baseReport!.results),
    );
    const missing = Object.keys(baseReport.results).filter(
      (n) => !(n in results),
    );
    if (added.length) warnings.push("No baseline for " + added.join(", "));
    if (missing.length && !args.filter)
      warnings.push("Missing from current run: " + missing.join(", "));
    if (
      JSON.stringify(baseReport.environment) !==
      JSON.stringify(report.environment)
    )
      warnings.push("Benchmark environment or dataset differs or is unknown.");
    report.warnings = warnings;
    for (const warning of warnings) console.warn("Warning: " + warning);
    compared = Object.entries(results)
      .filter(([name]) => name in baseReport!.results)
      .map(([name, head]) =>
        compareTuples(name, baseReport!.results[name]!, head, {
          unit: units[name] ?? "ms",
        }),
      );
  }

  if (compared?.some((row) => row.invalid))
    throw new Error("Invalid baseline: missing timing samples.");
  if (compared && !compared.length)
    throw new Error("No matching baseline scenarios.");
  report.visual = buildTier1Visual({
    title: baseReport
      ? `Tier-1 Bun Bench: ${baseReport.commit} vs ${report.commit}`
      : `Tier-1 Bun Bench (${report.commit})`,
    subtitle: `${selected.length} scenarios in ${(elapsedMs / 1000).toFixed(2)}s · n = ${args.runs}`,
    baseLabel: baseReport ? `Base (${baseReport.commit})` : undefined,
    headLabel: `Head (${report.commit})`,
    baseReport,
    headReport: report,
    compared,
  });

  if (args.save) {
    mkdirSync(dirname(args.save), { recursive: true });
    await Bun.write(args.save, JSON.stringify(report, null, 2) + "\n");
  }
  if (args.html) {
    mkdirSync(dirname(args.html), { recursive: true });
    await Bun.write(args.html, renderHtmlReport(report.visual));
  }

  const regCount = compared ? compared.filter((r) => r.regression).length : 0;

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(regCount > 0 && !args.noFail ? 1 : 0);
  }

  console.log(
    `\nMitty Tier-1 Bench (${report.commit}) · ${selected.length} scenarios in ${(elapsedMs / 1000).toFixed(2)}s · heap Δ ${heapDeltaMiB} MiB`,
  );
  console.log(
    `Dataset: ${report.dataset.history} history, ${report.dataset.bookmarks} bookmarks, ${report.dataset.bangs} bangs, ${report.dataset.usageKeys} usage keys (${usageBytesKb} kB)\n`,
  );

  if (compared && baseReport) {
    const rows = compared.map((r) => [
      r.name,
      formatPair(r.base, r.unit),
      formatPair(r.head, r.unit),
      formatSignedDelta(r.p50DeltaMs, r.unit),
      formatSigned(r.p50DeltaPercent, "%"),
      verdict(r),
    ]);
    console.log(
      formatTable(
        [
          "Scenario",
          `Base ${baseReport.commit} (p50/p95)`,
          `Head ${report.commit} (p50/p95)`,
          "p50 Δ",
          "p50 %",
          "Status",
        ],
        rows,
        [false, true, true, true, true, false],
      ),
    );
    const impCount = compared.filter((r) => r.improved).length;
    console.log(
      `\nSummary: ${regCount} regression(s), ${impCount} faster, ${compared.filter((r) => r.investigate).length} to investigate, ${compared.filter((r) => r.tailWarning).length} p95 warning(s) across ${compared.length} scenarios.`,
    );
  } else {
    const rows = Object.entries(results).map(([name, [p50, p95, max, n]]) => {
      const u = units[name] ?? "ms";
      return [
        name,
        formatValue(p50, u),
        formatValue(p95, u),
        formatValue(max, u),
        String(n),
      ];
    });
    console.log(
      formatTable(["Scenario", "p50", "p95", "max", "n"], rows, [
        false,
        true,
        true,
        true,
        true,
      ]),
    );
  }

  if (report.bundlesKb) {
    console.log(
      `\nBundles (.output/chrome-mv3): background.js ${report.bundlesKb["background.js"]} kB · overlay.js ${report.bundlesKb["overlay.js"]} kB · total ${report.bundlesKb["total (kB)"]} kB`,
    );
  }
  if (args.save) console.log(`Saved baseline -> ${args.save}`);
  if (args.html) console.log(`Wrote HTML visual -> ${args.html}`);
  console.log("");

  process.exit(regCount > 0 && !args.noFail ? 1 : 0);
};

await main();
