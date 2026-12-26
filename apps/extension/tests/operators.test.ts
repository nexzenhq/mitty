/// <reference types="bun" />
import { expect, test } from "bun:test";
import {
  builderRows,
  googleUrl,
  operatorHints,
  toneSpans,
} from "../src/lib/background/operators";

const now = new Date(2026, 11, 13);
const titles = (rows: { title: string }[]) => rows.map((r) => r.title);

test("@ filters become Google tbs params, not query text", () => {
  expect(googleUrl("rust site:github.com @week @verbatim")).toBe(
    "https://www.google.com/search?q=rust%20site%3Agithub.com&tbs=qdr:w,li:1",
  );
  // The last time filter wins; plain queries get no tbs.
  expect(googleUrl("a @day @Year")).toEndWith("q=a&tbs=qdr:y");
  expect(googleUrl("@mention x")).toEndWith("q=%40mention%20x");
});

test("root hints need an explicit operator token", () => {
  const hosts = ["github.com", "gist.github.com", "news.ycombinator.com"];
  expect(operatorHints("best site", hosts, now)).toEqual([]);
  expect(titles(operatorHints("rust site:git", hosts, now))).toEqual([
    "site:github.com",
    "site:gist.github.com",
  ]);
  expect(titles(operatorHints("x filetype:pp", hosts, now))).toEqual([
    "filetype:pptx",
    "filetype:ppt",
  ]);
  expect(titles(operatorHints("x after:2026", hosts, now))).toEqual([
    "after:2026-12-01",
    "after:2026-01-01",
  ]);
  expect(titles(operatorHints("news @w", hosts, now))).toEqual(["@week"]);
  // A finished token: the next word hasn't started.
  expect(operatorHints("site:git ", hosts, now)).toEqual([]);
});

test("the builder narrows operators by the token being typed", () => {
  const empty = builderRows("", [], now);
  expect(empty[0]).toMatchObject({ kind: "operator", title: '"exact phrase"' });

  // No operator matches "rust": list them all, and append the pick.
  const rows = builderRows("rust", [], now);
  expect(rows[0]).toMatchObject({ kind: "search", title: "rust" });
  expect(rows.length).toBe(empty.length + 1);
  expect(rows[1]).toMatchObject({ replaces: "" });

  // "pdf" finds filetype: by keyword and gets replaced by it.
  expect(builderRows("manual pdf", [], now).slice(1)).toMatchObject([
    { title: "filetype:", complete: "filetype:", replaces: "pdf" },
  ]);
  expect(titles(builderRows("rust intit", [], now))).toEqual([
    "rust intit",
    "intitle:",
  ]);
});

test("the input colours operator tokens and leaves words plain", () => {
  expect(toneSpans('rust "async fn" -tokio site:docs.rs or OR @week')).toEqual([
    { text: "rust " },
    { text: '"async fn"', tone: "logic" },
    { text: " " },
    { text: "-tokio", tone: "exclude" },
    { text: " " },
    { text: "site:docs.rs", tone: "site" },
    { text: " or " },
    { text: "OR", tone: "logic" },
    { text: " " },
    { text: "@week", tone: "time" },
  ]);
});
