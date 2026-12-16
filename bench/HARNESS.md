# Bench Harness

Mitty uses a two-tier benchmarking workflow to measure performance (perf):

1. **Tier 1 (`bun run bench`):** Fast (~1.5s single, ~12s A/B), zero-browser Bun microbenchmarks in [bench/scripts/bench.ts](scripts/bench.ts) running against the real background/palette modules on a deterministic synthetic dataset (~18.3k history URLs, 136 bookmarks, 13.5k bangs, saturated learned usage). Verdicts are driven by p50 (and consistent direction across A/B pairs), with batched µs/op precision for sub-millisecond palette paths and non-zero exit on regressions:
   ```sh
   bun run bench --base main                        # alternating A,B,B,A subprocess A/B (~12s)
   bun run bench --base main --html /tmp/bench.html # A/B + dark-mode HTML visual report
   bun run bench --filter palette                   # sub-second filtered iteration
   bun run bench --save && bun run bench --compare  # quick local snapshot diff
   ```
2. **Tier 2 (`bun run bench:browser`):** Scripted Playwright Chromium harness in [bench/scripts/browser.ts](scripts/browser.ts) automating the full browser methodology below (interleaved A/B builds in temp dirs, per-scenario warm-up before timing, CDP `ServiceWorker.stopWorker` cold starts, busy-canvas typing/scroll frames, SW heap, saturated usage batching, add-ons, and correctness checks):
   - One-time setup (isolated in `bench/`, keeps root `node_modules` lean):
     ```sh
     bun install --cwd bench --frozen-lockfile && (cd bench && bunx playwright install chromium)
     ```
   - Usage:
     ```sh
     bun run bench:browser                                           # quick single-build check (WORKTREE)
     bun run bench:browser --base main --head WORKTREE               # quick A/B (2 sessions/variant)
     bun run bench:browser --base main --head HEAD --full            # full A/B (6 sessions/variant, n=48)
     bun run bench:browser --base main --html /tmp/browser.html      # A/B + dark-mode HTML visual report
     bun run bench:browser --chrome-history --base main              # snapshot local Chrome Default history
     bun run bench:browser --seed /path/to/seed --out bench/out.json # use frozen real Chrome seed
     ```
   - Any saved Tier-1 or Tier-2 JSON report can also be converted to an HTML visual anytime via `bun bench/scripts/report.ts <report.json> [out.html]`.
   - Build-time instrumentation uses `MITTY_PERF=1` (`__MITTY_PERF__` in `wxt.config.ts`, stripped to 0 bytes in normal builds). Older commits without `__MITTY_PERF__` are automatically patched in their temporary copy.

---

## Focused browser suites

```sh
bun run bench:browser --suite worker --base main --full
bun run bench:browser --suite ui --base main --full
```

- **worker** measures 11 warm, unscoped queries directly in the service worker. Use it for search and ranking changes. Use `core` for scoped queries and cold restarts.
- **ui** measures the last keystroke to rendered results for `newta`, `>set`, `gihub` and `github` at 35 and 5 ms per key, plus panel opening. It also measures typing and scrolling frames on a busy page unless you pass `--no-frames`.

Both keep correctness checks and worker heap diagnostics. Omitting `--full` gives a quick advisory run. Add `--chrome-history` to use local Chrome history. Use `--suite all` for broader coverage including add-ons and usage writes.

### Validation and limits

On Ard-PC, we tested instrumented production builds of `9ccaf22` using a frozen real Chrome history snapshot within each suite. Each suite ran two identical-build controls (A/A) and one comparison with delays added only to B (A/B). Each run used six session pairs and targeted 48 samples per side per scenario. The delay injections were temporary and are absent from these commands.

| Suite  | False regression or speedup verdicts across both controls | Detected 2, 5 or 10 ms delays | Detected 0.5 ms delays |
| ------ | --------------------------------------------------------- | ----------------------------- | ---------------------- |
| Worker | 0                                                         | 6 of 6                        | 0 of 2                 |
| UI     | 0                                                         | 7 of 7                        | 0 of 2                 |

These results apply to the tested queries on one machine. They do not establish a universal 2 ms detection limit. The 15% threshold also depends on baseline latency. UI delay targets were not independently timed. The intended 10 ms panel delay moved the measured median by 5.6 ms.

