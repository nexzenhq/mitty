# Development log

A running log of performance audits and improvements. Add each new audit as a
dated entry at the top, with its summary data in `bench/<date>-<slug>.json` so
later runs can be compared against it.

When comparing, use the same harness and machine class. The harness is
described in [`bench/HARNESS.md`](bench/HARNESS.md). The numbers below come
from instrumented builds, so they are not directly comparable with timings from
a different setup.

## 2026-12-07: Typo-tolerant search fixes

- **Data:** [`bench/2026-12-07-fuzzy-search-fixes.json`](bench/2026-12-07-fuzzy-search-fixes.json)
- **Builds:** main `aaee9fb` versus fuzzy-search `980ba35`
- **Setup:** Same headful Chromium 159 and machine, six sessions per variant, alternating A/C and C/A, at least 48 valid samples for all 38 scenarios. 3662/3664 attempts succeeded, including 192 verified cold restarts.
- **Dataset:** 18338 URLs, 46430 visits, 136 bookmarks, 8177 vocabulary words in C. Shared-read seed passed SQLite integrity checks with Chrome open.

22/38 scenarios meet the harness regression rule against A, versus 26/38 in the first run. C's p95 improved over first-run B in 17/38 scenarios. The JSON lists every tuple, flag and B delta. Cross-run comparisons include scheduling noise and a seed increase of 15 URLs and 81 visits.

Two local render attempts failed and remain in the report. An additional fresh A/C pair collected eight attempts per variant for the affected scenario. Heap and frame aggregates still use the original six sessions.

Heap medians were 20.43 MiB in A and 15.65 MiB in C without forced GC. Busy-canvas typing frame p50/p95/p99 was 6.1/6.2/6.5 ms in A and 6.1/6.2/6.45 ms in C. All six C sessions returned Search Bangs at rank 1, Extensions at rank 16, and the requested host for the three typo checks.

Two additional warm C sessions profiled 30 queries per fixture at 100 us. Ranking functions account for 60.26% of self sampled time, `searchHistory`/`query` for 5.69%, and idle for 28.6%. Idle includes Chrome API waits and automation gaps; CPU sampling cannot separate them. Top functions and both profiles' summaries are in the report.

Preliminary attempts were discarded after correcting CDP selection and diagnostic placement. Every final session verified a complete snapshot. Builds stayed in temporary copies; seed, profiles, copies and harness were deleted before commit.

## 2026-12-07: Typo-tolerant search

- **Data:** [`bench/2026-12-07-fuzzy-search.json`](bench/2026-12-07-fuzzy-search.json)
- **Builds:** main `aaee9fb` versus fuzzy-search `a2d6cfa`
- **Setup:** Playwright 1.65.2 Chromium 159, headful, Windows, GTX 1050 Ti at 165 Hz, 1440x900 viewport. Six sessions per variant, alternating A/B and B/A, 48 attempts per timing scenario.
- **Dataset:** 18323 URLs, 46349 visits, 136 bookmarks, 8176 vocabulary tokens in B.

**Verdict:** 26 of 38 timing scenarios meet the harness regression rule, a p95 increase over 2 ms or 10%, excluding deltas below 0.2 ms. 0 failed attempts out of 3648. The full report lists every tuple, delta and flag.

| Selected metric, p95          | A        | B        |
| ----------------------------- | -------- | -------- |
| worker_scoped bangs `yuotube` | 90.2 ms  | 140.6 ms |
| worker_scoped bangs `t3`      | 9 ms     | 80.7 ms  |
| worker_cold `github`          | 480.1 ms | 471.2 ms |
| worker_cold `gihub`           | 351.1 ms | 366.6 ms |

Worker heap used after warm-up rose from 24.73 MiB to 27.46 MiB, medians of six CDP readings. Busy-canvas typing frame p95 was 6.2 ms in A and 6.2 ms in B.

All six B sessions put Search Bangs first for `searh bangs`, Extensions at rank 16 for `extentions`, and found the requested GitHub host for `gihub`.

Likely costs in `ranking.ts` are `looseMatches` and `nearPrefix` repeatedly tokenizing and checking Bangs candidates, including words below the typo threshold; `typoHits` scanning the vocabulary for new typed words; `prefixTypos` allocating dynamic-programming rows; `typosIn` checking token ids per history entry; `textFields` and `tokenIds` rebuilding snapshot fields; and `matchRanges` calculating title highlights during rendering. These are suspects from the diff and scenario pattern, not function-level CPU measurements.

At the user's request Chrome stayed open. SQLite backup was blocked, so the frozen History copy used shared-read file access and passed `integrity_check`. All sessions used that one seed. Regular Chrome may add scheduling noise. Two separate diagnostic sessions confirmed complete session snapshots. Builds and instrumentation stayed in temporary copies; seed, profiles and copies were deleted afterward.

## 2026-12-06: Legacy code (vanilla JS) vs WXT version

- **Report (charts):** https://y010wtzqppvz.postplan.dev/v/1
- **Data:** [`bench/2026-12-06-wxt-migration.json`](bench/2026-12-06-wxt-migration.json)
- **Builds:** Legacy `170f04c`, WXT `51593ba` (#1)
- **Setup:** Playwright Chromium 159, Windows, GTX 1050 Ti at 165 Hz, about
  15.2k history rows and 136 bookmarks, n=3 to 6 sessions per build

**Verdict:** no regression. Warm search is the same or faster, startup is
faster, memory and snapshot size are unchanged, and frame times are unchanged.

| Metric (median)                       | Legacy     | WXT        |
| ------------------------------------- | ---------- | ---------- |
| Warm `github` search, results shown   | 18.4 ms    | 11.1 ms    |
| Search after worker restart           | 11.3 ms    | 12.3 ms    |
| Worker handler ready, fresh profile   | 46.0 ms    | 8.3 ms     |
| Snapshot restore, worker CPU per wake | 66.9 ms    | 67.8 ms    |
| Fallback window open to focused       | 434 ms     | 249 ms     |
| `background.js` / `overlay.js`        | 34 / 30 kB | 18 / 18 kB |
| Worker heap, index loaded             | 28.2 MiB   | 27.5 MiB   |
| Frame p95, typing and scrolling       | 6.2 ms     | 6.2 ms     |

**Shipped from this audit** (`2feaf9a`):

- Missing blur fix: no opacity fade on the scrim, and the panel mounts on
  `<html>`. Blur failures on pages that style `body` went from 12/12 to 0/12.
- Parallel tab, bookmark, history and command lookups: warm `github` worker
  time 8.15 to 5.30 ms.
- One adopted stylesheet reused across reopens: reopen 21.5 to 17.1 ms.

**Rejected:** keeping only the top 300 history matches (fresh-profile first
query went from 14.6 to 96.9 ms) and a smaller shadow (no measurable gain).

**Next up:** skip the snapshot restore on worker wakes that never open the
palette (up to about 67 ms CPU per wake), and skip snapshot writes when nothing
changed (about 16 ms each).

**Gaps:** differences under about 5 ms with overlapping ranges are not
established. Page visit to worker wake time, integrated GPUs and 60 Hz displays
were not measured.
