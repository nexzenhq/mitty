# <img width="32" height="32" alt="" src="apps/extension/src/assets/mitty.svg" /> Mitty Search

Raycast-style command palette and search bar for Chrome, with !bangs and live Google suggestions.

## Install

- **Chrome Web Store:** coming soon.
- **From source:** see [Development](#development), then load `apps/extension/.output/chrome-mv3` unpacked.

Press `Ctrl+Shift+K` to search tabs, bookmarks and history, open URLs, run `>` commands, or use DuckDuckGo `!bangs`. Run "Search Bookmarks" or "History Search" to search just one source (with folder paths and visit times); Esc or Backspace goes back.

## Settings and add-ons

Click the Mitty toolbar icon to toggle **Open on new tab** or **Google suggestions**. **Open on new tab** is off by default: turning it on asks Chrome for access to all sites, so Mitty can open over the tab you were on when you open a new tab. Turning it off removes that access and restores Chrome's normal new tab.

Choose the gear icon, run `> Mitty Settings`, or press `Cmd+,` / `Ctrl+,` inside the palette to open the settings window. General Settings includes Google Search Builder and suggestions. Calculator includes history, conversions and the rem size. Weather has its own temperature settings and requires Calculator. Bangs controls direct site searches. Settings sync with your Chrome profile.

## Google search builder

Type `search help` (or run `> Google Search Builder`) to build a Google search with operators. The top row searches Google for what you typed. Below it, every operator is listed with an example: `"exact phrase"`, `-word`, `site:`, `filetype:`, `OR`, `intitle:`, `inurl:`, `intext:`, `before:`, `after:`, `*`, `AROUND(n)`, the `allin...:` forms and `define:`.

Typing narrows the list by name or keyword (`pdf` finds `filetype:`). Tab or Enter on an operator swaps it in for the word you were typing, or appends it when nothing matched.

Google has no typed syntax for time ranges or verbatim mode, so Mitty adds tokens for them: `@hour`, `@day`, `@week`, `@month`, `@year` and `@verbatim`. A search that uses one opens Google with the matching filter, anywhere in the palette.

These hints work in the normal search too, once you type an operator: `site:` lists hosts from your open tabs, `filetype:` lists file types, `before:`/`after:` offer recent dates and `@` lists the filters. Tab completes them.

## Calculator

Type math or a conversion in plain language and the answer card appears above the results. Enter copies the answer.

- Math: `60 + 74`, `4 power 6`, `square root of 625`, `5!`, `sin(30°)`, `2 * (3 + 4)^2`, `255 to hex`
- Percentages: `32% of 5`, `50 + 10%`, `20% off 50`
- Units: `23C to F`, `29 inches to cm`, `3 teaspoons in ml`, `100 km/h to mph`, `1 GB to MB`, `2rem to px`, `145 mins to hours`
- Units in arithmetic: `19m + 47%`, `5 ft + 3 in`, `45 + 34c`
- Money per unit: `8 dollars/hour in gbp`

- In Settings → Calculator → Custom time abbreviations, map a shortcut like `home` to `Dhaka`. Try `time in home` or `3pm home to London`. Shortcuts sync with your extension settings and only apply to time queries.
- City shortcuts work on either side of a conversion, e.g. `3pm us to dhk` or `3pm del to syd`. Use `dhk` or `dac` for Dhaka, `dub` for Dublin, and `dxb` for Dubai. See the [city code list](apps/extension/src/lib/palette/city-codes.ts).
- Time zones: `time in tokyo`, `5pm ldn in sf`, `9am est to ist`, `2pm + 10h 24m bd to uk`. Add or subtract time before or after the destination, as in `3pm + 2h to lis + 1h`. Country codes work in either position. `us` uses New York and `in` uses India. Existing shortcuts take priority, so use `pt` for Pacific Time and `prt` or `Portugal` for Lisbon. For a typo like `2:30pm to philadelpia`, click the suggested correction or press Enter on the suggestion to apply it. If local matching fails, the palette checks existing Google suggestions for a matching place when suggestions are enabled.
- Dates: `days until 25 dec`, `35 days ago`, `monday in 3 weeks`, `next friday`, `145 mins to timespan`
- Crypto: `5 btc in gbp`, `0.5 eth to usd`
- Colors: `#ff8800`, `#f80 to hsl`, `rgb(255 136 0) to hex`
- Weather: `dhaka weather`, `weather in london`, `tokyo temp`, or just `weather` for the city your time zone names. Tab switches between Today and This Week. Forecasts come from [Open-Meteo](https://open-meteo.com/); only the place name you type is sent.

Length, area, volume, mass, temperature, time, speed, data, angles and CSS sizes are supported. `pounds` means GBP unless you convert to a weight (`5 pounds to kg`).

## Currency conversion

Type `4000 bdt to euro`, `50 dollars in taka` or `$10 to British pounds` in the palette. Press Enter to copy the answer.

Use English names, plurals or currency codes on either side. By default, `dollars` means USD, `pounds` means GBP and `rupees` means INR. Use a full name like `Canadian dollars` or `Pakistani rupees` to pick a specific currency.

Arithmetic keeps the first currency unless you specify a target. For example, `49,880.00 BDT + 355 BDT` gives `50,235.00 BDT` offline. You can also mix currencies and convert the total with `2 * ($10 + 125 taka) to euros`.

With just `45 bdt`, Mitty picks the last target you used within two minutes, then your most frequent target. It skips the source currency. With no history it uses USD, or BDT when converting from USD.

An explicit target counts once when you view the result for half a second or copy it. Mitty stores target counts and last-used times locally. Automatic targets never count.

Mitty fetches one [Coinbase](https://api.coinbase.com/v2/exchange-rates?currency=USD) rate table for currencies and crypto on demand and caches it for ten minutes. Conversions run locally. The calculator shows the fetch date and keeps the last table available offline.

## Calculator history

Run `> Calculator History` (or type `calc`) to see past calculations and currency conversions, grouped by day and newest first. Typing filters by expression or answer.

An answer is saved when you copy it, or when it stays on screen for a second, so half-typed queries never land there. Conversions keep the answer they showed at the time; they are not recomputed with newer rates. Mitty keeps the latest 200, locally, and saving the same expression again moves it to the top.

Enter copies the answer. Cmd+K also offers Copy Expression, Edit in Calculator (Cmd+Shift+E puts it back in the search box), Delete Entry (Ctrl+X on Mac with no text selected) and Clear History (Ctrl+Shift+X).

## Picking up where you left off

Close Mitty and reopen it within 90 seconds, in any tab, and your last query comes back, along with its calculation or Bookmarks/History/Bangs view. Like Raycast, it reopens as you left it: same text selection (or cursor position) and the same row selected. Cmd+Esc clears it back to an empty search.

## Development

A Bun workspace with two apps. Requires Node 22+ and Bun. Run commands from the repo root.

| App                                | What it is                                      |
| ---------------------------------- | ----------------------------------------------- |
| [`apps/extension`](apps/extension) | The Chrome extension ([WXT](https://wxt.dev))   |
| [`apps/web`](apps/web)             | The landing page ([Astro](https://astro.build)) |

```sh
bun install
bun run dev        # opens Chrome with the extension loaded and hot reload
bun run dev:web    # runs the landing page locally
bun run build      # production builds of both apps
bun run zip        # store-ready zip in apps/extension/.output/
bun run verify     # type check, lint, format check and tests
bun run format     # oxfmt
```

To load a build by hand, open `chrome://extensions`, enable Developer mode, click "Load unpacked" and pick `apps/extension/.output/chrome-mv3`.

## Layout

Paths are inside `apps/extension`.

| Path                            | What it is                                                              |
| ------------------------------- | ----------------------------------------------------------------------- |
| `src/entrypoints/background.ts` | Service worker: shortcut, new tab takeover, message routing             |
| `src/entrypoints/overlay.ts`    | Unlisted script injected into the active tab to show the palette        |
| `src/entrypoints/panel/`        | Fallback popup window for pages that block injection (`chrome://` etc.) |
| `src/entrypoints/options/`      | Settings window with add-on switches and calculator options             |
| `src/entrypoints/popup/`        | Toolbar quick settings                                                  |
| `src/components/`               | Shared Preact settings UI, Base UI controls and Tailwind theme          |
| `src/lib/background/`           | Search, ranking, history index, bangs, commands, actions                |
| `src/lib/palette/`              | Palette UI (shadow DOM), styles, keyboard shortcuts                     |
| `src/lib/types.ts`              | Result items and the message protocol shared by both sides              |
| `wxt.config.ts`                 | Manifest (permissions, commands); version comes from `package.json`     |

## Privacy

No accounts, no analytics, no servers of our own. See [PRIVACY.md](PRIVACY.md) for what is stored and what is sent.

## Contributing

Issues and PRs are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE)
