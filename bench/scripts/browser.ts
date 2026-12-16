#!/usr/bin/env bun
// Tier 2: Scripted Playwright Chromium browser perf harness for Mitty.
// Automates bench/HARNESS.md (worker, local, local_fast, worker_scoped,
// worker_cold, open, busy-canvas typing/scroll frames, SW heap, usage save,
// add-on queries, and correctness checks) without mutating the working tree.
//
// Usage:
//   bun run bench:browser                                     # quick single-build check (WORKTREE)
//   bun run bench:browser --base main --head WORKTREE         # quick A/B comparison (2 sessions/variant)
//   bun run bench:browser --base main --head HEAD --full      # full 6 sessions/variant (n=48) A/B run
//   bun run bench:browser --suite all --out bench/report.json # run core + addons + usage and save JSON
//   bun run bench:browser --seed /path/to/frozen-seed         # use a real Chrome History + Bookmarks seed

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { browser as WxtBrowser } from "wxt/browser";

// Typed browser global inside Playwright `control.evaluate()` callbacks
// running on the extension's own `chrome-extension://<id>/manifest.json` page.
declare const chrome: typeof WxtBrowser;
import {
  applySeedToProfile,
  defaultChromeProfile,
  snapshotChromeHistory,
  inspectSeed,
  populateSyntheticSeed,
  type SeedInfo,
} from "./chrome-seed";
import { environment } from "./environment";
import { generateDataset, type SyntheticDataset } from "./dataset";
import {
  formatKpiDelta,
  renderHtmlReport,
  rowsToReportScenarios,
  type ReportKpi,
  type ReportScenario,
  type UnifiedReportData,
} from "./report";
import {
  browserComparison,
  minBrowserPairs,
  verdict,
  formatPair,
  formatSigned,
  formatSignedDelta,
  formatTable,
  formatValue,
  median,
  percentile,
  round2,
  summarize,
  type ComparisonRow,
  type TimingTuple,
} from "./stats";

const ROOT = resolve(import.meta.dir, "../..");

