<img width="48" height="48" alt="mitty5" src="https://github.com/ardzero/mitty/blob/main/assets/mitty.svg" /> # Mitty Search (⚠️WIP)

Raycast-style command palette and search bar for Chrome, with !bangs and live Google suggestions.

Press `Ctrl+Shift+K` to search tabs, bookmarks and history, open URLs, run `>` commands, or use DuckDuckGo `!bangs`. Run "Search Bookmarks" or "Search History" to search just one source (with folder paths and visit times); Esc or Backspace goes back.

## Development

Built with [WXT](https://wxt.dev) and TypeScript. Requires Node 22+ and Bun.

```sh
bun install
bun run dev        # opens Chrome with the extension loaded and hot reload
bun run build      # production build in .output/chrome-mv3
bun run zip        # store-ready zip in .output/
bun check          # type check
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
