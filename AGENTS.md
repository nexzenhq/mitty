# Mitty Search

Mitty Search is an open-source, Raycast-style command palette and search bar for browsers (geared primarily towards Chrome) with !bangs, live Google suggestions, calculations, conversions etc. You can think of Mitty as an open source "Raycast-like command palette" inside the browser.

## What makes Mitty special?

It has a ton of powerful but dead simple to use features packaged in a compact performant Chrome extension, that doesn't cost much memory and works super fast as if it's part of the browser.

### 1. Open at the core

Mitty is truly open. We share our roadmap, we share how we think about things, and of course we share all our code.

### 2. Performance without compromise

Lots of similar command palette extensions have gotten bogged down with bad tech decisions and "slop". We have not, and we're proud of the performance of Mitty. We regularly audit for performance regressions, often caused by indexing methods, css animations, lists being hard to render, and more. Make sure all changes are considerate of performance impact.

## Monorepo

This repo is a Bun workspace with two apps and no shared package:

- `apps/extension/` (`@mitty/extension`) is the Chrome extension. Everything below is about it unless it says otherwise, and paths are inside it.
- `apps/web/` (`@mitty/web`) is the landing page at mitty.nexzen.sh. Read [apps/web/AGENTS.md](apps/web/AGENTS.md) before working there.

Run commands from the repo root. The landing page's live demo imports the palette and search code from `apps/extension/src/lib/`, so `bun run check` and `bun run build` cover both apps when that code changes.

## A note from Ard

I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion. If you do not know the answer or do not understand something, say so, instead of guessing.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

## Hit every surface

The most common defect in this repo is a change that works on the path you tested and is missing everywhere else. Before calling frontend work done, walk this list and say which entries applied:

- **Entry points.** Command palette, fallback panel, Settings, Popup, and keybindings. Fixing one is not fixing the feature.
- **Reverse states.** Every way in needs a way out and a way to see it (enable/disable, close/reopen). A one-way door is a bug.

## Verifying

- Before handing back or pushing, run `bun run verify` (runs `check`, `lint`, `format:check`, and `test`). Also run `bun run build && bun run size` when changing entrypoints, `wxt.config.ts`, dependencies, or assets.
- Add tests to `tests/` only for real user-facing behavior or non-trivial regressions. Skip smoke tests and standalone test files for tiny fixes.
- For search, ranking, or overlay performance changes, compare against main with `bun run bench` using [bench/HARNESS.md](apps/extension/bench/HARNESS.md).
- For UI changes, load `apps/extension/.output/chrome-mv3` in Chrome and walk the changed flow across the overlay, fallback panel, popup, and options page before calling it done. Use WXT's throwaway profile for this instead of Playwright or Puppeteer.

## Pull requests

- Never make a PR unless the developer explicitly asks you to do so.
- Conventional commit titles, plain language: `fix(palette): new searches no longer spike CPU`.
- Body: the problem in a sentence or two, then how you fixed it. In Verification, list your proof (including perf charts or captures).
- UI changes need before/after images; motion or timing needs a short video. Upload PR evidence to GitHub, never commit PR-only screenshots or assets.
- When babysitting: call `watch_pull_request` and end your turn. Do not poll or sleep. Verify each bot finding against the source, fix real ones, dismiss false positives with a written reason. Stay quiet when nothing is new; stop when bots are green on the latest commit.
- Do not commit implementation plans, research notes, or agent scratch files (keep temporary material outside the worktree).

## Where code lives

- `src/entrypoints/` holds the WXT entrypoints. `background.ts` is the worker, `overlay.ts` injects into tabs, `panel/` is the fallback window, and `options/` and `popup/` are Preact pages.
- `src/lib/background/` handles Chrome APIs, search, ranking, bangs, operators, usage, and network fetches.
- `src/lib/palette/` is the plain DOM palette UI and inline tools. No Preact or React.
- `src/lib/types.ts` and `src/lib/settings.ts` define worker messages and flat `storage.sync` settings.
- `src/components/` holds shared Preact UI for `options/` and `popup/`. Base controls wrap `@base-ui/react` in `src/components/ui/`.
- `tests/` holds `bun:test` suites for user-facing features.
- `bench/` holds Playwright benchmarks and JSON runs. Read [bench/HARNESS.md](apps/extension/bench/HARNESS.md) and [DEVELOPMENT.md](apps/extension/DEVELOPMENT.md) before perf work.

## Taste

- Keep `src/lib/palette/` framework-free. Preact and `@base-ui/react` belong in `options/` and `popup/`, not in the overlay. `mitty/no-framework-in-palette` enforces this.
- Reuse one overlay stylesheet, mount on `<html>`, and keep at most one query in flight so fast typing does not queue IPC work.
- Put Chrome API calls, network fetches, and storage writes in `src/lib/background/`. The palette sends a typed `Message` over `browser.runtime.sendMessage` and renders what comes back.
- Run independent worker lookups in parallel with `Promise.all`, warm caches like history on open, and keep result caps and ranking work tight on every keystroke.
- Register service worker listeners synchronously inside `defineBackground()` so Chrome wakes the worker for them.
- Keep settings flat in `DEFAULTS` inside `src/lib/settings.ts` and read them through `cachedSettings()` on hot paths, falling back to `loadSettings()`.
- Put base control styles in `src/components/ui/` so call sites do not restyle `Button` or `Switch` from scratch.
- Inferred types over annotations. `any` is the enemy.
- Skip comments that restate the code. Write a short comment only for a Chrome quirk, timing constraint, or invariant the code cannot show.
- Use `useEffect` in Preact pages only to sync with an external source like `window` events or `browser.commands`. Derive state in render, act in handlers, and justify any remaining effect with `// oxlint-disable-next-line mitty/no-unreasoned-state-sync -- <why>`.
- No continuously repainting animations; they peg the GPU on high-refresh displays.
- Use `bun` as the package manager.
- Use early returns whenever possible to keep control flow flat.
- Always use Tailwind classes in `options/` and `popup/`; keep `src/lib/palette/` on its inline stylesheet.
- Use descriptive names, with a `handle` prefix for event handlers (`handleClick`, `handleKeyDown`), and prefer `const` arrow functions (`const toggle = () =>`).
- Implement accessibility features on elements. For example, interactive elements should have `tabIndex={0}`, `aria-label`, `onClick`, `onKeyDown` like attributes where needed (unless already handled by base ui).
- If a rule here fights the task in front of you, say so loudly and get a human sign-off before breaking it.

## how to use reference github repo link

When the user provides a GitHub repo link as a reference, you may clone it inside ./.ref/ without Git metadata so there's no Git conflict with the main repo. After cloning, thoroughly analyze the code, especially any code related to the user's request, but DO NOT TRY TO RUN THE CODE in it unless explicitly ordered by the user.

---
