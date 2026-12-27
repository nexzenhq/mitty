# Privacy policy

_Last updated: December 25, 2026_

Mitty Search has no accounts, no analytics and no servers of its own. Your tabs, bookmarks and history never leave your browser.

## What stays on your device

| Data                                              | Why                                   | Where                                                               |
| ------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------- |
| Open tabs, bookmarks, history, most-visited sites | To search them as you type            | Read from Chrome as you search                                      |
| History search index                              | Fast results on the first keystroke   | Session storage, cleared when Chrome quits                          |
| Items you pick and the queries that led to them   | Ranks your favorites higher           | Local storage, capped at 500 entries                                |
| Calculator history                                | `> Calculator History`                | Local storage, latest 200                                           |
| Currency targets you use                          | Picks a default target currency       | Local storage                                                       |
| Your last query                                   | Reopens the palette where you left it | Session storage, restored for 90 seconds, cleared when Chrome quits |
| Exchange rates and the public !bang list          | Work without fetching them each time  | Local storage                                                       |
| Settings                                          | Your preferences                      | Chrome sync storage, synced by Chrome                               |

## What is sent, and to whom

Mitty contacts only these services:

| Service                                          | Sent                                                                                                    | When                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Google suggestions (`suggestqueries.google.com`) | What you type in the palette                                                                            | Google suggestions is on, which is the default. Turn it off in Settings |
| Open-Meteo (`open-meteo.com`)                    | The place name you type, or the city in your time zone if you type only `weather`, then its coordinates | You ask for weather                                                     |
| Coinbase (`api.coinbase.com`)                    | Nothing about you; fetches a public rate table                                                          | You convert currency or crypto                                          |
| DuckDuckGo (`duckduckgo.com/bang.js`)            | Nothing about you; downloads the public !bang list                                                      | On install, then refreshed while you use bangs                          |

When you run a search or open a result, your browser goes to that site like any normal navigation.

## Permissions

- **Tabs, history, bookmarks, top sites:** search them from the palette.
- **Sessions:** reopen your last closed tab.
- **Scripting and active tab:** show the palette on the page you are on when you press the shortcut.
- **Search:** run a search with your default search engine.
- **Management:** enable or disable your other extensions from the palette.
- **Favicon:** show site icons in results.
- **Storage:** keep the local data listed above.
- **Access to all sites (optional):** only requested when you turn on **Open on new tab**, so the palette can open over the tab you were on. Turning it off removes the permission.

## Changes and contact

Changes to this policy land in this file, with history on [GitHub](https://github.com/nexzenhq/mitty/commits/main/PRIVACY.md). Questions: [open an issue](https://github.com/nexzenhq/mitty/issues).
