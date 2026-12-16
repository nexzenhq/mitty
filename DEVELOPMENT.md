# Performance log

Use [the benchmark guide](bench/HARNESS.md) to run a comparison and chart the results. Start here if you want to know what we tried and what changed.

## December 7, 2026

### Typo-tolerant search

Both builds put Search Bangs first for `searh bangs`, found GitHub for `gihub` and ranked Extensions 16th for `extentions`. Searching bangs got slower, even for an exact trigger.

| Build against main `aaee9fb`                                          | Scenarios flagged by the original p95 rule |
| --------------------------------------------------------------------- | ------------------------------------------ |
| [First pass](bench/2026-12-07-fuzzy-search.json) `a2d6cfa`            | 26 of 38                                   |
| [Follow-up fixes](bench/2026-12-07-fuzzy-search-fixes.json) `980ba35` | 22 of 38                                   |

In the first pass, p95 for `t3` rose from 9 to 80.7 ms. For `yuotube` it rose from 90.2 to 140.6 ms. Typing frames held at 6.2 ms p95.

Start with ranking if you revisit this. Ranking functions accounted for 60% of sampled CPU self time in two follow-up profiles. The history snapshot changed slightly between runs, so compare each build with its own main baseline.

These audits flagged p95 increases above 2 ms or 10% and ignored changes below 0.2 ms. The current benchmark uses p50 and checks agreement across sessions.

## December 6, 2026

### Learned ranking

[Usage storage and ranking results](bench/2026-12-06-learned-ranking.json)

With a full store, `f9193b1` saved five picks in one write across all six sessions. But it kept the newest pick in only three. Rounding timestamps up made older picks look newer than the one the user had just made.

`0032237` rounded timestamps down and kept the newest pick in all six sessions.

### Migration to WXT

[Migration results](bench/2026-12-06-wxt-migration.json) · [Charts](https://y010wtzqppvz.postplan.dev/v/1)

| Metric                                          | Vanilla JS `170f04c` | WXT `51593ba` |
| ----------------------------------------------- | -------------------: | ------------: |
| Warm `github` search to visible results, median |              18.4 ms |       11.1 ms |
| Worker ready on a fresh profile, median         |              46.0 ms |        8.3 ms |
| Fallback window open to focus, median           |               434 ms |        249 ms |
| Typing and scrolling frames, p95                |               6.2 ms |        6.2 ms |

In `2feaf9a`, parallel lookups cut warm `github` worker time from 8.15 to 5.30 ms. Reusing one stylesheet cut reopen time from 21.5 to 17.1 ms. Mounting the panel on `<html>` and removing the scrim fade fixed blur on all 12 test pages.

We dropped the 300-match history cap. It pushed the first query on a fresh profile from 14.6 to 96.9 ms. A smaller shadow made no measurable difference.

## Add an audit

Put the newest entry first. Link the results in `bench/YYYY-MM-DD-short-name.json`. Name both commits, summarize what changed and note anything that limits the comparison. Keep the machine, dataset and benchmark version consistent across builds.
