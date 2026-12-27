# Chrome Web Store listing

Copy for the [developer dashboard](https://chrome.google.com/webstore/devconsole). Update it when permissions or network calls change.

## Upload

```sh
bun run verify && bun run zip   # apps/extension/.output/mitty-search-<version>-chrome.zip
```

## Store listing tab

**Name** (from the manifest): Mitty Search - Command Palette for Chrome

**Summary** (from the manifest, max 132 chars): Raycast-style command palette and search bar for Chrome, with !bangs and live Google suggestions.

**Category:** Productivity > Tools

**Language:** English

**Description:**

```text
Press Ctrl+Shift+K and search everything from one box: open tabs, bookmarks, history and commands. Mitty opens instantly over the page you are on and stays out of the way.

SEARCH
• Tabs, bookmarks, history and your most-visited sites, ranked by what you actually pick
• Typo tolerant: "gihub" still finds GitHub
• Live Google suggestions (optional)
• DuckDuckGo !bangs: "!yt lofi" searches YouTube directly
• Google Search Builder: operators like site:, filetype: and before:, plus @week or @verbatim filters

CALCULATOR
• Math in plain language: "32% of 5", "square root of 625", "5!"
• Units: "23C to F", "3 teaspoons in ml", "2rem to px"
• Currency and crypto: "4000 bdt to euro", "5 btc in gbp"
• Time zones: "time in tokyo", "5pm ldn in sf"
• Dates: "days until 25 dec", "monday in 3 weeks"
• Colors: "#f80 to hsl"
• Weather: "weather in london"
• History of past answers

COMMANDS
Type ">" to run browser commands: new incognito window, reopen closed tab, bookmark the page, enable or disable extensions, open settings.

PRIVATE BY DESIGN
No accounts, no analytics, no servers of our own. Your tabs, bookmarks and history never leave your browser.

OPEN SOURCE
MIT licensed: https://github.com/nexzenhq/mitty
```

**Assets you still need to make:**

| Asset              | Size                 | Required |
| ------------------ | -------------------- | -------- |
| Icon               | 128x128 (in package) | yes      |
| Screenshots        | 1280x800, 1 to 5     | yes      |
| Small promo tile   | 440x280              | yes      |
| Marquee promo tile | 1400x560             | no       |

Screenshot ideas: palette over a page, calculator card, bangs view, settings window. Use a clean profile so no personal history shows.

## Privacy practices tab

**Single purpose:**

> A keyboard-driven command palette for searching and acting on your browser: tabs, bookmarks, history, commands and quick calculations, from one search box.

**Permission justifications:**

| Permission                       | Justification                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tabs`                           | List, switch to and close open tabs from the palette, and open results in new tabs.                                                                                                                                                            |
| `history`                        | Search browsing history from the palette. Results are ranked locally and never sent anywhere.                                                                                                                                                  |
| `bookmarks`                      | Search, open and manage bookmarks from the palette.                                                                                                                                                                                            |
| `topSites`                       | Show the user's most-visited sites when the palette opens with an empty query.                                                                                                                                                                 |
| `sessions`                       | "Reopen closed tab" command.                                                                                                                                                                                                                   |
| `search`                         | Run a web search with the user's default search engine when they press Enter on a query.                                                                                                                                                       |
| `scripting`                      | Inject the palette UI into the active tab when the user presses the keyboard shortcut.                                                                                                                                                         |
| `activeTab`                      | Scope that injection to the tab the user invoked Mitty on.                                                                                                                                                                                     |
| `favicon`                        | Show site icons next to tab, bookmark and history results.                                                                                                                                                                                     |
| `management`                     | "Enable/Disable <extension>" commands so users can toggle their other extensions from the palette.                                                                                                                                             |
| `storage`                        | Save settings, calculator history and local ranking data.                                                                                                                                                                                      |
| Host `suggestqueries.google.com` | Fetch live search suggestions as the user types. Can be turned off in Settings.                                                                                                                                                                |
| Host `duckduckgo.com`            | Download DuckDuckGo's public !bang list so bang shortcuts resolve locally.                                                                                                                                                                     |
| Optional host `<all_urls>`       | Only requested when the user turns on "Open on new tab". Pressing Cmd+T then shows the palette over the tab the user was on, which needs script access to that tab without a click. Off by default and removed when the setting is turned off. |

**Remote code:** No. All code ships in the package. The bang list from DuckDuckGo is parsed as JSON data.

**Data usage** (judgment call; over-disclosing is safe, under-disclosing gets rejections):

| Category        | Check? | Why                                                                                            |
| --------------- | ------ | ---------------------------------------------------------------------------------------------- |
| Web history     | yes    | Read locally for search. Never transmitted.                                                    |
| User activity   | yes    | Typed queries go to Google when suggestions are on.                                            |
| Location        | yes    | Place names typed for weather, or the time zone's city for a bare "weather", go to Open-Meteo. |
| Everything else | no     |                                                                                                |

Certify all three: not sold, not used for unrelated purposes, not used for credit or lending.

**Privacy policy URL:** `https://github.com/nexzenhq/mitty/blob/main/PRIVACY.md` (works once the repo is public).
