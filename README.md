# <img width="32" height="32" alt="mitty5" src="https://github.com/ardzero/mitty/blob/main/assets/mitty.svg" /> Mitty Search (WIP)

Raycast-style command palette and search bar for Chrome, with !bangs and live Google suggestions.

Press `Ctrl+Shift+K` to search tabs, bookmarks and history, open URLs, run `>` commands, or use DuckDuckGo `!bangs`. Run "Search Bookmarks" or "Search History" to search just one source (with folder paths and visit times); Esc or Backspace goes back.

## Currency conversion

Type `4000 bdt to euro`, `50 dollars in taka` or `$10 to British pounds` in the palette. Press Enter to copy the answer.

Use English names, plurals or currency codes on either side. By default, `dollars` means USD, `pounds` means GBP and `rupees` means INR. Use a full name like `Canadian dollars` or `Pakistani rupees` to pick a specific currency.

Arithmetic keeps the first currency unless you specify a target. For example, `49,880.00 BDT + 355 BDT` gives `50,235.00 BDT` offline. You can also mix currencies and convert the total with `2 * ($10 + 125 taka) to euros`.

With just `45 bdt`, Mitty picks the last target you used within two minutes, then your most frequent target. It skips the source currency. With no history it uses USD, or BDT when converting from USD.

An explicit target counts once when you view the result for half a second or copy it. Mitty stores target counts and last-used times locally. Automatic targets never count.

Mitty checks [Frankfurter](https://frankfurter.dev/) for reference rates on demand, at most once an hour after a successful update. It fetches a full table, calculates locally and shows the rate date. The last table stays available offline.

## Picking up where you left off

Close Mitty and reopen it within 90 seconds, in any tab, and your last query comes back, along with its calculation or Bookmarks/History/Bangs view. Like Raycast, it reopens as you left it: same text selection (or cursor position) and the same row selected. Cmd+Esc clears it back to an empty search.

## Development

Built with [WXT](https://wxt.dev) and TypeScript. Requires Node 22+ and Bun.

```sh
bun install
bun run dev        # opens Chrome with the extension loaded and hot reload
bun run build      # production build in .output/chrome-mv3
bun run zip        # store-ready zip in .output/
bun check          # type check
bun test           # run tests
bun run format     # prettier
```

To load a build by hand, open `chrome://extensions`, enable Developer mode, click "Load unpacked" and pick `.output/chrome-mv3`.

## Layout

| Path                        | What it is                                                              |
| --------------------------- | ----------------------------------------------------------------------- |
| `entrypoints/background.ts` | Service worker: shortcut, new tab takeover, message routing             |
| `entrypoints/overlay.ts`    | Unlisted script injected into the active tab to show the palette        |
| `entrypoints/panel/`        | Fallback popup window for pages that block injection (`chrome://` etc.) |
| `lib/background/`           | Search, ranking, history index, bangs, commands, actions                |
| `lib/palette/`              | Palette UI (shadow DOM), styles, keyboard shortcuts                     |
| `lib/types.ts`              | Result items and the message protocol shared by both sides              |
| `wxt.config.ts`             | Manifest (permissions, commands); version comes from `package.json`     |
