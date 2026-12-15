# Mitty Search

Mitty Code is a raycast like Raycast-style command palette and search bar for browsers (geared primarily towards chrome), with !bangs, live Google suggestions, calculation, conversion and much more. You can think of Mitty as an open source "raycast like command palette" inside browser.

## What makes Mitty special?

it has a ton of powerful but dead simple to use features packaged in a compact performant chrome extention, that doesn't cost much mamorry and works super fast as if it's part of the browser.

### 1. Open at the core

Mitty is truly open. We share our roadmap, we share how we think about things, and of course we share all our code.

### 2. Performance without compromise

Lots of similar command palette extentions have gotten bogged down with bad tech decisions and "slop". We have not, and we're proud of the performance of Mitty. We regularly audit for performance regressions, often caused by indexing methods, css animations, lists being hard to render, and more. Make sure all changes are considerate of performance impact.

## A note from Ard

I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion. If you do not know the answe or do not understand something, say so, instead of guessing.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

## Hit every surface

The most common defect in this repo is a change that works on the path you tested and is missing everywhere else. Before calling frontend work done, walk this list and say which entries applied:

- **Entry points.** command palette, Settings, Popup and keybindings. Fixing one is not fixing the feature.
- **Reverse states.** Every way in needs a way out and a way to see it (enable/disable, close/reopen). A one-way door is a bug.

## Pull requests

- Never make a PR unless the developer explicitly asks you to do so.
- Conventional commit titles, plain language: `fix(web): new threads no longer spike CPU`.
- Body: the problem in a sentence or two, then how you fixed it. In Verification, list your proof (including ephemeral repro output or captures).
- UI changes need before/after images; motion or timing needs a short video. Upload PR evidence to GitHub—never commit PR-only screenshots or assets.
- When babysitting: call `watch_pull_request` and end your turn. Do not poll or sleep. Verify each bot finding against the source, fix real ones, dismiss false positives with a written reason. Stay quiet when nothing is new; stop when bots are green on the latest commit.

## Plans and work artifacts

- Do not commit implementation plans, research notes, or agent scratch files (keep temporary material outside the worktree).

---

#### Use bun as the package manager.

### General Coding Guidelines

- Use early returns whenever possible to make the code more readable.
- don't use useeffect unless it's absolutely needed and there aren't any more performant way of doing it
- Always use Tailwind classes for styling HTML elements; avoid using CSS or tags unless it has real performance impacts.
- Use descriptive variable and function/const names. Also, event functions should be named with a “handle” prefix, like “handleClick” for onClick and “handleKeyDown” for onKeyDown.
- Implement accessibility features on elements. For example, a tag should have a tabindex=“0”, aria-label, on:click, and on:keydown, and similar attributes.
- Use consts instead of functions, for example, “const toggle = () =>”. Also, define a type if possible.

## how to use reference github repo link

When the user provides a GitHub repo link as a reference, you may clone it inside ./.ref/ without Git metadata so there's no Git conflict with the main repo. After cloning, thoroughly analyze the code, especially any code related to the user's request, but DO NOT TRY TO RUN THE CODE in it unless explicitly ordered by the user.
