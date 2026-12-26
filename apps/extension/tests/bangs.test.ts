/// <reference types="bun" />
import { expect, mock, test } from "bun:test";

const SEED_BANGS = [
  [
    "g",
    "Google",
    "www.google.com",
    "https://www.google.com/search?q={{{s}}}",
    9,
  ],
  [
    "yt",
    "YouTube",
    "www.youtube.com",
    "https://www.youtube.com/results?search_query={{{s}}}",
    8,
  ],
  [
    "w",
    "Wikipedia",
    "en.wikipedia.org",
    "https://en.wikipedia.org/wiki/Special:Search?search={{{s}}}",
    7,
  ],
  [
    "gi",
    "Google Images",
    "google.com",
    "https://google.com/search?tbm=isch&q={{{s}}}",
    5,
  ],
  ["gh", "GitHub", "github.com", "https://github.com/search?q={{{s}}}", 4],
  [
    "gmap",
    "Google Maps",
    "maps.google.com",
    "https://maps.google.com/?q={{{s}}}",
    4,
  ],
  [
    "gm",
    "Gmail",
    "mail.google.com",
    "https://mail.google.com/#search/{{{s}}}",
    3,
  ],
  [
    "gs",
    "Google Scholar",
    "scholar.google.com",
    "https://scholar.google.com/scholar?q={{{s}}}",
    3,
  ],
  [
    "gt",
    "Google Translate",
    "translate.google.com",
    "https://translate.google.com/?text={{{s}}}",
    2,
  ],
  [
    "gd",
    "Google Drive",
    "drive.google.com",
    "https://drive.google.com/drive/search?q={{{s}}}",
    2,
  ],
  ["ddgr", "DDG Relative", "duckduckgo.com", "/?q={{{s}}}", 1],
  // Should be overridden by Mitty's built-in custom !t3 bang.
  ["t3", "Old T3", "old.example.com", "https://old.example.com/?q={{{s}}}", 99],
];

mock.module("wxt/browser", () => ({
  browser: {
    storage: {
      local: {
        get: async () => ({
          bangs: SEED_BANGS,
          bangsFetchedAt: Date.now(),
        }),
        set: async () => {},
      },
    },
    runtime: {
      onInstalled: {
        addListener: () => {},
      },
    },
  },
}));

const { bangRows, searchBangs } = await import("../src/lib/background/bangs");

const titles = (rows: { title: string }[] | null) =>
  (rows ?? []).map((r) => r.title);

test("bangRows resolves leading, trailing, bare, relative, and custom bangs", async () => {
  expect(await bangRows("plain query")).toBeNull();
  expect(await bangRows("!unknown cats")).toBeNull();

  // Leading and trailing bangs resolve identically, case-insensitively.
  const leading = await bangRows("!yt cats & dogs");
  expect(leading).toEqual([
    {
      kind: "bang",
      title: "cats & dogs",
      sub: "YouTube",
      url: "https://www.youtube.com/results?search_query=cats%20%26%20dogs",
      iconUrl: "https://www.youtube.com/",
      label: "Search YouTube",
    },
  ]);

  const trailing = await bangRows("cats !YT");
  expect(trailing?.[0]).toMatchObject({
    kind: "bang",
    title: "cats",
    url: "https://www.youtube.com/results?search_query=cats",
    label: "Search YouTube",
  });

  // Path slashes stay readable for repo/path-style queries.
  const repo = await bangRows("!gh ardzero/mitty");
  expect(repo?.[0]).toMatchObject({
    url: "https://github.com/search?q=ardzero/mitty",
  });

  // Bare bang opens site origin with "Open <site>".
  const bare = await bangRows("!gh");
  expect(bare?.[0]).toMatchObject({
    kind: "bang",
    title: "github.com",
    url: "https://github.com",
    label: "Open GitHub",
  });

  // Relative DDG template resolves against duckduckgo.com.
  const rel = await bangRows("!ddgr rust");
  expect(rel?.[0]).toMatchObject({
    url: "https://duckduckgo.com/?q=rust",
  });

  // Custom bangs always override stored bangs with the same trigger.
  const custom = await bangRows("!t3 hello");
  expect(custom?.[0]).toMatchObject({
    sub: "T3 Chat",
    url: "https://www.t3.chat/new?q=hello",
  });
});

test("bangRows shows autocomplete hints only for a trailing !token, capped at 6", async () => {
  // Trailing "!g": exact bang row + 6 hint rows (exact !g first, then by rank).
  const rows = await bangRows("!g");
  expect(rows?.[0]?.kind).toBe("bang");
  const hints = (rows ?? []).filter((r) => r.kind === "bangHint");
  expect(hints.length).toBe(6);
  expect(titles(hints)).toEqual(["!g", "!gi", "!gh", "!gmap", "!gm", "!gs"]);

  // Trailing partial bang after search terms: hints only, no resolved bang.
  const partial = await bangRows("music !y");
  expect(partial?.every((r) => r.kind === "bangHint")).toBe(true);
  expect(titles(partial)).toEqual(["!yt"]);

  // Cursor moved past the bang token: resolved bang only, no hints.
  const done = await bangRows("!g hello");
  expect(done?.length).toBe(1);
  expect(done?.[0]?.kind).toBe("bang");
});

test("searchBangs ranks exact trigger > trigger prefix > text match > typo match", async () => {
  // Empty query returns most popular bangs up to limit.
  expect(titles(await searchBangs([], 3))).toEqual(["!g", "!yt", "!w"]);

  // Leading "!" is ignored; exact trigger comes before prefixes and text matches.
  expect(titles(await searchBangs(["!g"], 4))).toEqual([
    "!g",
    "!gi",
    "!gh",
    "!gmap",
  ]);

  // Typo match finds YouTube for "yuotube", while short words stay exact-only.
  expect(titles(await searchBangs(["yuotube"], 3))).toEqual(["!yt"]);
  expect(titles(await searchBangs(["yut"], 3))).toEqual([]);
});
