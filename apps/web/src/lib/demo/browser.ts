// Stands in for `wxt/browser` on this site (aliased in astro.config.mjs), so the
// extension's palette and search run unchanged on the fixtures. It only has the
// calls the demo reaches.

import type { Message } from "@mitty/extension/src/lib/types";
import * as fixtures from "./fixtures";

const event = () => ({ addListener: () => {}, removeListener: () => {} });

/** In-memory storage. Returns everything saved, plus any defaults asked for. */
const memoryArea = () => {
  const saved: Record<string, unknown> = {};
  return {
    get: async (keys?: string | string[] | Record<string, unknown>) => ({
      ...(typeof keys === "object" && !Array.isArray(keys) && keys),
      ...saved,
    }),
    set: async (items: Record<string, unknown>) => {
      Object.assign(saved, items);
    },
    remove: async (keys: string | string[]) => {
      for (const key of [keys].flat()) delete saved[key];
    },
  };
};

let tabs = fixtures.tabs;
let history = fixtures.history;
let handleMessage: (msg: Message) => Promise<unknown> = async () => null;

/** Answers the palette's messages, like the extension's background worker. */
export const onMessage = (handler: typeof handleMessage) => {
  handleMessage = handler;
};

export const browser = {
  runtime: {
    id: "mitty-demo",
    // Same-origin paths, so currency flags load from /flags.
    getURL: (path: string) => path,
    sendMessage: (msg: Message) => handleMessage(msg),
  },
  storage: {
    local: memoryArea(),
    session: memoryArea(),
    sync: memoryArea(),
    onChanged: event(),
  },
  tabs: {
    query: async () => [...tabs],
    remove: async (id: number) => {
      tabs = tabs.filter((tab) => tab.id !== id);
    },
  },
  history: {
    search: async () => history,
    deleteUrl: async ({ url }: { url: string }) => {
      history = history.filter((entry) => entry.url !== url);
    },
  },
  bookmarks: {
    getTree: async () => [{ id: "0", title: "", children: fixtures.bookmarks }],
  },
  topSites: { get: async () => fixtures.topSites },
  management: { getAll: async () => [] },
};
