import { expect, mock, test } from "bun:test";

const URL_IN_SNAPSHOT = "https://github.com/ardzero";
const search = mock(async (query: { text: string }) =>
  query.text ? [{ id: "1", url: "https://slow.example" }] : [],
);

mock.module("wxt/browser", () => ({
  browser: {
    history: { search },
    storage: {
      session: {
        get: async () => ({
          historySnap: JSON.stringify([[URL_IN_SNAPSHOT, "GitHub", 5, 2, 1]]),
          historySavedAt: 1,
          historyComplete: true,
        }),
      },
    },
  },
}));

const { searchHistory } = await import("../src/lib/background/history");

test("a search that arrives while the worker wakes waits for the snapshot", async () => {
  const hits = await searchHistory("gihub", ["gihub"]);
  expect(hits.map((h) => h.url)).toEqual([URL_IN_SNAPSHOT]);
});
