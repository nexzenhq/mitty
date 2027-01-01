import { describe, expect, mock, test } from "bun:test";
import type { NewTabDeps, NewTabInfo } from "@/lib/background/newTab";

let local: Record<string, unknown> = {};
let sync: Record<string, unknown> = {};
let removals = 0;
mock.module("wxt/browser", () => ({
  browser: {
    storage: {
      local: {
        get: async () => local,
        set: async (items: object) => Object.assign(local, items),
      },
      sync: { get: async () => sync },
    },
    permissions: { remove: async () => ++removals },
  },
}));

const { handleNewTabCreated, migrateNewTabSetting } =
  await import("@/lib/background/newTab");

const makeTab = (overrides: Partial<NewTabInfo> = {}): NewTabInfo => ({
  id: 2,
  windowId: 10,
  active: true,
  groupId: -1,
  pendingUrl: "chrome://newtab/",
  lastAccessed: 2000,
  ...overrides,
});

const prevTab: NewTabInfo = {
  id: 1,
  windowId: 10,
  active: false,
  groupId: -1,
  url: "https://docs.google.com/presentation/d/123",
  lastAccessed: 1000,
};

const makeHarness = (overrides: Partial<NewTabDeps> = {}) => {
  const calls: string[] = [];
  let currentTab: NewTabInfo | null = makeTab();
  const deps: NewTabDeps = {
    consumeAllowNext: () => false,
    isEnabled: () => true,
    getWindow: async () => ({ focused: true, type: "normal" }),
    queryTabs: async () => [prevTab, currentTab!],
    canInject: async () => true,
    getTab: async () => currentTab,
    openOverlay: async (tabId) => {
      calls.push(`open:${tabId}`);
      return true;
    },
    activateTab: async (tabId) => {
      calls.push(`activate:${tabId}`);
      // Like Chrome: activating another tab sends the new tab to the background.
      if (currentTab) currentTab = { ...currentTab, active: tabId === 2 };
    },
    removeTab: async (tabId) => {
      calls.push(`remove:${tabId}`);
    },
    ...overrides,
  };
  return {
    deps,
    calls,
    setCurrentTab: (tab: NewTabInfo | null) => {
      currentTab = tab;
    },
  };
};

describe("handleNewTabCreated", () => {
  test("replaces a user-initiated blank tab after mounting overlay on prev", async () => {
    const { deps, calls } = makeHarness();
    const intercepted = await handleNewTabCreated(makeTab(), deps);
    expect(intercepted).toBe(true);
    expect(calls).toEqual(["activate:1", "open:1", "remove:2"]);
  });

  test("replaces a Chrome 159+ Cmd+T tab whose opener is the tab you were on", async () => {
    // Chrome can report the window as unfocused during a real Cmd+T.
    for (const focused of [true, false]) {
      const { deps, calls } = makeHarness({
        getWindow: async () => ({ focused, type: "normal" }),
      });
      const intercepted = await handleNewTabCreated(
        makeTab({ openerTabId: 1 }),
        deps,
      );
      expect(intercepted).toBe(true);
      expect(calls).toEqual(["activate:1", "open:1", "remove:2"]);
    }
  });

  test("leaves background, grouped, and unfocused-window tabs alone", async () => {
    for (const tab of [
      makeTab({ active: false }),
      makeTab({ groupId: 7 }),
      makeTab({ pendingUrl: "https://derf.ardzero.com/applications" }),
    ]) {
      const { deps, calls } = makeHarness();
      expect(await handleNewTabCreated(tab, deps)).toBe(false);
      expect(calls).toEqual([]);
    }

    // An opener outside this window: switched to first, then handed back.
    const foreign = makeHarness();
    expect(
      await handleNewTabCreated(makeTab({ openerTabId: 99 }), foreign.deps),
    ).toBe(false);
    expect(foreign.calls).toEqual(["activate:99", "activate:2"]);

    const unfocused = makeHarness({
      getWindow: async () => ({ focused: false, type: "normal" }),
    });
    expect(await handleNewTabCreated(makeTab(), unfocused.deps)).toBe(false);
    expect(unfocused.calls).toEqual([]);

    const popup = makeHarness({
      getWindow: async () => ({ focused: true, type: "popup" }),
    });
    expect(await handleNewTabCreated(makeTab(), popup.deps)).toBe(false);
    expect(popup.calls).toEqual([]);
  });

  test("skips when webdriver/injection check rejects or allowNext is set", async () => {
    const automated = makeHarness({ canInject: async () => false });
    expect(await handleNewTabCreated(makeTab(), automated.deps)).toBe(false);
    expect(automated.calls).toEqual(["activate:1", "activate:2"]);

    const gated = makeHarness({ consumeAllowNext: () => true });
    expect(await handleNewTabCreated(makeTab(), gated.deps)).toBe(false);
    expect(gated.calls).toEqual([]);
  });

  test("does not close an extension-created blank tab that navigates or groups during injection", async () => {
    const navigated = makeHarness();
    navigated.deps.openOverlay = async (tabId) => {
      navigated.calls.push(`open:${tabId}`);
      navigated.setCurrentTab(
        makeTab({ pendingUrl: "https://derf.ardzero.com/applications" }),
      );
      return true;
    };
    expect(await handleNewTabCreated(makeTab(), navigated.deps)).toBe(false);
    expect(navigated.calls).toEqual(["activate:1", "open:1", "activate:2"]);

    const grouped = makeHarness();
    grouped.deps.openOverlay = async (tabId) => {
      grouped.calls.push(`open:${tabId}`);
      grouped.setCurrentTab(makeTab({ groupId: 9 }));
      return true;
    };
    expect(await handleNewTabCreated(makeTab(), grouped.deps)).toBe(false);
    expect(grouped.calls).toEqual(["activate:1", "open:1", "activate:2"]);
  });

  test("keeps the new tab open if opening the overlay fails", async () => {
    const { deps, calls } = makeHarness({ openOverlay: async () => false });
    expect(await handleNewTabCreated(makeTab(), deps)).toBe(false);
    expect(calls).toEqual(["activate:1", "activate:2"]);
  });
});

describe("migrateNewTabSetting", () => {
  const run = async (
    stored: Record<string, unknown>,
    ...reasons: ("install" | "update")[]
  ) => {
    local = {};
    sync = stored;
    removals = 0;
    for (const reason of reasons) await migrateNewTabSetting(reason);
    return removals;
  };

  test("gives up all-sites access once if the old setting was off", async () => {
    expect(await run({ openOnNewTab: false }, "update", "update")).toBe(1);
    // Other synced devices still have to read it when they update.
    expect(sync).toEqual({ openOnNewTab: false });
  });

  test("keeps access that was on, or granted after a fresh install", async () => {
    expect(await run({}, "update")).toBe(0);
    expect(await run({ openOnNewTab: false }, "install", "update")).toBe(0);
  });
});
