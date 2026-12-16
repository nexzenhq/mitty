#!/usr/bin/env bun
// Tier 1: Fast, deterministic Bun microbenchmarks for Mitty's hot paths.
// Runs against the real production modules with an in-memory wxt/browser mock
// and a seeded ~18.3k history / 136 bookmark / 13.5k bang / saturated usage dataset.
//
// Usage:
//   bun run bench                       # run full suite
//   bun run bench --filter ranking      # run matching benchmarks only
//   bun run bench --save [path]         # save baseline JSON (default perf/.local-baseline.json)
//   bun run bench --compare [path]      # compare against saved baseline
//   bun run bench --runs 40             # override sample count per scenario
//   bun run bench --build               # run wxt build first to include fresh bundle sizes
//   bun run bench --json                # print JSON output

import { plugin } from "bun";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { generateDataset, type SyntheticBookmark } from "./dataset";
import {
  compareTuples,
  formatSigned,
  formatTable,
  round2,
  summarize,
  type TimingTuple,
} from "./stats";

const ROOT = resolve(import.meta.dir, "../..");
const DEFAULT_BASELINE = join(ROOT, "perf/.local-baseline.json");

interface CliArgs {
  filter: string | null;
  save: string | null;
  compare: string | null;
  runs: number;
  warmup: number;
  json: boolean;
  build: boolean;
}

const parseArgs = (argv: string[]): CliArgs => {
  const args: CliArgs = {
    filter: null,
    save: null,
    compare: null,
    runs: 30,
    warmup: 5,
    json: false,
    build: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--filter" && argv[i + 1]) {
      args.filter = argv[++i]!.toLowerCase();
    } else if (a === "--save") {
      const next = argv[i + 1];
      args.save =
        next && !next.startsWith("--") ? argv[++i]! : DEFAULT_BASELINE;
    } else if (a === "--compare") {
      const next = argv[i + 1];
      args.compare =
        next && !next.startsWith("--") ? argv[++i]! : DEFAULT_BASELINE;
    } else if (a === "--runs" && argv[i + 1]) {
      args.runs = Math.max(5, Number(argv[++i]) || 30);
    } else if (a === "--warmup" && argv[i + 1]) {
      args.warmup = Math.max(1, Number(argv[++i]) || 5);
    } else if (a === "--json") {
      args.json = true;
    } else if (a === "--build") {
      args.build = true;
    } else if (a === "--help" || a === "-h") {
      console.log(`Mitty fast Bun microbenchmarks (Tier 1)

Options:
  --filter <str>     Only run scenarios whose name includes <str>
  --runs <n>         Samples per scenario (default: 30)
  --warmup <n>       Warmup iterations before timing (default: 5)
  --save [path]      Save results JSON (default: perf/.local-baseline.json)
  --compare [path]   Compare against baseline JSON (default: perf/.local-baseline.json)
  --build            Run \`bun run build\` first and report bundle sizes
  --json             Emit JSON report to stdout`);
      process.exit(0);
    }
  }
  return args;
};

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

// Build dataset and register an in-memory wxt/browser mock BEFORE importing
// any background/palette modules.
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

// Now import the real Mitty modules against the mock browser.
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
  runs?: number;
  warmup?: number;
  fn: () => unknown | Promise<unknown>;
}

const timeCase = async (
  c: BenchCase,
  defaultRuns: number,
  defaultWarmup: number,
): Promise<TimingTuple> => {
  const warmup = c.warmup ?? defaultWarmup;
  const runs = c.runs ?? defaultRuns;
  for (let i = 0; i < warmup; i++) await c.fn();
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = Bun.nanoseconds();
    await c.fn();
    samples.push((Bun.nanoseconds() - t0) / 1e6);
  }
  return summarize(samples);
};

const assert = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(`Correctness assertion failed: ${msg}`);
};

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

interface BenchReport {
  date: string;
  commit: string;
  dataset: {
    history: number;
    bookmarks: number;
    bangs: number;
    usageKeys: number;
    usageBytesKb: number;
  };
  results: Record<string, TimingTuple>;
  bundlesKb: Record<string, number> | null;
}