Both UI controls flagged fast `>set` for investigation, and one panel-open sample failed. Worker controls also produced p95 warnings. Repeat noisy scenarios before attributing a change to code. Treat frame pacing and heap as diagnostics outside the latency verdicts.

## Reading current reports

- A/B runs pool individual samples for p50 and p95. A material p50 change exceeds 15% and reaches 0.35 ms (5 µs for micro-operations). Tier 1 requires all pairs to agree on direction across at least two pairs. Saved snapshots have no pairing check.
- Browser runs rotate workload order identically within each pair and discard the first panel reopen. Quick comparisons are advisory. Use `--full` for timing verdicts. Each scenario needs six or more complete session pairs, at least four samples per session, no failures, at least 0.2 ms in the same direction in every pair, and a material change in at least two thirds of the pairs as well as overall. Otherwise a material pooled change gets **INVESTIGATE** in either direction. JSON includes `compared[].sessionPairs` for auditing median variation. This rule is a heuristic, not a statistical significance test.
- **INVALID** means a required timing has zero successful samples on either side. The browser runner exits nonzero by default. **p95!** is advisory and requires at least 40 samples per side. Check failure counts and repeat flagged runs on an idle machine.
- Use `--build` for fresh worktree bundle sizes. Other runs omit them. Use `--save` without `--base` for a reusable Tier 1 snapshot. Comparing against it warns about changed environments, datasets and scenario coverage.
- For release history, run `bun run bench:browser --full --head HEAD --out <release>.json` on the same machine with the same seed. Keep the JSON for each release. Compare CPU, OS, Bun, Chromium, headless mode and dataset hash before interpreting trends. Use the same harness version for both builds when confirming a change.

## Methodology (how `bench/*.json` numbers were measured)

How mitty's p50/p95/p99 numbers in `bench/*.json` were measured. Every past run used a Playwright Chromium on one Windows machine with a copy of real browsing history.

Runs so far:

| Report                                                             | What it compared                                                                                                  |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| [2026-12-06-wxt-migration.json](2026-12-06-wxt-migration.json)     | Legacy vanilla JS vs WXT, plus prototypes. Timings are `[median, min, max, n]`; frames are p50/p95/p99.           |
| [2026-12-06-learned-ranking.json](2026-12-06-learned-ranking.json) | `main` vs learned ranking (empty and saturated usage), then the usage save fix. Timings are `[p50, p95, max, n]`. |

## Setup

| Thing    | Value                                                                         |
| -------- | ----------------------------------------------------------------------------- |
| Browser  | Playwright 1.65.2, bundled Chromium 159.0.8154.6 (revision 1255), **headful** |
| Runtime  | Node 22.20, bun 1.4.2, WXT 0.21.5, Vite 8.4.1                                 |
| Machine  | Windows, GTX 1050 Ti, 1920x1080 at 165 Hz (6.06 ms frame)                     |
| Viewport | 1440x900                                                                      |

Playwright isn't a mitty dependency. Install it next to the harness and pin the version so the Chromium revision matches.

Launch each session with its own throwaway profile:

```js
const ctx = await chromium.launchPersistentContext(profileDir, {
  channel: "chromium",
  headless: false,
  viewport: { width: 1440, height: 900 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    "--disable-background-networking",
    "--no-first-run",
    "--no-default-browser-check",
  ],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
const origin = sw.url().replace(/\/background\.js$/, ""); // chrome-extension://<id>
```

Open `${origin}/manifest.json` in a page and use it as the **control page**. It can call `chrome.runtime.sendMessage` and `chrome.scripting` like the palette does.

## Builds under test

Never instrument the working tree.

1. Get each ref into its own temporary directory, with `git worktree add --detach` or `git archive`.
2. Copy `lib`, `entrypoints`, `assets`, `public`, the package and config files and `bun.lock`. Link `node_modules` with a junction or symlink, or install it.
3. Apply the instrumentation below to that copy, then run `bun run build`.
4. Load `<copy>/.output/chrome-mv3`.

The instrumentation edits are string replacements, so they only work once. Recopy the source before re-instrumenting. Normalize CRLF line endings first, or the replacements miss on Windows.

## Local Chrome history

Use `--chrome-history` for the local Chrome Default profile or `--chrome-history "/path/to/Profile 1"` for a specific profile directory. The harness snapshots only History and its SQLite journals in a temporary directory and checks integrity before reusing it for every session. It never launches the source profile. If Chrome locks or changes the database during copying, close Chrome and retry. Synthetic data remains the default. Use `--seed` separately for an existing frozen dataset that may also contain bookmarks.

