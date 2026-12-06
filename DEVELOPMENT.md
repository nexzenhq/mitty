# Development log

A running log of performance audits and improvements. Add each new audit as a
dated entry at the top, with its summary data in `perf/<date>-<slug>.json` so
later runs can be compared against it.

When comparing, use the same harness and machine class. The harness is
described in [`perf/HARNESS.md`](perf/HARNESS.md). The numbers below come
from instrumented builds, so they are not directly comparable with timings from
a different setup.

## 2026-12-06: Legacy code (vanilla JS) vs WXT version

- **Report (charts):** https://y010wtzqppvz.postplan.dev/v/1
- **Data:** [`perf/2026-12-06-wxt-migration.json`](perf/2026-12-06-wxt-migration.json)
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