const gitHead = (): string => {
  const proc = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], {
    cwd: ROOT,
  });
  return proc.stdout.toString().trim() || "unknown";
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));

  if (args.build) {
    const res = Bun.spawnSync(["bun", "run", "build"], {
      cwd: ROOT,
      stdout: "inherit",
      stderr: "inherit",
    });
    if (res.exitCode !== 0) process.exit(res.exitCode);
  }

  // Warm settings, history index, and usage store just like worker boot.
  await settingsMod.loadSettings();
  await usageMod.loadUsage();
  await historyMod.loadHistory();

  // ---- Correctness guards (never optimize by breaking search or add-ons) ----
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

  const usageBytesKb = round2(
    new TextEncoder().encode(JSON.stringify(dataset.saturatedUsage)).length /
      1000,
  );
  assert(
    usageBytesKb < 250,
    `saturated usage store size regression (${usageBytesKb} kB >= 250 kB)`,
  );

  // Sample titles for matchRanges highlighting benchmark (14 rows = palette page).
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
  // Unique typo probes per iteration so typoCache / nearCache actually run
  // vocabulary scans (typoHits / nearBangs / prefixTypos) instead of cache hits.
  let coldQueryIdx = 0;
  let coldBangIdx = 0;
  const coldWords = Array.from({ length: 200 }, (_, i) => {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const a = letters[i % 26]!;
    const b = letters[Math.floor(i / 26) % 26]!;
    return `gith${a}${b}`;
  });
  const coldBangWords = Array.from({ length: 200 }, (_, i) => {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const a = letters[i % 26]!;
    const b = letters[Math.floor(i / 26) % 26]!;
    return `yout${a}${b}`;
  });

  const cases: BenchCase[] = [
    // ---- Indexing & startup ----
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
      fn: () => searchMod.query(">"),
    },
    {
      name: 'query ">set"',
      group: "query",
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
      fn: () => searchMod.scopedQuery("", "history"),
    },
    {
      name: 'scoped:bookmarks "bokmarks"',
      group: "scoped",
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
      fn: () => usageMod.queryPicks("github", dataset.now),
    },
    {
      name: 'usage:queryPicks "gihub"',
      group: "usage",
      fn: () => usageMod.queryPicks("gihub", dataset.now),
    },
    {
      name: "usage:recordUse (saturated)",
      group: "usage",
      fn: () =>
        usageMod.recordUse("github", {
          kind: "history",
          title: dataset.history[0]!.title,
          url: dataset.history[0]!.url,
        }),
    },

    // ---- Palette local per-keystroke add-ons (PR #11 hot paths) ----
    {
      name: "palette:normalReject (6x)",
      group: "palette",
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
      fn: () => {
        calcMod.calculate("25% of 400", calcOpts);
        calcMod.calculate("(12 + 8) * 3.5", calcOpts);
        calcMod.calculate("square root of 625", calcOpts);
      },
    },
    {
      name: "palette:calcUnits (3x)",
      group: "palette",
      fn: () => {
        calcMod.calculate("10 km to miles", calcOpts);
        calcMod.calculate("72 f to c", calcOpts);
        calcMod.calculate("3 teaspoons in ml", calcOpts);
      },
    },
    {
      name: "palette:calcCurrency (2x)",
      group: "palette",
      fn: () => {
        currencyMod.parseCurrency("100 usd to eur", calcOpts);
        currencyMod.parseCurrency("$45 + €20 in bdt", calcOpts);
      },
    },
    {
      name: "palette:calcTime (3x)",
      group: "palette",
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
      fn: () => {
        timeMod.dateQuery("days until dec 25");
        timeMod.dateQuery("100 days from now");
      },
    },
    {
      name: "palette:calcColor (2x)",
      group: "palette",
      fn: () => {
        colorMod.colorQuery("#ff9d52");
        colorMod.colorQuery("rgb(255, 157, 82)");
      },
    },
    {
      name: "palette:matchRanges (14 rows)",
      group: "palette",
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
  const started = performance.now();
  for (const c of selected) {
    results[c.name] = await timeCase(c, args.runs, args.warmup);
  }
  const elapsedMs = round2(performance.now() - started);

  const report: BenchReport = {
    date: new Date().toISOString(),
    commit: gitHead(),
    dataset: {
      history: dataset.history.length,
      bookmarks: dataset.bookmarks.length,
      bangs: dataset.bangs.length,
      usageKeys: dataset.saturatedUsage.keys.length,
      usageBytesKb,
    },
    results,
    bundlesKb: readBundleSizes(),
  };

  if (args.save) {
    mkdirSync(dirname(args.save), { recursive: true });
    await Bun.write(args.save, JSON.stringify(report, null, 2) + "\n");
  }

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(
    `\nMitty Tier-1 Bench (${report.commit}) · ${selected.length} scenarios in ${(elapsedMs / 1000).toFixed(2)}s`,
  );
  console.log(
    `Dataset: ${report.dataset.history} history, ${report.dataset.bookmarks} bookmarks, ${report.dataset.bangs} bangs, ${report.dataset.usageKeys} usage keys (${usageBytesKb} kB)\n`,
  );

  if (args.compare) {
    if (!existsSync(args.compare)) {
      console.error(
        `Baseline not found at ${args.compare}. Run with --save first.`,
      );
      process.exit(1);
    }
    const base = JSON.parse(await Bun.file(args.compare).text()) as BenchReport;
    const compared = Object.entries(results)
      .filter(([name]) => name in base.results)
      .map(([name, head]) => compareTuples(name, base.results[name]!, head));

    const rows = compared.map((r) => [
      r.name,
      `${r.base[0].toFixed(2)} / ${r.base[1].toFixed(2)}`,
      `${r.head[0].toFixed(2)} / ${r.head[1].toFixed(2)}`,
      formatSigned(r.p95DeltaMs, " ms"),
      formatSigned(r.p95DeltaPercent, "%"),
      r.regression ? "REGRESS" : r.improved ? "FASTER" : "ok",
    ]);

    console.log(
      formatTable(
        [
          "Scenario",
          `Base ${base.commit} (p50/p95)`,
          `Head ${report.commit} (p50/p95)`,
          "p95 Δ",
          "p95 %",
          "Status",
        ],
        rows,
        [false, true, true, true, true, false],
      ),
    );

    const regCount = compared.filter((r) => r.regression).length;
    const impCount = compared.filter((r) => r.improved).length;
    console.log(
      `\nSummary: ${regCount} regression(s), ${impCount} faster (rule: p95 Δ > 2ms or > 10%, ignoring < 0.2ms).`,
    );
  } else {
    const rows = Object.entries(results).map(([name, [p50, p95, max, n]]) => [
      name,
      `${p50.toFixed(2)} ms`,
      `${p95.toFixed(2)} ms`,
      `${max.toFixed(2)} ms`,
      String(n),
    ]);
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
  console.log("");
};

await main();
// Clear any pending debounced save timers left by usage.recordUse().
process.exit(0);