## Profile seeding

1. With Chrome closed, copy `User Data/Default/History` and `User Data/Default/Bookmarks` into a frozen `seed/` folder. Keep the seed for the whole comparison. Recreating it later changes the dataset (each report records URL, visit and bookmark counts).
2. For every browser session, make a fresh profile, create `Default/`, and copy both seed files in **before** launch. Nothing else is copied: no cookies, passwords or `Local State`.
3. Warm the index before timing anything:
   - inject `overlay.js` into a routed page
   - wait 500 ms
   - run each query once: `github`, `react hooks`, `a`, `newta`, `>`, `>set`
4. Delete the seed and all profiles when done. They hold real browsing data.

Record the dataset with a small helper that opens the copied History SQLite read-only and counts `urls` and `visits`, plus the URL nodes in Bookmarks. Chromium expires old rows on launch, so the indexed count is lower than the SQLite count.

### Saturated usage

To test learned ranking at its caps, write `chrome.storage.local.usage` from the control page, then restart the worker so it loads it.

- **Keys**: 500 real history URLs from `chrome.history.search`. They live only in the profile; never write them to results.
- **Items**: item `i` has `n = 1 + i % 30` and `last = now - i * 60_000`.
- **Queries**: 500 of them. Query `i` is
  - a prefix, `["github", "react hooks", "newtab", "a"][i % 4]`
  - plus a word, `["guide", "reference", "docs", "tutorial", "examples"][floor(i / 4) % 5]`
  - plus `floor(i / 20)`

  Shared prefixes make `queryPicks` scan real matches.

- **Picks**: pick `j` of query `i` uses key `(i * 7 + j) % 500`, with `n = j + 1` and `last = now - j * 3_600_000`. There are 5 picks per query in the current format (`{ v: 2, keys, items, picks }`), or 20 to reproduce the first format.
- **Timed `used` calls** update an existing item and query, so the timing doesn't also include pruning.

## Metrics

| Metric        | Start                                                                | Stop                                                                                               |
| ------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `local`       | input value first equals the full query (capturing `input` listener) | first `MutationObserver` call on `.results` after that query's rows render                         |
| `worker`      | `performance.now()` at `runtime.onMessage` listener entry            | just before `reply(result)`                                                                        |
| `open`        | in-page, just before `window.__mittyPanel.open()`                    | input focused, rows non-empty, two more rAF frames. Over 300 ms counts as a failure, not a sample. |
| `used`        | listener entry for `{ type: "used" }`                                | `recordUse()` resolves (memory update only)                                                        |
| `write`       | debounce callback, before `pack(usage)`                              | `storage.local.set` resolves (excludes the 1 s debounce)                                           |
| cold `worker` | restart the worker (below), then send `query: github`                | same as `worker`, so it includes the cold `loadUsage` read                                         |
| frames        | rAF loop during a workload                                           | per-frame interval, first interval dropped                                                         |

How each one is instrumented in the build copy:

- **`local`**: add `window.__perfRendered = q;` right before the local `render()` in `refresh()` (`lib/palette/palette.ts`). Install the listener and observer with `chrome.scripting.executeScript` in the extension's isolated world, since the marker lives there. Pass the function itself, not a wrapper that returns it.
  - **Per sample**: fill `zzbenchmarkreset`, wait 80 ms. Fill `""`, wait 80 ms. Type with `pressSequentially` at 35 ms per key, or 5 ms for "fast typing". Wait 100 ms, then read the result.
  - **Stop condition**: only stop when both the input value and `__perfRendered` equal the query. Matching the row text breaks once labels are appended.
- **`worker`**: wrap the reply in `entrypoints/background.ts`: compute the elapsed time, push `{ type, q, ms }` onto a global array, then call `reply`. This includes all async work after listener entry and excludes worker launch.
- **`open`**: open on the empty query once and let it settle for 150 ms. Then repeat: Escape, reopen, measure. The migration report timed from the Node side instead, so its number includes automation transport. Don't compare the two.
- **`used` and `write`**:
  - **Counters**: count writes and keep rejected writes separately.
  - **Waits**: poll for `used` up to 100 times at 5 ms, and for a save up to 200 times at 10 ms.
  - **Batching check**: 5 picks within 1 s must give exactly 1 write after an 1100 ms wait.
