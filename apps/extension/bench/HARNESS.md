# Benchmarks

Start with Bun while iterating. Use Chromium to check what users experience.

| What changed                             | Command                                |
| ---------------------------------------- | -------------------------------------- |
| Search, ranking, parsing or calculations | `bun run bench`                        |
| Warm background queries                  | `bun run bench:browser --suite worker` |
| Typing, panel opening or scrolling       | `bun run bench:browser --suite ui`     |
| Scoped search or cold worker starts      | `bun run bench:browser --suite core`   |
| Calculator add-ons                       | `bun run bench:browser --suite addons` |
| Learned ranking and storage writes       | `bun run bench:browser --suite usage`  |
| Full browser audit                       | `bun run bench:browser --full`         |

Install Playwright once per machine from the repo root.

```sh
bun install --cwd apps/extension/bench --frozen-lockfile
(cd apps/extension/bench && bunx playwright install chromium)
```

## Compare changes

Use `--base main` to compare main with the working tree. Refs from before the monorepo work too. For a merged PR, use the pre-merge commit as the base and pass the PR commit with `--head` in Chromium.

```sh
bun run bench --base main --filter palette --save /tmp/palette.json
bun run bench:browser --suite worker --base main --full --chrome-history --out /tmp/worker.json
```

- Use quick browser runs while iterating. Add `--full` for a verdict on the selected suite.
- Prefer one dedicated machine for browser comparisons. Use the same machine and dataset for both builds. The default is synthetic. Use `--chrome-history` only with permission and keep browsing data on that machine.
- Run comparisons one at a time. Let the script finish before reading its output.
- Pass `--help` to either command for more options.

## Read the results

Lead with p50 for typical latency. Check p95 for occasional stalls and frame times for typing or scrolling stutter. With 16 samples, p95 is the single worst measurement.

`REGRESS` and `FASTER` mark changes that passed the verdict rules. Repeat `INVESTIGATE` cases before drawing conclusions. `INVALID` means a required timing had no successful samples.

On our benchmark machine, the browser tests flagged all 13 cases with intended delays of 2, 5 or 10 ms. None of the four 0.5 ms cases triggered a regression verdict. Treat small differences cautiously.

## Show the comparison

The testing agent runs the benchmarks and returns the raw JSON to the main orchestrating agent. Use `--save` for Bun and `--out` for Chromium. If the agents work on different machines, send the measured rows and run metadata directly. A local path alone is not enough. Keep Chrome history and profiles on the testing machine.

The main agent uses `html-communication` skill to turn the results into html charts. also show the main chart inline in T3 Code with `html_preview` and `html_render` with more detailed charts in the postplan created using the html skill.

- Lead with the queries affected by the change. Plot base and head p50 side by side. Label the difference in ms or µs and percent.
- Show p95 and frame times separately. Use green for confirmed improvements, red for regressions and amber for uncertain results. Mark missing measurements as invalid in grey.
- Include the revisions, machine, dataset type, sample counts, failures and duration. Keep private URLs and local paths out of the charts.
