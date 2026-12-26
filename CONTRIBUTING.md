# Contributing

Thanks for helping. Mitty stays small and fast on purpose, so please open an issue before a big change.

## Setup

```sh
bun install
bun run dev       # Chrome with the extension loaded and hot reload
bun run dev:web   # the landing page
```

## Before you open a PR

- Run `bun run verify`. Also run `bun run build && bun run size` if you touched entrypoints, `wxt.config.ts`, dependencies or assets.
- For search, ranking or overlay changes, compare against `main` with `bun run bench` ([guide](apps/extension/bench/HARNESS.md)).
- For UI changes, load `apps/extension/.output/chrome-mv3` and check the palette, fallback panel, popup and settings page.
- Use a conventional commit title, like `fix(palette): new searches no longer spike CPU`.
- Include before/after screenshots for UI changes.

[AGENTS.md](AGENTS.md) has the full conventions (code layout, taste, performance rules). It is written for AI agents but reads fine for humans.

## Changing permissions or network calls

Update [PRIVACY.md](PRIVACY.md) and [the store listing](apps/extension/docs/chrome-web-store.md) in the same PR.
