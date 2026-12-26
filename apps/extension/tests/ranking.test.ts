/// <reference types="bun" />
import { expect, test } from "bun:test";
import {
  DAY,
  frecency,
  hostOf,
  looseMatches,
  matchRanges,
  nearPrefix,
  nearWord,
  prefixTypos,
  textFields,
  textScore,
  typoLimit,
} from "../src/lib/background/ranking";

test("hostOf and textFields normalize hosts and strip Google Search suffix", () => {
  expect(hostOf("https://www.github.com/ardzero")).toBe("github.com");
  expect(hostOf("http://localhost:5173/app")).toBe("localhost");
  expect(hostOf("not a url")).toBe("");
  expect(hostOf(undefined)).toBe("");

  const search = textFields(
    "rust async - Google Search",
    "https://www.google.com/search?q=rust+async",
  );
  expect(search.t).toBe("rust async");
  expect(search.host).toBe("google.com");

  const local = textFields("Dev Server", "http://localhost:5173/dashboard");
  expect(local.host).toBe("localhost:5173");
  expect(textScore(["localhost:5173"], local)).toBe(4);
});

test("textScore orders host prefix > title prefix > word start > substrings > typos > url", () => {
  const hostPrefix = textFields("Code Hosting", "https://github.com/explore");
  const titlePrefix = textFields("GitHub Docs", "https://docs.example.com/");
  const wordStart = textFields(
    "Awesome GitHub Repos",
    "https://example.com/list",
  );
  const hostSub = textFields("Status", "https://status.github.com/");
  const titleSub = textFields("mygithub mirror", "https://example.com/mirror");
  const urlOnly = textFields("Homepage", "https://example.com/github/guide");
  const typo1 = textFields("GitHub", "https://example.com/code");
  const typo2 = textFields("Extensions", "https://chrome.example.com/");

  const scores = [
    textScore(["github"], hostPrefix),
    textScore(["github"], titlePrefix),
    textScore(["github"], wordStart),
    textScore(["github"], hostSub),
    textScore(["github"], titleSub),
    textScore(["gihub"], typo1),
    textScore(["extntion"], typo2),
    textScore(["github"], urlOnly),
  ];

  expect(scores).toEqual([4, 3.5, 2.5, 2, 1, 0.8, 0.5, 0.3]);

  // Every query word must match; one miss zeroes out the whole score.
  expect(textScore(["github", "missing"], hostPrefix)).toBe(0);
  expect(textScore(["github", "hosting"], hostPrefix)).toBe((4 + 2.5) / 2);

  // Pure numbers only match exactly, never via typo distance.
  const numbered = textFields("Issue 12345", "https://example.com/");
  expect(textScore(["12346"], numbered)).toBe(0);
});

test("typo helpers enforce length thresholds and Damerau-Levenshtein edits", () => {
  expect([typoLimit(3), typoLimit(4), typoLimit(7), typoLimit(8)]).toEqual([
    0, 1, 1, 2,
  ]);

  expect(prefixTypos("saerch", "search", 1)).toEqual({ d: 1, len: 6 });
  expect(prefixTypos("bokmar", "bookmarks", 1)).toEqual({ d: 1, len: 7 });
  expect(prefixTypos("xyz", "search", 1).d).toBe(Infinity);

  expect(nearPrefix("gihub", "github")).toBe(true);
  expect(nearPrefix("gih", "github")).toBe(false);
  expect(nearWord("extntion", "extension")).toBe(true);
  expect(nearWord("extn", "extension")).toBe(false);
});

test("looseMatches supports multi-word exact and typo matching", () => {
  expect(looseMatches(["searh", "bangs"], "Search Bangs")).toBe(true);
  expect(looseMatches(["ext", "bangs"], "Search Bangs")).toBe(false);
  // Short words (<=3 chars) must match exactly.
  expect(looseMatches(["srh"], "Search Bangs")).toBe(false);
});

test("matchRanges prefers word starts, handles typos, and merges overlaps", () => {
  // Prefers the word-start "go" over the mid-word "go" in "al-go-rithm".
  expect(matchRanges(["go"], "algorithm go")).toEqual([[10, 12]]);

  // Falls back to the closest typo prefix match.
  expect(matchRanges(["saerch", "bngs"], "Search Bangs")).toEqual([
    [0, 6],
    [7, 12],
  ]);

  // Overlapping ranges merge into one span.
  expect(matchRanges(["git", "ithub"], "GitHub")).toEqual([[0, 6]]);
});

test("frecency rewards typed visits and decays older visits", () => {
  const now = 1_700_000_000_000;
  const fresh = frecency({ visits: 5, typed: 0, last: now }, now);
  const typed = frecency({ visits: 5, typed: 3, last: now }, now);
  const stale = frecency({ visits: 5, typed: 0, last: now - 30 * DAY }, now);

  expect(typed).toBeGreaterThan(fresh);
  expect(fresh).toBeGreaterThan(stale);
});