- **Cold restart**: set `globalThis.__boot = Math.random()` at worker start.
  1. Enable the CDP `ServiceWorker` domain.
  2. Find the running version for `background.js`.
  3. Read `__boot`.
  4. Call `ServiceWorker.stopWorker` and wait 100 ms.
  5. Send the query.
  6. **Assert `__boot` changed.** Don't wait for Playwright's `serviceworker` event; it doesn't fire again after a CDP stop.
- **Frames (p50/p95/p99)**:
  - **Sampler**: `last = performance.now()`. On each rAF, record `ts - last` and set `last = ts`. Drop the first interval.
  - **Report per session**: p50, p95, p99, and counts over 16.7 ms and 33 ms. Then take the median across sessions.
  - **Typing workload**: type `github` at 110 ms per key, then Ctrl+A and Backspace. Do it 3 times.
  - **Scroll workload**:
    1. Clear the input and settle for 150 ms.
    2. Type `a` and settle for 450 ms.
    3. Reset `scrollTop` to 0.
    4. Send 60 arrow keys 40 ms apart: ArrowDown when `j % 40 < 20`, otherwise ArrowUp. Plain ArrowDown stops moving at the last row.
    5. Record the scroll positions to prove the list actually moved.
  - **Pages**: a busy local page (a 1920x1080 canvas animating 100 circles), and a muted, looping YouTube video given 5 s to settle.
  - **CDP trace**: sum Paint, RasterTask, CompositeLayers, DrawFrame and UpdateLayerTree.

## Sampling and stats

- **Sessions**: one browser at a time. 6 sessions per variant, 8 samples per scenario per session, so 48 samples. Use 40 or more whenever you report p95.
- **Order**: rotate the variants across sessions:
  1. A, B, C
  2. B, C, A
  3. C, A, B

  Then repeat the cycle.

- **Pooling**: pool samples across sessions for timings. Frame percentiles are worked out per session first, then the median across sessions is taken.
- **Percentiles**: p50 is the median, averaging the middle two when `n` is even. p95 and p99 use nearest rank: the value at sorted index `ceil(p * n) - 1`.
  - The migration frame sampler used `min(n - 1, floor(p * n))`. That is one rank higher when `p * n` is a whole number, so prefer nearest rank from now on.
- **Format**: `[p50, p95, max, n]`, in ms rounded to 2 decimals. Sizes are UTF-8 JSON bytes / 1000.
- **Failures**: keep failed attempts as `ms: null` with a reason. Report attempt and timeout counts. Never average them in.
- **Regression flag**: a p95 delta over 2 ms **or** over 10%. Deltas under about 0.2 ms are at the timer's resolution, so don't call them regressions.

## Fake Google suggestions

Use these for checking where suggestions land and that the selection holds; live Google is often blocked in test runs. Before navigating to `panel.html`, add a `page.addInitScript` that wraps `chrome.runtime.sendMessage`. For `{ type: "suggest", q }` with a non-empty `q`, resolve `[q + " tutorial", q + " help"]` after 600 to 900 ms. Forward every other message unchanged. The perf runs themselves never used this.

## Gotchas

- **`EPERM` from `bun install` or WXT's Jiti cache.** Pointing `TEMP`, `TMP` and `BUN_TMPDIR` at a local folder didn't fix it; running the install with elevated access did. For the build, set `JITI_FS_CACHE=false`.
- **Missing `.wxt/tsconfig.json`** after a failed install shows up as alias and type errors. A successful install or build regenerates it.
- **T3 preview tools reject `about:` and `chrome:` URLs.** Use standalone Playwright.
- **Boundaries changed between reports.** Migration `open` includes automation transport; later `open` starts in the page. `used` before `f9193b1` includes the storage write; after it, it doesn't. Only compare variants measured in the same run.
- **Real network.** YouTube and Google can be blocked (`ERR_NETWORK_ACCESS_DENIED`); rerun, or use fixtures.
- **Noise.** With n of 3 to 6, differences under about 5 ms with overlapping ranges mean nothing. Even at n = 48, single p95 tails jump by 10 to 15 ms between runs while p50 holds.

## Privacy

Results hold only query names from the fixtures, timings, counts, sizes, ranks and pass/fail. While a run is going, the seed, the profiles and saturated usage contain real URLs. Compare results in memory and delete all of it afterwards. Never log result rows from a seeded profile.