// Minimal typed surface for Playwright so root `bun check` succeeds even when
// `bench/node_modules/playwright` has not been installed yet.
interface PwCDPSession {
  send(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  on(event: string, cb: (payload: Record<string, unknown>) => void): void;
  detach(): Promise<void>;
}

interface PwWorker {
  url(): string;
  evaluate<R, A = undefined>(fn: (arg: A) => R, arg?: A): Promise<R>;
}

interface PwRoute {
  fulfill(opts: {
    status?: number;
    contentType?: string;
    body: string;
  }): Promise<void>;
}

interface PwKeyboard {
  press(key: string): Promise<void>;
  type(text: string, opts?: { delay?: number }): Promise<void>;
}

interface PwLocator {
  focus(): Promise<void>;
  fill(val: string): Promise<void>;
  pressSequentially(text: string, opts?: { delay?: number }): Promise<void>;
}

interface PwPage {
  goto(url: string, opts?: { waitUntil?: string }): Promise<unknown>;
  route(
    pattern: string,
    handler: (route: PwRoute) => Promise<void>,
  ): Promise<void>;
  evaluate<R, A = undefined>(fn: (arg: A) => R, arg?: A): Promise<R>;
  bringToFront(): Promise<void>;
  locator(selector: string): PwLocator;
  keyboard: PwKeyboard;
  close(): Promise<void>;
}

interface PwContext {
  browser(): { version(): string } | null;
  serviceWorkers(): PwWorker[];
  waitForEvent(
    event: "serviceworker",
    opts?: { timeout?: number },
  ): Promise<PwWorker>;
  newPage(): Promise<PwPage>;
  pages(): PwPage[];
  newCDPSession(target: PwPage | PwWorker): Promise<PwCDPSession>;
  close(): Promise<void>;
}

interface PwChromium {
  launchPersistentContext(
    userDataDir: string,
    opts: {
      channel?: string;
      headless?: boolean;
      viewport?: { width: number; height: number };
      args?: string[];
    },
  ): Promise<PwContext>;
}

interface PlaywrightModule {
  chromium: PwChromium;
}

const loadPlaywright = (): PlaywrightModule => {
  const benchPkg = join(ROOT, "bench/package.json");
  const req = createRequire(benchPkg);
  try {
    return req("playwright") as PlaywrightModule;
  } catch {
    console.error(
      `Playwright is not installed in bench/ yet.\nInstall it once (keeps root node_modules lean):\n\n  bun install --cwd bench && (cd bench && bunx playwright install chromium)\n`,
    );
    process.exit(1);
  }
};

const suites = ["core", "worker", "ui", "addons", "usage", "all"] as const;
type Suite = (typeof suites)[number];

interface CliArgs {
  base: string | null;
  head: string;
  sessions: number;
  samples: number;
  suite: Suite;
  seed: string | null;
  chromeHistory: string | null;
  out: string | null;
  html: string | null;
  frames: boolean;
  cold: boolean;
  headless: boolean;
  noFail: boolean;
}

const parseArgs = (argv: string[]): CliArgs => {
  let full = false;
  let sessionsOverride: number | null = null;
  let samplesOverride: number | null = null;
  const args: CliArgs = {
    base: null,
    head: "WORKTREE",
    sessions: 2,
    samples: 6,
    suite: "core",
    seed: null,
    chromeHistory: null,
    out: null,
    html: null,
    frames: true,
    cold: true,
    headless: false,
    noFail: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--base" && argv[i + 1]) args.base = argv[++i]!;
    else if (a === "--head" && argv[i + 1]) args.head = argv[++i]!;
    else if (a === "--full") full = true;
    else if (a === "--quick") full = false;
    else if (a === "--sessions" && argv[i + 1]) {
      sessionsOverride = Math.max(1, Number(argv[++i]) || 2);
    } else if (a === "--samples" && argv[i + 1]) {
      samplesOverride = Math.max(1, Number(argv[++i]) || 6);
    } else if (a === "--suite") {
      const name = argv[++i];
      const suite = suites.find((value) => value === name);
      if (!suite)
        throw new Error(
          `Invalid --suite "${name ?? ""}". Use: ${suites.join("|")}`,
        );
      args.suite = suite;
    } else if (a === "--chrome-history") {
      const next = argv[i + 1];
      args.chromeHistory =
        next && !next.startsWith("--")
          ? resolve(argv[++i]!)
          : defaultChromeProfile();
    } else if (a === "--seed" && argv[i + 1]) {
      args.seed = resolve(argv[++i]!);
    } else if (a === "--out" && argv[i + 1]) {
      args.out = resolve(argv[++i]!);
    } else if (a === "--html" && argv[i + 1]) {
      args.html = resolve(argv[++i]!);
    } else if (a === "--no-frames") args.frames = false;
    else if (a === "--no-cold") args.cold = false;
    else if (a === "--headless") args.headless = true;
    else if (a === "--no-fail") args.noFail = true;
    else if (a === "--help" || a === "-h") {
      console.log(`Mitty Tier-2 Playwright browser perf harness

Options:
  --base <ref>         Baseline git ref for A/B comparison (omit for single-build run)
  --head <ref>         Target git ref or WORKTREE (default: WORKTREE)
  --quick              Advisory timings only: 2 sessions/variant, 6 samples/session (default)
  --full               Full HARNESS.md mode: 6 sessions/variant, 8 samples/session (n=48)
  --sessions <n>       Sessions per variant (6+ required for timing verdicts)
  --samples <n>        Override samples per scenario per session
  --suite <name>       ${suites.join(" | ")} (default: core, or all with --full)
  --chrome-history [dir] Snapshot local Chrome History only (default: Chrome Default profile)
  --seed <dir>         Use frozen Chrome seed folder (History + Bookmarks); synthetic if omitted
  --out <path>         Write full JSON report (includes \`visual\` payload) to path
  --html <path>        Write dark-mode HTML visual report to path
  --no-frames          Skip busy-canvas typing/scroll frame measurements
  --no-cold            Skip CDP service-worker cold restart tests
  --headless           Run Chromium headless (headful is default for accurate frame pacing)
  --no-fail            Exit 0 even when regressions or correctness failures occur`);
      process.exit(0);
    }
  }

  if (args.seed && args.chromeHistory)
    throw new Error("Choose either --seed or --chrome-history.");
  if (full) {
    args.sessions = sessionsOverride ?? 6;
    args.samples = samplesOverride ?? 8;
    if (!argv.includes("--suite")) args.suite = "all";
  } else {
    args.sessions = sessionsOverride ?? (args.base ? 2 : 1);
    args.samples = samplesOverride ?? 6;
  }

  return args;
};

interface BuiltVariant {
  id: "A" | "B";
  label: string;
  commit: string;
  extDir: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const gitCommit = (ref: string): string => {
  const target = ref === "WORKTREE" ? "HEAD" : ref;
  const res = Bun.spawnSync(["git", "rev-parse", "--short", target], {
    cwd: ROOT,
  });
  const sha = res.stdout.toString().trim() || "unknown";
  return ref === "WORKTREE" ? `${sha}+worktree` : sha;
};

/**
 * Fallback string patcher for comparing against older commits that predate
 * the build-time __MITTY_PERF__ hooks. Runs ONLY on temporary build copies.
 */
const patchLegacyCopy = (copyDir: string) => {
  const bgPath = join(copyDir, "entrypoints/background.ts");
  if (existsSync(bgPath)) {
    let src = readFileSync(bgPath, "utf8").replace(/\r\n/g, "\n");
    if (!src.includes("__perfWorker")) {
      src = src.replace(
        "export default defineBackground(() => {",
        "export default defineBackground(() => {\n  (globalThis as Record<string, unknown>).__boot = Math.random();\n  (globalThis as Record<string, unknown>).__perfWorker = [];",
      );
      src = src.replace(
        "(msg: Message, sender: Browser.runtime.MessageSender, reply) => {",
        `(msg: Message, sender: Browser.runtime.MessageSender, rawReply) => {
      const __t0 = performance.now();
      const reply = (res?: unknown) => {
        if (msg.type === "query") {
          ((globalThis as Record<string, unknown>).__perfWorker as unknown[])?.push({
            type: msg.type,
            q: msg.q,
            scope: msg.scope,
            ms: performance.now() - __t0,
          });
        }
        rawReply(res);
      };`,
      );
      src = src.replace(
        'case "used":\n          recordUse(msg.q, msg.item);\n          return;',
        `case "used":
          recordUse(msg.q, msg.item).then(() => {
            ((globalThis as Record<string, unknown>).__perfWorker as unknown[])?.push({
              type: "used",
              q: msg.q,
              ms: performance.now() - __t0,
            });
          });
          return;`,
      );
      writeFileSync(bgPath, src);
    }
  }

  const usagePath = join(copyDir, "lib/background/usage.ts");
  if (existsSync(usagePath)) {
    let src = readFileSync(usagePath, "utf8").replace(/\r\n/g, "\n");
    if (!src.includes("__perfUsageWrites")) {
      src = src.replace(
        "browser.storage.local.set({ [STORE_KEY]: pack(usage) }).catch(() => {});",
        `const __u0 = performance.now();
    const __packed = pack(usage);
    const __g = globalThis as Record<string, unknown>;
    const __writes = ((__g.__perfUsageWrites ??= []) as unknown[]);
    browser.storage.local.set({ [STORE_KEY]: __packed }).then(
      () => __writes.push({ ms: performance.now() - __u0, ok: true }),
      () => __writes.push({ ms: performance.now() - __u0, ok: false }),
    );`,
      );
      writeFileSync(usagePath, src);
    }
  }

  const palPath = join(copyDir, "lib/palette/palette.ts");
  if (existsSync(palPath)) {
    let src = readFileSync(palPath, "utf8").replace(/\r\n/g, "\n");
    if (!src.includes("__perfRendered")) {
      src = src.replace(
        "lastQuery = q;\n    render();",
        "lastQuery = q;\n    (window as unknown as Record<string, unknown>).__perfRendered = q;\n    render();",
      );
      writeFileSync(palPath, src);
    }
  }
};

const prepareBuild = (
  id: "A" | "B",
  ref: string,
  tmpRoot: string,
): BuiltVariant => {
  const copyDir = join(tmpRoot, `build-${id}`);
  mkdirSync(copyDir, { recursive: true });

  if (ref === "WORKTREE") {
    for (const entry of [
      "lib",
      "entrypoints",
      "components",
      "assets",
      "public",
      "package.json",
      "bun.lock",
      "tsconfig.json",
      "wxt.config.ts",
    ]) {
      const src = join(ROOT, entry);
      if (existsSync(src)) {
        cpSync(src, join(copyDir, entry), { recursive: true });
      }
    }
  } else {
    const archive = Bun.spawnSync(["git", "archive", ref], {
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (archive.exitCode !== 0) {
      throw new Error(
        `git archive ${ref} failed: ${archive.stderr.toString().trim()}`,
      );
    }
    const tar = Bun.spawnSync(["tar", "-xf", "-", "-C", copyDir], {
      stdin: archive.stdout,
      stderr: "pipe",
    });
    if (tar.exitCode !== 0) {
      throw new Error(`tar extract failed: ${tar.stderr.toString().trim()}`);
    }
  }

  symlinkSync(
    join(ROOT, "node_modules"),
    join(copyDir, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );

  const wxtCfg = readFileSync(join(copyDir, "wxt.config.ts"), "utf8");
  if (!wxtCfg.includes("__MITTY_PERF__")) {
    patchLegacyCopy(copyDir);
  }

  const buildRes = Bun.spawnSync(["bun", "run", "build"], {
    cwd: copyDir,
    env: { ...process.env, MITTY_PERF: "1", JITI_FS_CACHE: "false" },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (buildRes.exitCode !== 0) {
    throw new Error(
      `Build failed for ${ref}:\n${buildRes.stderr.toString()}\n${buildRes.stdout.toString()}`,
    );
  }

  return {
    id,
    label: ref,
    commit: gitCommit(ref),
    extDir: join(copyDir, ".output/chrome-mv3"),
  };
};

const CLEAN_HTML = `<!doctype html><html><head><title>Mitty Perf Page</title>
<style>body{margin:0;font:16px system-ui;background:#16161a;color:#eee;padding:32px;}</style>
</head><body><h1>Mitty Perf Target</h1><p>Clean routed page for palette benchmarks.</p></body></html>`;

const BUSY_HTML = `<!doctype html><html><head><title>Mitty Busy Canvas</title>
<style>html,body{margin:0;overflow:hidden;background:#0d0d10;}</style>
</head><body><canvas id="c" width="1920" height="1080"></canvas><script>
const c = document.getElementById("c"), ctx = c.getContext("2d");
const dots = Array.from({length: 100}, (_, i) => ({
  x: (i * 97) % 1920, y: (i * 53) % 1080,
  vx: ((i % 7) - 3) * 2.1 || 1.5, vy: ((i % 5) - 2) * 2.3 || -1.5,
  r: 12 + (i % 18), hue: (i * 19) % 360,
}));
function tick() {
  ctx.fillStyle = "#0d0d10";
  ctx.fillRect(0, 0, 1920, 1080);
  for (const d of dots) {
    d.x += d.vx; d.y += d.vy;
    if (d.x < 0 || d.x > 1920) d.vx *= -1;
    if (d.y < 0 || d.y > 1080) d.vy *= -1;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = "hsl(" + d.hue + ",70%,55%)";
    ctx.fill();
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
</script></body></html>`;

interface ScenarioDef {
  key: string;
  metric: "worker" | "local" | "local_fast" | "worker_scoped";
  q: string;
  scope?: "history" | "bookmarks" | "bangs";
  delayMs?: number;
}

const buildScenarioList = (suite: Suite): ScenarioDef[] => {
  const core: ScenarioDef[] = [
    // Standard queries
    { key: "worker | github", metric: "worker", q: "github" },
    { key: "local | github", metric: "local", q: "github", delayMs: 35 },
    { key: "worker | react hooks", metric: "worker", q: "react hooks" },
    {
      key: "local | react hooks",
      metric: "local",
      q: "react hooks",
      delayMs: 35,
    },
    { key: "worker | a", metric: "worker", q: "a" },
    { key: "local | a", metric: "local", q: "a", delayMs: 35 },
    { key: "worker | newta", metric: "worker", q: "newta" },
    { key: "local | newta", metric: "local", q: "newta", delayMs: 35 },
    { key: "worker | >", metric: "worker", q: ">" },
    { key: "local | >", metric: "local", q: ">", delayMs: 35 },
    { key: "worker | >set", metric: "worker", q: ">set" },
    { key: "local | >set", metric: "local", q: ">set", delayMs: 35 },
    // Typo queries
    { key: "worker | gihub", metric: "worker", q: "gihub" },
    { key: "local | gihub", metric: "local", q: "gihub", delayMs: 35 },
    { key: "worker | raect hooks", metric: "worker", q: "raect hooks" },
    {
      key: "local | raect hooks",
      metric: "local",
      q: "raect hooks",
      delayMs: 35,
    },
    { key: "worker | searh bangs", metric: "worker", q: "searh bangs" },
    {
      key: "local | searh bangs",
      metric: "local",
      q: "searh bangs",
      delayMs: 35,
    },
    { key: "worker | stackoverflwo", metric: "worker", q: "stackoverflwo" },
    {
      key: "local | stackoverflwo",
      metric: "local",
      q: "stackoverflwo",
      delayMs: 35,
    },
    { key: "worker | qzxwv", metric: "worker", q: "qzxwv" },
    { key: "local | qzxwv", metric: "local", q: "qzxwv", delayMs: 35 },
    // Fast typing (5 ms/key)
    {
      key: "local_fast | github",
      metric: "local_fast",
      q: "github",
      delayMs: 5,
    },
    {
      key: "local_fast | stackoverflwo",
      metric: "local_fast",
      q: "stackoverflwo",
      delayMs: 5,
    },
    {
      key: "local_fast | searh bangs",
      metric: "local_fast",
      q: "searh bangs",
      delayMs: 5,
    },
    // Scoped views
    {
      key: "worker_scoped:history | gihub",
      metric: "worker_scoped",
      q: "gihub",
      scope: "history",
    },
    {
      key: "worker_scoped:history | react",
      metric: "worker_scoped",
      q: "react",
      scope: "history",
    },
    {
      key: "worker_scoped:bookmarks | bokmarks",
      metric: "worker_scoped",
      q: "bokmarks",
      scope: "bookmarks",
    },
    {
      key: "worker_scoped:bangs | yuotube",
      metric: "worker_scoped",
      q: "yuotube",
      scope: "bangs",
    },
    {
      key: "worker_scoped:bangs | t3",
      metric: "worker_scoped",
      q: "t3",
      scope: "bangs",
    },
  ];

  for (const q of ["react hooks", "a", "newta", ">", ">set"]) {
    core.push({
      key: `local_fast | ${q}`,
      metric: "local_fast",
      q,
      delayMs: 5,
    });
  }
  const addons: ScenarioDef[] = [
    {
      key: "local_fast | 3pm EST in BDT",
      metric: "local_fast",
      q: "3pm EST in BDT",
      delayMs: 5,
    },
    {
      key: "local | 25% of 400",
      metric: "local",
      q: "25% of 400",
      delayMs: 35,
    },
    {
      key: "local | 10 km to miles",
      metric: "local",
      q: "10 km to miles",
      delayMs: 35,
    },
    {
      key: "local | 3pm EST in BDT",
      metric: "local",
      q: "3pm EST in BDT",
      delayMs: 35,
    },
    {
      key: "local | 100 days from now",
      metric: "local",
      q: "100 days from now",
      delayMs: 35,
    },
    { key: "local | #ff9d52", metric: "local", q: "#ff9d52", delayMs: 35 },
  ];

  if (suite === "worker") return core.filter((sc) => sc.metric === "worker");
  if (suite === "ui") {
    return ["newta", ">set", "gihub", "github"].flatMap((q) => [
      { key: `local | ${q}`, metric: "local", q, delayMs: 35 },
      { key: `local_fast | ${q}`, metric: "local_fast", q, delayMs: 5 },
    ]);
  }
  if (suite === "addons") return addons;
  if (suite === "usage") return [];
  if (suite === "all") return [...core, ...addons];
  return core;
};

interface FrameStats {
  p50: number;
  p95: number;
  p99: number;
  n: number;
  over16_7: number;
  over33: number;
}

interface CorrectnessResult {
  searchBangsRank: number;
  extensionsRank: number;
  githubHost: boolean;
}

interface UsageSessionResult {
  usedMs: number[];
  writeMs: number[];
  storedKb: number;
  batchingOk: boolean;
}

interface SessionResult {
  chromium: string;
  timings: Record<string, { ok: number[]; failures: number }>;
  typingFrames?: FrameStats;
  scrollFrames?: FrameStats & { moved: boolean };
  heapUsedBytes?: number;
  correctness: CorrectnessResult;
  usage?: UsageSessionResult;
}

const initSyntheticSeed = async (
  pw: PlaywrightModule,
  tmpRoot: string,
  dataset: SyntheticDataset,
  headless: boolean,
): Promise<SeedInfo> => {
  const bootProfile = join(tmpRoot, "seed-init-profile");
  mkdirSync(bootProfile, { recursive: true });
  const ctx = await pw.chromium.launchPersistentContext(bootProfile, {
    channel: "chromium",
    headless,
    viewport: { width: 1280, height: 720 },
    args: [
      "--disable-background-networking",
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto("about:blank");
    // Give Chromium a moment to flush the empty Default/History SQLite schema.
    const historyFile = join(bootProfile, "Default/History");
    for (let i = 0; i < 40 && !existsSync(historyFile); i++) await sleep(100);
    await sleep(300);
  } finally {
    await ctx.close();
  }
  return populateSyntheticSeed(join(bootProfile, "Default"), dataset);
};

const runSession = async (opts: {
  pw: PlaywrightModule;
  variant: BuiltVariant;
  seedDir: string;
  profileDir: string;
  dataset: SyntheticDataset;
  args: CliArgs;
  scenarios: ScenarioDef[];
}): Promise<SessionResult> => {
  const { pw, variant, seedDir, profileDir, dataset, args, scenarios } = opts;
  applySeedToProfile(seedDir, profileDir);

  const ctx = await pw.chromium.launchPersistentContext(profileDir, {
    channel: "chromium",
    headless: args.headless,
    viewport: { width: 1440, height: 900 },
    args: [
      `--disable-extensions-except=${variant.extDir}`,
      `--load-extension=${variant.extDir}`,
      "--disable-background-networking",
      ...(args.chromeHistory || args.seed
        ? ["--host-resolver-rules=MAP * ~NOTFOUND"]
        : []),
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });

  try {
    const sw =
      ctx.serviceWorkers()[0] ??
      (await ctx.waitForEvent("serviceworker", { timeout: 15_000 }));
    const origin = sw.url().replace(/\/background\.js$/, "");

    // Open control page on extension origin (can call chrome.* APIs).
    const control = await ctx.newPage();
    await control.goto(`${origin}/manifest.json`);

    if (args.chromeHistory || args.seed) {
      const hasHistory = await control.evaluate(async () =>
        (
          await chrome.history.search({
            text: "",
            startTime: 0,
            maxResults: 10,
          })
        ).some((item) => item.url?.startsWith("http")),
      );
      if (!hasHistory)
        throw new Error("Chromium loaded no web history from the snapshot.");
    }

    // Seed synthetic bangs into chrome.storage.local when not already cached,
    // since --disable-background-networking prevents fetching bang.js.
    await control.evaluate(
      async ({ bangs, now }) => {
        const cur = await chrome.storage.local.get("bangs");
        const existing = cur.bangs as unknown[] | undefined;
        if (!existing || existing.length < 100) {
          await chrome.storage.local.set({ bangs, bangsFetchedAt: now });
        }
      },
      { bangs: dataset.bangs, now: Date.now() },
    );

    // Prepare routed target page for overlay injection.
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.route("https://mitty-perf.local/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: CLEAN_HTML,
      });
    });
    await page.goto("https://mitty-perf.local/clean", {
      waitUntil: "domcontentloaded",
    });

    const getTargetTabId = async (urlPrefix: string): Promise<number> => {
      const id = await control.evaluate(async (prefix: string) => {
        const tabs = await chrome.tabs.query({});
        const hit = tabs.find((t) => t.url?.startsWith(prefix));
        return hit?.id ?? null;
      }, urlPrefix);
      if (id == null) throw new Error(`Could not find tab for ${urlPrefix}`);
      return id;
    };

    const targetTabId = await getTargetTabId("https://mitty-perf.local/");

    // Inject overlay.js into the routed page so __mittyPanel is mounted.
    await control.evaluate(async (tabId: number) => {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["/overlay.js"],
      });
    }, targetTabId);

    // Wait for full history index to finish loading and warm common queries.
    await sleep(500);
    await control.evaluate(async () => {
      for (let i = 0; i < 60; i++) {
        const s = await chrome.storage.session.get("historyComplete");
        if (s.historyComplete) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      for (const q of ["github", "react hooks", "a", "newta", ">", ">set"]) {
        await chrome.runtime.sendMessage({ type: "query", q });
      }
    });

    // Helper: send direct query to worker and read the exact listener-to-reply ms.
    const sampleWorker = async (
      q: string,
      scope?: "history" | "bookmarks" | "bangs",
    ): Promise<number | null> => {
      const worker =
        ctx.serviceWorkers()[0] ??
        (await ctx.waitForEvent("serviceworker", { timeout: 10_000 }));
      await worker.evaluate(() => {
        const g = globalThis as Record<string, unknown>;
        g.__perfWorker = [];
      });
      await control.evaluate(
        async (msg: { type: "query"; q: string; scope?: string }) => {
          await chrome.runtime.sendMessage(msg);
        },
        scope ? { type: "query", q, scope } : { type: "query", q },
      );
      const ms = await worker.evaluate(
        ({ q, scope }: { q: string; scope?: string }) => {
          const g = globalThis as Record<string, unknown>;
          const arr =
            (g.__perfWorker as
              | { ms: number; q?: string; scope?: string }[]
              | undefined) ?? [];
          return (
            arr.findLast((entry) => entry.q === q && entry.scope === scope)
              ?.ms ?? null
          );
        },
        { q, scope },
      );
      return typeof ms === "number" ? ms : null;
    };

    // Helper: measure local keystroke-to-DOM-render latency inside the isolated world.
    const sampleLocal = async (
      q: string,
      delayMs: number,
    ): Promise<number | null> => {
      // Ensure panel is open and reset input to clear previous state.
      const input = page.locator("mitty-panel >> input");
      await input.focus();
      await input.fill("zzbenchmarkreset");
      await sleep(80);
      await input.fill("");
      await sleep(80);

      // Install capturing input listener + MutationObserver in the extension's
      // isolated world (where window.__perfRendered lives).
      await control.evaluate(
        async ({ tabId, target }: { tabId: number; target: string }) => {
          await chrome.scripting.executeScript({
            target: { tabId },
            args: [target],
            func: (expected: string) => {
              const w = window as unknown as Record<string, unknown>;
              const host = document.querySelector("mitty-panel");
              const root = host?.shadowRoot;
              const inp = root?.querySelector("input");
              const res = root?.querySelector(".results");
              if (!inp || !res) {
                w.__localResult = { done: true, ms: null };
                return;
              }
              const state: {
                start: number | null;
                done: boolean;
                ms: number | null;
              } = { start: null, done: false, ms: null };
              w.__localResult = state;

              const cleanup = () => {
                inp.removeEventListener("input", onInput, true);
                obs.disconnect();
              };
              const checkDone = () => {
                if (state.done || state.start === null) return;
                if (inp.value === expected && w.__perfRendered === expected) {
                  state.ms = performance.now() - state.start;
                  state.done = true;
                  cleanup();
                }
              };
              const onInput = () => {
                if (state.start === null && inp.value === expected) {
                  state.start = performance.now();
                  checkDone();
                }
              };
              const obs = new MutationObserver(checkDone);
              inp.addEventListener("input", onInput, true);
              obs.observe(res, { childList: true, subtree: true });
              setTimeout(() => {
                if (!state.done) {
                  state.done = true;
                  cleanup();
                }
              }, 2000);
            },
          });
        },
        { tabId: targetTabId, target: q },
      );

      await input.pressSequentially(q, { delay: delayMs });
      await sleep(120);

      for (let i = 0; i < 30; i++) {
        const res = await control.evaluate(async (tabId: number) => {
          const [out] = await chrome.scripting.executeScript({
            target: { tabId },
            func: () =>
              (
                window as unknown as {
                  __localResult?: { done: boolean; ms: number | null };
                }
              ).__localResult ?? null,
          });
          return out?.result ?? null;
        }, targetTabId);
        if (res?.done) return res.ms;
        await sleep(30);
      }
      return null;
    };

    const timings: Record<string, { ok: number[]; failures: number }> = {};
    const record = (key: string, ms: number | null) => {
      const slot = (timings[key] ??= { ok: [], failures: 0 });
      if (ms == null || Number.isNaN(ms)) slot.failures++;
      else slot.ok.push(ms);
    };

    // Bring the target tab to the front so Chromium never throttles rAF or
    // focus during local typing and panel-open measurements.
    await page.bringToFront();

    // Warm every scenario once and discard the cold sample so lazy index builds
    // (e.g., bangWords on scoped:bangs "yuotube") don't mix cold and warm timings.
    for (const sc of scenarios) {
      if (sc.metric === "worker" || sc.metric === "worker_scoped") {
        await sampleWorker(sc.q, sc.scope);
      } else {
        await sampleLocal(sc.q, sc.delayMs ?? 35);
      }
    }

    // Rotate the starting point identically on both sides of each pair.
    // Avoid repeatedly sampling a query at the same point in the workload.
    const stride = Math.ceil(scenarios.length / args.samples);
    for (let round = 0; round < args.samples; round++) {
      for (let i = 0; i < scenarios.length; i++) {
        const sc = scenarios[(round * stride + i) % scenarios.length]!;
        if (sc.metric === "worker" || sc.metric === "worker_scoped") {
          record(sc.key, await sampleWorker(sc.q, sc.scope));
        } else {
          record(sc.key, await sampleLocal(sc.q, sc.delayMs ?? 35));
        }
      }
    }

    // ---- Panel open (empty query -> focused + non-empty rows + 2 rAF) ----
    const measureUI =
      args.suite === "core" || args.suite === "all" || args.suite === "ui";
    if (measureUI) {
      await page.bringToFront();
      // Clear query so draft doesn't restore a non-empty query.
      const input = page.locator("mitty-panel >> input");
      await input.focus();
      await input.fill("");
      await sleep(150);

      for (let r = -1; r < args.samples; r++) {
        await page.keyboard.press("Escape");
        await sleep(100);
        const ms = await control.evaluate(async (tabId: number) => {
          const [out] = await chrome.scripting.executeScript({
            target: { tabId },
            func: () =>
              new Promise<number | null>((resolve) => {
                const panel = (
                  window as unknown as {
                    __mittyPanel?: { open(): void };
                  }
                ).__mittyPanel;
                if (!panel) return resolve(null);
                let settled = false;
                const finish = (val: number | null) => {
                  if (settled) return;
                  settled = true;
                  clearTimeout(hardTimer);
                  resolve(val);
                };
                const t0 = performance.now();
                const deadline = t0 + 300;
                const hardTimer = setTimeout(() => finish(null), 350);
                panel.open();
                const poll = () => {
                  if (settled) return;
                  if (performance.now() > deadline) return finish(null);
                  const host = document.querySelector("mitty-panel");
                  const root = host?.shadowRoot;
                  const inp = root?.querySelector("input");
                  const rows =
                    root?.querySelectorAll(".results > li").length ?? 0;
                  const focused =
                    document.activeElement === host &&
                    root?.activeElement === inp;
                  if (focused && rows > 0) {
                    requestAnimationFrame(() =>
                      requestAnimationFrame(() => {
                        const elapsed = performance.now() - t0;
                        finish(elapsed > 300 ? null : elapsed);
                      }),
                    );
                    return;
                  }
                  requestAnimationFrame(poll);
                };
                requestAnimationFrame(poll);
              }),
          });
          return out?.result ?? null;
        }, targetTabId);
        if (r >= 0) record("open | (empty)", ms); // Discard the first reopen.
        await sleep(100);
      }
    }

    // ---- Correctness assertions ----
    const correctness = await control.evaluate(async () => {
      const q1 = (await chrome.runtime.sendMessage({
        type: "query",
        q: "searh bangs",
      })) as { title?: string }[];
      const q2 = (await chrome.runtime.sendMessage({
        type: "query",
        q: "extentions",
      })) as { title?: string }[];
      const q3 = (await chrome.runtime.sendMessage({
        type: "query",
        q: "gihub",
      })) as { url?: string }[];
      return {
        searchBangsRank: q1.findIndex((r) => r.title === "Search Bangs") + 1,
        extensionsRank: q2.findIndex((r) => r.title === "Extensions") + 1,
        githubHost: q3.some((r) => r.url?.includes("github.com")),
      };
    });

    // ---- Busy-canvas typing & scroll frames ----
    let typingFrames: FrameStats | undefined;
    let scrollFrames: (FrameStats & { moved: boolean }) | undefined;
    if (args.frames && measureUI) {
      const busyPage = await ctx.newPage();
      await busyPage.route("https://mitty-perf.local/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: BUSY_HTML,
        });
      });
      await busyPage.goto("https://mitty-perf.local/busy", {
        waitUntil: "domcontentloaded",
      });
      await busyPage.bringToFront();
      const busyTabId = await getTargetTabId("https://mitty-perf.local/busy");
      await control.evaluate(async (tabId: number) => {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ["/overlay.js"],
        });
      }, busyTabId);
      await sleep(300);

      const startSampler = async () => {
        await busyPage.evaluate(() => {
          const w = window as unknown as Record<string, unknown>;
          const intervals: number[] = [];
          let last = 0;
          let running = true;
          w.__stopFrames = () => {
            running = false;
            return intervals;
          };
          const step = (ts: number) => {
            if (!running) return;
            if (last) intervals.push(ts - last);
            last = ts;
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
      };

      const stopSampler = async (): Promise<FrameStats> => {
        const intervals = await busyPage.evaluate(() => {
          const w = window as unknown as { __stopFrames?: () => number[] };
          return w.__stopFrames ? w.__stopFrames() : [];
        });
        const dropped = intervals.slice(1);
        return {
          p50: round2(median(dropped)),
          p95: round2(percentile(dropped, 0.95)),
          p99: round2(percentile(dropped, 0.99)),
          n: dropped.length,
          over16_7: dropped.filter((v) => v > 16.7).length,
          over33: dropped.filter((v) => v > 33).length,
        };
      };

      const busyInput = busyPage.locator("mitty-panel >> input");
      await busyInput.focus();
      await startSampler();
      const selectAll = process.platform === "darwin" ? "Meta+A" : "Control+A";
      for (let i = 0; i < 3; i++) {
        await busyInput.pressSequentially("github", { delay: 110 });
        await busyPage.keyboard.press(selectAll);
        await busyPage.keyboard.press("Backspace");
      }
      typingFrames = await stopSampler();

      // Scroll workload: type "a", settle 450ms, reset scrollTop, 60 arrows.
      await busyInput.fill("");
      await sleep(150);
      await busyInput.fill("a");
      await sleep(450);
      await busyPage.evaluate(() => {
        const list = document
          .querySelector("mitty-panel")
          ?.shadowRoot?.querySelector(".results");
        if (list) list.scrollTop = 0;
      });
      await startSampler();
      let maxScroll = 0;
      for (let j = 0; j < 60; j++) {
        await busyPage.keyboard.press(j % 40 < 20 ? "ArrowDown" : "ArrowUp");
        await sleep(40);
        if (j % 5 === 4) {
          const cur = await busyPage.evaluate(
            () =>
              document
                .querySelector("mitty-panel")
                ?.shadowRoot?.querySelector(".results")?.scrollTop ?? 0,
          );
          if (cur > maxScroll) maxScroll = cur;
        }
      }
      scrollFrames = { ...(await stopSampler()), moved: maxScroll > 0 };
      await busyPage.close();
    }

    // ---- Service-worker heap (no forced GC) via browser CDP Target attachment ----
    let heapUsedBytes: number | undefined;
    try {
      const browserCdp = await ctx.newCDPSession(control);
      try {
        const { targetInfos } = (await browserCdp.send(
          "Target.getTargets",
        )) as {
          targetInfos?: { targetId: string; type: string; url: string }[];
        };
        const swTarget = targetInfos?.find(
          (t) =>
            t.type === "service_worker" && t.url.endsWith("/background.js"),
        );
        if (swTarget) {
          const { sessionId } = (await browserCdp.send(
            "Target.attachToTarget",
            { targetId: swTarget.targetId, flatten: false },
          )) as { sessionId?: string };
          if (sessionId) {
            const resp = await new Promise<number | undefined>((resolve) => {
              const timer = setTimeout(() => resolve(undefined), 2000);
              browserCdp.on("Target.receivedMessageFromTarget", (ev) => {
                if (ev.sessionId !== sessionId) return;
                try {
                  const parsed = JSON.parse(String(ev.message)) as {
                    id?: number;
                    result?: { usedSize?: number };
                  };
                  if (parsed.id === 9001) {
                    clearTimeout(timer);
                    resolve(parsed.result?.usedSize);
                  }
                } catch {}
              });
              void browserCdp.send("Target.sendMessageToTarget", {
                sessionId,
                message: JSON.stringify({
                  id: 9001,
                  method: "Runtime.getHeapUsage",
                }),
              });
            });
            if (typeof resp === "number") heapUsedBytes = resp;
            await browserCdp.send("Target.detachFromTarget", { sessionId });
          }
        }
      } finally {
        await browserCdp.detach();
      }
    } catch {
      // Skip cleanly if browser forbids target inspection.
    }

    // ---- Cold worker restart tests via CDP ServiceWorker.stopWorker ----
    if (args.cold && (args.suite === "core" || args.suite === "all")) {
      const cdp = await ctx.newCDPSession(control);
      let latestVersionId: string | null = null;
      cdp.on("ServiceWorker.workerVersionUpdated", (ev) => {
        const versions =
          (ev.versions as
            | { versionId: string; scriptURL: string; runningStatus: string }[]
            | undefined) ?? [];
        for (const v of versions) {
          if (
            v.scriptURL.endsWith("/background.js") &&
            v.runningStatus === "running"
          ) {
            latestVersionId = v.versionId;
          }
        }
      });
      await cdp.send("ServiceWorker.enable");
      await sleep(150);

      const stopWorker = async () => {
        if (!latestVersionId) return false;
        await cdp.send("ServiceWorker.stopWorker", {
          versionId: latestVersionId,
        });
        await sleep(150);
        return true;
      };

      const coldQueries = ["github", "gihub"];
      const coldRounds = Math.min(args.samples, 4);
      for (let r = 0; r < coldRounds; r++) {
        for (const q of coldQueries) {
          const beforeBoot = await ctx
            .serviceWorkers()[0]
            ?.evaluate(
              () => (globalThis as Record<string, unknown>).__boot ?? null,
            );
          const stopped = await stopWorker();
          if (!stopped) {
            record(`worker_cold | ${q}`, null);
            continue;
          }
          await control.evaluate(async (query: string) => {
            await chrome.runtime.sendMessage({ type: "query", q: query });
          }, q);
          await sleep(50);
          const swAfter = ctx.serviceWorkers()[0];
          const res = swAfter
            ? await swAfter.evaluate(() => {
                const g = globalThis as Record<string, unknown>;
                const arr =
                  (g.__perfWorker as { ms: number }[] | undefined) ?? [];
                return {
                  boot: g.__boot ?? null,
                  ms: arr[arr.length - 1]?.ms ?? null,
                };
              })
            : null;
          const restarted =
            res?.boot != null && beforeBoot != null && res.boot !== beforeBoot;
          record(`worker_cold | ${q}`, restarted ? res.ms : null);
        }
      }
      await cdp.detach();
    }

    // ---- Usage / learned ranking saturation & batching checks ----
    let usageResult: UsageSessionResult | undefined;
    if (args.suite === "usage" || args.suite === "all") {
      await control.evaluate(async (sat) => {
        await chrome.storage.local.set({ usage: sat });
      }, dataset.saturatedUsage);

      // Restart SW so loadUsage() reads the saturated store cleanly.
      const cdp = await ctx.newCDPSession(control);
      let verId: string | null = null;
      cdp.on("ServiceWorker.workerVersionUpdated", (ev) => {
        const versions =
          (ev.versions as
            | { versionId: string; scriptURL: string; runningStatus: string }[]
            | undefined) ?? [];
        for (const v of versions) {
          if (
            v.scriptURL.endsWith("/background.js") &&
            v.runningStatus === "running"
          ) {
            verId = v.versionId;
          }
        }
      });
      await cdp.send("ServiceWorker.enable");
      await sleep(150);
      if (verId) {
        await cdp.send("ServiceWorker.stopWorker", { versionId: verId });
        await sleep(150);
      }
      await cdp.detach();

      // Wake worker and run batching test: 5 picks within 1s -> exactly 1 write.
      await control.evaluate(async () => {
        await chrome.runtime.sendMessage({ type: "query", q: "github" });
      });
      const activeSw = ctx.serviceWorkers()[0];
      if (activeSw) {
        await activeSw.evaluate(() => {
          const g = globalThis as Record<string, unknown>;
          g.__perfWorker = [];
          g.__perfUsageWrites = [];
        });
      }

      const pickItems = dataset.history.slice(0, 5).map((h) => ({
        kind: "history",
        title: h.title,
        url: h.url,
      }));
      await control.evaluate(async (items) => {
        for (const item of items) {
          chrome.runtime.sendMessage({ type: "used", q: "github", item });
        }
      }, pickItems);

      // Wait for debounced save (1000 ms + write time).
      await sleep(1400);

      const uStats = activeSw
        ? await activeSw.evaluate(() => {
            const g = globalThis as Record<string, unknown>;
            const used = (
              (g.__perfWorker as { type: string; ms: number }[] | undefined) ??
              []
            )
              .filter((e) => e.type === "used")
              .map((e) => e.ms);
            const writes =
              (g.__perfUsageWrites as
                | { ms: number; ok: boolean }[]
                | undefined) ?? [];
            return { used, writes };
          })
        : { used: [], writes: [] };

      const storedKb = await control.evaluate(async () => {
        const s = await chrome.storage.local.get("usage");
        return new TextEncoder().encode(JSON.stringify(s.usage)).length / 1000;
      });

      usageResult = {
        usedMs: uStats.used,
        writeMs: uStats.writes.filter((w) => w.ok).map((w) => w.ms),
        storedKb: round2(storedKb),
        batchingOk: uStats.writes.length === 1 && uStats.writes[0]!.ok,
      };
    }

    return {
      chromium: ctx.browser()?.version() ?? "unknown",
      timings,
      typingFrames,
      scrollFrames,
      heapUsedBytes,
      correctness,
      usage: usageResult,
    };
  } finally {
    await ctx.close();
  }
};

interface AggregatedVariant {
  label: string;
  commit: string;
  timings: Record<string, { tuple: TimingTuple; failures: number }>;
  typingFrames?: FrameStats;
  scrollFrames?: FrameStats & { movedCount: number };
  heapMedianMiB?: number;
  correctness: CorrectnessResult[];
  usage?: {
    used: TimingTuple;
    write: TimingTuple;
    storedKb: number;
    batchingPassed: string;
  };
}

const aggregateSessions = (
  variant: BuiltVariant,
  sessions: SessionResult[],
): AggregatedVariant => {
  const keys = new Set<string>();
  for (const s of sessions) for (const k of Object.keys(s.timings)) keys.add(k);

  const timings: Record<string, { tuple: TimingTuple; failures: number }> = {};
  for (const k of keys) {
    const ok: number[] = [];
    let failures = 0;
    for (const s of sessions) {
      const slot = s.timings[k];
      if (!slot) continue;
      ok.push(...slot.ok);
      failures += slot.failures;
    }
    timings[k] = { tuple: summarize(ok), failures };
  }

  const tf = sessions
    .map((s) => s.typingFrames)
    .filter((f): f is FrameStats => Boolean(f));
  const typingFrames = tf.length
    ? {
        p50: round2(median(tf.map((f) => f.p50))),
        p95: round2(median(tf.map((f) => f.p95))),
        p99: round2(median(tf.map((f) => f.p99))),
        n: Math.round(median(tf.map((f) => f.n))),
        over16_7: tf.reduce((a, f) => a + f.over16_7, 0),
        over33: tf.reduce((a, f) => a + f.over33, 0),
      }
    : undefined;

  const sf = sessions
    .map((s) => s.scrollFrames)
    .filter((f): f is FrameStats & { moved: boolean } => Boolean(f));
  const scrollFrames = sf.length
    ? {
        p50: round2(median(sf.map((f) => f.p50))),
        p95: round2(median(sf.map((f) => f.p95))),
        p99: round2(median(sf.map((f) => f.p99))),
        n: Math.round(median(sf.map((f) => f.n))),
        over16_7: sf.reduce((a, f) => a + f.over16_7, 0),
        over33: sf.reduce((a, f) => a + f.over33, 0),
        movedCount: sf.filter((f) => f.moved).length,
      }
    : undefined;

  const heaps = sessions
    .map((s) => s.heapUsedBytes)
    .filter((h): h is number => typeof h === "number");
  const heapMedianMiB = heaps.length
    ? round2(median(heaps) / (1024 * 1024))
    : undefined;

  const usageRuns = sessions
    .map((s) => s.usage)
    .filter((u): u is UsageSessionResult => Boolean(u));
  const usage = usageRuns.length
    ? {
        used: summarize(usageRuns.flatMap((u) => u.usedMs)),
        write: summarize(usageRuns.flatMap((u) => u.writeMs)),
        storedKb: round2(median(usageRuns.map((u) => u.storedKb))),
        batchingPassed: `${usageRuns.filter((u) => u.batchingOk).length}/${usageRuns.length}`,
      }
    : undefined;

  return {
    label: variant.label,
    commit: variant.commit,
    timings,
    typingFrames,
    scrollFrames,
    heapMedianMiB,
    correctness: sessions.map((s) => s.correctness),
    usage,
  };
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const pw = loadPlaywright();
  const tmpRoot = mkdtempSync(join(tmpdir(), "mitty-perf-"));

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
    const dataset = generateDataset();
    const scenarios = buildScenarioList(args.suite);

    console.log(
      `\nMitty Tier-2 Browser Harness · suite=${args.suite} · ${args.sessions} session(s)/variant · ${args.samples} sample(s)/session`,
    );

    const advisory =
      args.base && (args.sessions < minBrowserPairs || args.samples < 4)
        ? "Advisory timings only. Use --full for performance verdicts."
        : null;
    if (advisory) console.log(advisory);
    const variants: BuiltVariant[] = [];
    if (args.base) {
      console.log(
        `Building A (${args.base}) and B (${args.head}) in temp dirs...`,
      );
      variants.push(prepareBuild("A", args.base, tmpRoot));
      variants.push(prepareBuild("B", args.head, tmpRoot));
    } else {
      console.log(`Building ${args.head} in temp dir...`);
      variants.push(prepareBuild("A", args.head, tmpRoot));
    }

    const seedInfo = args.chromeHistory
      ? await snapshotChromeHistory(
          args.chromeHistory,
          join(tmpRoot, "history-seed"),
        )
      : args.seed
        ? await inspectSeed(args.seed, "real")
        : await initSyntheticSeed(pw, tmpRoot, dataset, args.headless);

    console.log(
      `Seed (${seedInfo.source}): ${seedInfo.urls} URLs, ${seedInfo.visits} visits, ${seedInfo.bookmarks} bookmarks (integrity=${seedInfo.integrityCheck})`,
    );

    // Rotate A/B order cleanly: A, B, B, A, A, B, ...
    const schedule: BuiltVariant[] = [];
    if (variants.length === 1) {
      for (let i = 0; i < args.sessions; i++) schedule.push(variants[0]!);
    } else {
      const [a, b] = variants;
      for (let i = 0; i < args.sessions; i++) {
        if (i % 2 === 0) schedule.push(a!, b!);
        else schedule.push(b!, a!);
      }
    }

    const resultsByVariant: Record<string, SessionResult[]> = {};
    for (const v of variants) resultsByVariant[v.id] = [];

    for (let i = 0; i < schedule.length; i++) {
      const v = schedule[i]!;
      console.log(
        `  Session ${i + 1}/${schedule.length}: ${v.id} (${v.label} @ ${v.commit})...`,
      );
      const profileDir = join(tmpRoot, `profile-${i}-${v.id}`);
      const offset = Math.floor(i / variants.length);
      const res = await runSession({
        pw,
        variant: v,
        seedDir: seedInfo.dir,
        profileDir,
        dataset,
        args,
        scenarios: [...scenarios.slice(offset), ...scenarios.slice(0, offset)],
      });
      resultsByVariant[v.id]!.push(res);
      rmSync(profileDir, { recursive: true, force: true });
    }

    const aggregated = variants.map((v) =>
      aggregateSessions(v, resultsByVariant[v.id]!),
    );

    const metadata = {
      ...environment(
        dataset,
        seedInfo.source === "real" ? seedInfo.dir : undefined,
      ),
      chromium: resultsByVariant.A![0]!.chromium,
      headless: args.headless,
    };
    const invalid = aggregated.some((v) =>
      Object.values(v.timings).some((t) => !t.tuple[3]),
    );
    const buildTier2Visual = (
      compared?: ComparisonRow[],
    ): UnifiedReportData => {
      const isAB = aggregated.length === 2;
      const base = isAB ? aggregated[0]! : undefined;
      const head = isAB ? aggregated[1]! : aggregated[0]!;
      const scenariosOut: ReportScenario[] = compared
        ? rowsToReportScenarios(compared)
        : Object.entries(head.timings).map(([name, { tuple, failures }]) => ({
            name,
            unit: "ms",
            head: tuple,
            failures,
          }));

      const kpis: ReportKpi[] = [];
      const wgHead = head.timings["worker | github"]?.tuple;
      const wgBase = base?.timings["worker | github"]?.tuple;
      if (wgHead?.[3] && (!base || wgBase?.[3])) {
        const d = formatKpiDelta(wgBase?.[0], wgHead[0], "ms");
        kpis.push({
          label: "Worker github (p50)",
          value: formatValue(wgHead[0], "ms"),
          sub: d.sub,
          tone: "neutral",
        });
      }

      const openHead = head.timings["open | (empty)"]?.tuple;
      const openBase = base?.timings["open | (empty)"]?.tuple;
      if (openHead?.[3] && (!base || openBase?.[3])) {
        const d = formatKpiDelta(openBase?.[0], openHead[0], "ms");
        kpis.push({
          label: "Panel Open (p50 / p95)",
          value: formatValue(openHead[0], "ms"),
          sub: openBase
            ? `${d.sub} · p95 ${openBase[1].toFixed(1)} -> ${openHead[1].toFixed(1)} ms`
            : `p95 ${openHead[1].toFixed(2)} ms`,
          tone: "neutral",
        });
      }

      const fastKeys = Object.keys(head.timings).filter((k) =>
        k.startsWith("local_fast |"),
      );
      if (
        fastKeys.length &&
        fastKeys.every(
          (k) =>
            head.timings[k]!.tuple[3] && (!base || base.timings[k]?.tuple[3]),
        )
      ) {
        const improvedFast = compared
          ? compared.filter(
              (r) =>
                r.name.startsWith("local_fast |") && r.head[0] <= r.base[0],
            ).length
          : fastKeys.length;
        const fastMaxP50 = Math.max(
          ...fastKeys.map((k) => head.timings[k]!.tuple[0]),
        );
        kpis.push({
          label: `Fast-Typing (${fastKeys.length})`,
          value: isAB
            ? `${improvedFast} / ${fastKeys.length}`
            : `${fastMaxP50.toFixed(2)} ms`,
          sub: isAB
            ? `p50 tied or faster vs ${base!.label}`
            : "max p50 across 5ms/key queries",
          tone: "neutral",
        });
      }

      if (head.typingFrames) {
        const baseFrame = base?.typingFrames?.p95;
        const delta =
          baseFrame !== undefined ? head.typingFrames.p95 - baseFrame : 0;
        kpis.push({
          label: "Busy-Canvas Frames",
          value: `${head.typingFrames.p95.toFixed(2)} ms`,
          sub:
            baseFrame !== undefined
              ? `p95 vs ${baseFrame.toFixed(2)} ms · >16.7ms: ${head.typingFrames.over16_7}`
              : `p50 ${head.typingFrames.p50.toFixed(2)} ms · >16.7ms: ${head.typingFrames.over16_7}`,
          tone: delta > 1.5 ? "bad" : "good",
        });
      } else if (head.heapMedianMiB !== undefined) {
        kpis.push({
          label: "Service Worker Heap",
          value: `${head.heapMedianMiB.toFixed(2)} MiB`,
          sub: base?.heapMedianMiB
            ? `vs ${base.heapMedianMiB.toFixed(2)} MiB (${base.label})`
            : "median Runtime.getHeapUsage",
          tone: "neutral",
        });
      }

      const okHead = head.correctness.filter(
        (c) => c.searchBangsRank === 1 && c.extensionsRank > 0 && c.githubHost,
      ).length;
      const notes: string[] = [
        ...(advisory ? [advisory] : []),
        `${metadata.cpu} · ${metadata.os} · Chromium ${metadata.chromium} · Bun ${metadata.bun}`,
        ...aggregated.flatMap((v) =>
          Object.entries(v.timings)
            .filter(([, t]) => t.failures)
            .map(([name, t]) => `${v.label} · ${name}: ${t.failures} failed`),
        ),
        `Seed (${seedInfo.source}): ${seedInfo.urls} URLs, ${seedInfo.visits} visits, ${seedInfo.bookmarks} bookmarks`,
      ];
      if (head.heapMedianMiB !== undefined) {
        notes.push(
          `SW heap: ${head.heapMedianMiB} MiB${base?.heapMedianMiB !== undefined ? ` vs ${base.heapMedianMiB} MiB` : ""}`,
        );
      }
      if (head.scrollFrames) {
        notes.push(
          `Scroll frames p95: ${base?.scrollFrames ? base.scrollFrames.p95 + " → " : ""}${head.scrollFrames.p95} ms (moved ${head.scrollFrames.movedCount}/${head.correctness.length})`,
        );
      }
      if (head.usage) {
        notes.push(
          `Usage: used p50=${base?.usage ? base.usage.used[0] + " → " : ""}${head.usage.used[0]}ms · write p50=${base?.usage ? base.usage.write[0] + " → " : ""}${head.usage.write[0]}ms · store=${base?.usage ? base.usage.storedKb + " → " : ""}${head.usage.storedKb}kB · batch=${head.usage.batchingPassed}`,
        );
      }
      notes.push(`Correctness: ${okHead}/${head.correctness.length}`);

      const regCount = compared
        ? compared.filter((r) => r.regression).length
        : 0;
      const impCount = compared ? compared.filter((r) => r.improved).length : 0;

      return {
        tier: "tier2",
        title: isAB
          ? `Tier-2 Browser A/B: ${base!.label} vs ${head.label}`
          : `Tier-2 Browser Perf (${head.label})`,
        subtitle: `${advisory ? "Advisory · " : ""}${schedule.length} session(s) · n = ${args.sessions * args.samples}/variant · suite=${args.suite}`,
        baseLabel: isAB ? `${base!.label} (${base!.commit})` : undefined,
        headLabel: `${head.label} (${head.commit})`,
        kpis,
        scenarios: scenariosOut,
        notes,
        summary: {
          regressions: regCount,
          improved: impCount,
          total: scenariosOut.length,
          correctness: `${okHead}/${head.correctness.length}`,
        },
      };
    };

    // ---- Print report ----
    console.log("");
    let compared: ComparisonRow[] | undefined;
    let regCount = 0;
    let correctnessFailed = false;
    let usageFailed = false;

    if (aggregated.length === 2) {
      const [a, b] = aggregated;
      const aSessions = resultsByVariant["A"]!;
      const bSessions = resultsByVariant["B"]!;
      const keys = Object.keys(a!.timings);
      compared = keys.map((k) => {
        const pairs = aSessions.flatMap((sa, idx) => {
          const baseline = sa.timings[k]?.ok ?? [];
          const target = bSessions[idx]?.timings[k]?.ok ?? [];
          if (!baseline.length || !target.length) return [];
          return [{ baseMs: median(baseline), headMs: median(target) }];
        });
        const left = a!.timings[k]!,
          right = b!.timings[k]!;
        const complete =
          pairs.length === args.sessions &&
          !left.failures &&
          !right.failures &&
          args.samples >= 4;
        return browserComparison(k, left.tuple, right.tuple, pairs, complete);
      });
      const rows = compared.map((r) => {
        const failA = a!.timings[r.name]?.failures ?? 0;
        const failB = b!.timings[r.name]?.failures ?? 0;
        return [
          r.name,
          formatPair(r.base, "ms"),
          formatPair(r.head, "ms"),
          r.invalid ? "-" : formatSignedDelta(r.p50DeltaMs, "ms"),
          r.invalid ? "-" : formatSigned(r.p50DeltaPercent, "%"),
          failA || failB ? `${failA}/${failB}` : "0",
          verdict(r),
        ];
      });
      console.log(
        formatTable(
          [
            "Scenario",
            `A: ${a!.label} (p50/p95)`,
            `B: ${b!.label} (p50/p95)`,
            "p50 Δ",
            "p50 %",
            "Fail",
            "Status",
          ],
          rows,
          [false, true, true, true, true, true, false],
        ),
      );
      regCount = compared.filter((r) => r.regression).length;
      const impCount = compared.filter((r) => r.improved).length;
      console.log(
        `\nSummary: ${regCount} regression(s), ${impCount} faster, ${compared.filter((r) => r.investigate).length} to investigate, ${compared.filter((r) => r.tailWarning).length} p95 warning(s) across ${compared.length} scenarios.`,
      );
    } else {
      const a = aggregated[0]!;
      const rows = Object.entries(a.timings).map(([k, { tuple, failures }]) => [
        k,
        tuple[3] ? `${tuple[0].toFixed(2)} ms` : "INVALID",
        tuple[3] ? `${tuple[1].toFixed(2)} ms` : "INVALID",
        tuple[3] ? `${tuple[2].toFixed(2)} ms` : "INVALID",
        String(tuple[3]),
        failures ? `${failures} fail` : "0",
      ]);
      console.log(
        formatTable(["Scenario", "p50", "p95", "max", "n", "Fail"], rows, [
          false,
          true,
          true,
          true,
          true,
          true,
        ]),
      );
    }

    for (const v of aggregated) {
      const parts: string[] = [`[${v.label}]`];
      if (v.typingFrames) {
        parts.push(
          `typing frames p50/p95/p99=${v.typingFrames.p50}/${v.typingFrames.p95}/${v.typingFrames.p99}ms (>16.7ms: ${v.typingFrames.over16_7})`,
        );
      }
      if (v.scrollFrames) {
        parts.push(
          `scroll frames p95=${v.scrollFrames.p95}ms (moved ${v.scrollFrames.movedCount}/${v.correctness.length})`,
        );
      }
      if (v.heapMedianMiB !== undefined) {
        parts.push(`SW heap=${v.heapMedianMiB} MiB`);
      }
      if (v.usage) {
        parts.push(
          `usage: used p50=${v.usage.used[0]}ms write p50=${v.usage.write[0]}ms store=${v.usage.storedKb}kB batch=${v.usage.batchingPassed}`,
        );
        const [passed, total] = v.usage.batchingPassed.split("/").map(Number);
        if (
          v === aggregated[aggregated.length - 1] &&
          (passed ?? 0) < (total ?? 1)
        ) {
          usageFailed = true;
        }
      }
      const okCorrect = v.correctness.filter(
        (c) => c.searchBangsRank === 1 && c.extensionsRank > 0 && c.githubHost,
      ).length;
      if (okCorrect < v.correctness.length) correctnessFailed = true;
      parts.push(`correctness=${okCorrect}/${v.correctness.length}`);
      console.log(parts.join(" · "));
    }

    const visual = buildTier2Visual(compared);

    if (args.html) {
      mkdirSync(dirname(args.html), { recursive: true });
      await Bun.write(args.html, renderHtmlReport(visual));
      console.log(`\nWrote HTML visual -> ${args.html}`);
    }

    if (args.out) {
      mkdirSync(dirname(args.out), { recursive: true });
      const report = {
        date: new Date().toISOString().slice(0, 10),
        format:
          "Milliseconds as [p50, p95, max, n]. p50 is median, p95 uses nearest rank.",
        environment: metadata,
        suite: args.suite,
        sessionsPerVariant: args.sessions,
        samplesPerSession: args.samples,
        dataset: {
          source: seedInfo.source,
          urls: seedInfo.urls,
          visits: seedInfo.visits,
          bookmarks: seedInfo.bookmarks,
          integrityCheck: seedInfo.integrityCheck,
        },
        variants: aggregated,
        compared,
        visual,
      };
      await Bun.write(args.out, JSON.stringify(report, null, 2) + "\n");
      console.log(`Wrote JSON report -> ${args.out}`);
    }
    console.log("");

    if (invalid)
      console.error("INVALID: required scenarios have no valid samples.");
    if (
      (invalid || regCount > 0 || correctnessFailed || usageFailed) &&
      !args.noFail
    ) {
      process.exitCode = 1;
    }
  } finally {
    cleanup();
  }
};

await main();
