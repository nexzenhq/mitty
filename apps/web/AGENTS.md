# Mitty web

The landing page at mitty.nexzen.sh, adapted from Cutsy's site. It is a static Astro site without React. The root `AGENTS.md` covers the monorepo, pull requests and taste.

## The live demo

The hero embeds `/demo`, which runs the extension's real palette, search and calculator on a made-up browser. It has no copy of that code.

- `astro.config.mjs` aliases `wxt/browser` to `src/lib/demo/browser.ts`, an in-memory stand-in for the Chrome APIs. If the palette or search starts calling a new one, add it there.
- `src/lib/demo/start.ts` answers the palette's messages like the background worker does. A new message type needs a case there.
- `src/lib/demo/fixtures.ts` holds the sample tabs, bookmarks, history and favicons.
- `src/components/PinBoard.astro` draws the Pinterest feed behind the palette. Its photos are in `src/assets/pins/`; add any new one to `CREDITS.md` there.
- A button covers the demo until it is clicked. The palette takes focus and blocks scrolling while open, which would otherwise trap people scrolling past.
- Currency and weather queries call Coinbase and Open-Meteo from the visitor's browser. Nothing else leaves the page.

## Verifying

- `bun run verify` from the root checks `.astro` files with `astro check`. Run `bun run build` too when changing config, dependencies, pages or assets.
- For UI changes, look at the page at phone and desktop widths, then type into the demo.

## Where code lives

- `src/components/home/` holds the page sections. `src/lib/data/siteData.ts` holds links, metadata and the hero's example searches.
- `src/lib/data/icons.json` holds Solar Bold Duotone paths, rendered by `Icon.astro`.
- `src/pages/flags/` publishes the currency flags the calculator card loads.
- Keep everything static. It is hosted on Vercel's free plan, so add no server routes.
