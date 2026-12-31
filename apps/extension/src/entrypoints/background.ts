import { browser, type Browser } from "wxt/browser";
import { openSettings } from "@/lib/background/settingsWindow";
import { act } from "@/lib/background/actions";
import { registerBangs } from "@/lib/background/bangs";
import { registerBookmarks } from "@/lib/background/bookmarks";
import { newTabGate } from "@/lib/background/commands";
import {
  handleNewTabCreated,
  migrateNewTabSetting,
} from "@/lib/background/newTab";
import { currencyRate, recordCurrency } from "@/lib/background/currency";
import { loadDraft, saveDraft } from "@/lib/background/draft";
import { registerHistory } from "@/lib/background/history";
import {
  closePopup,
  isPopupOpen,
  openPopup,
  originWindowId,
  registerPopup,
} from "@/lib/background/popup";
import { recordCalc } from "@/lib/background/calcHistory";
import { cachedSettings, loadSettings, NEW_TAB_ACCESS } from "@/lib/settings";
import { weather } from "@/lib/background/weather";
import { query, scopedQuery, suggest } from "@/lib/background/search";
import { recordUse } from "@/lib/background/usage";
import type { Context, Message, Opening } from "@/lib/types";

// The overlay script, built from entrypoints/overlay.ts.
const OVERLAY = "/overlay.js";

// Listeners are registered synchronously in main() so Chrome can wake the
// worker for them.
export default defineBackground(() => {
  if (typeof __MITTY_PERF__ !== "undefined" && __MITTY_PERF__) {
    globalThis.__boot = Math.random();
    globalThis.__perfWorker = [];
  }
  registerHistory();
  registerBangs();
  registerBookmarks();
  registerPopup();
  void loadSettings();

  browser.runtime.onInstalled.addListener(({ reason }) => {
    migrateNewTabSetting(reason).catch(() => {});
  });

  // Kept in memory so Cmd+T can switch back without asking Chrome first.
  // Giving the access up reloads the extension (below), so only a grant needs
  // to refresh it.
  let newTabAccess = browser.permissions.contains(NEW_TAB_ACCESS);
  browser.permissions.onAdded.addListener(() => {
    newTabAccess = browser.permissions.contains(NEW_TAB_ACCESS);
  });

  // Chrome drops the required hosts along with the all-sites access covering
  // them, which breaks suggestions and bangs. Asking for them again would show
  // a prompt; a reload brings them back quietly.
  browser.permissions.onRemoved.addListener(({ origins }) => {
    if (origins?.some((origin) => NEW_TAB_ACCESS.origins.includes(origin)))
      browser.runtime.reload();
  });

  browser.commands.onCommand.addListener(async (command, tab) => {
    if (command !== "toggle-panel") return;
    if (isPopupOpen()) return closePopup();
    if (!tab) {
      [tab] = await browser.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
    }
    if (tab?.id != null && (await showOverlay(tab.id, "toggle"))) return;
    openPopup(tab?.windowId);
  });

  // Keep an open palette the same size while the page zooms. Fails quietly
  // on tabs Mitty can't script; those never have a palette open.
  browser.tabs.onZoomChange.addListener(({ tabId, newZoomFactor }) => {
    browser.scripting
      .executeScript({
        target: { tabId },
        args: [newZoomFactor],
        func: (zoom: number) => window.__mittyPanel?.setZoom(zoom),
      })
      .catch(() => {});
  });

  // Zen-style "+": the blank tab Chrome creates is closed and the panel
  // opens over the tab you were on. Enter then opens the result in a new tab.
  browser.tabs.onCreated.addListener((newTab) => {
    void handleNewTabCreated(newTab, {
      consumeAllowNext: () => {
        if (!newTabGate.allowNext) return false;
        newTabGate.allowNext = false;
        return true;
      },
      isEnabled: () => newTabAccess,
      getWindow: (windowId) => browser.windows.get(windowId).catch(() => null),
      queryTabs: (windowId) => browser.tabs.query({ windowId }),
      canInject: (tabId) => canInjectForNewTab(tabId),
      getTab: (tabId) => browser.tabs.get(tabId).catch(() => null),
      openOverlay: (tabId) => showOverlay(tabId, "open"),
      activateTab: (tabId) => browser.tabs.update(tabId, { active: true }),
      removeTab: (tabId) => browser.tabs.remove(tabId),
    });
  });

  browser.runtime.onMessage.addListener(
    (msg: Message, sender: Browser.runtime.MessageSender, reply) => {
      const perfStart =
        typeof __MITTY_PERF__ !== "undefined" && __MITTY_PERF__
          ? performance.now()
          : 0;
      const done =
        typeof __MITTY_PERF__ !== "undefined" && __MITTY_PERF__
          ? (res?: unknown) => {
              if (msg.type === "query") {
                globalThis.__perfWorker?.push({
                  type: msg.type,
                  q: msg.q,
                  scope: msg.scope,
                  ms: performance.now() - perfStart,
                });
              }
              reply(res);
            }
          : reply;
      const ctx: Context = sender.tab
        ? { windowId: sender.tab.windowId, tabId: sender.tab.id ?? null }
        : { windowId: originWindowId(), tabId: null };
      switch (msg.type) {
        case "openSettings":
          openSettings().then(
            () => done(true),
            () => done(false),
          );
          return true;
        case "query":
          (msg.scope ? scopedQuery(msg.q, msg.scope) : query(msg.q)).then(done);
          return true;
        case "suggest":
          suggest(msg.q).then(done);
          return true;
        case "currencyRate":
          currencyRate(msg.from, msg.to).then(done, () => done(null));
          return true;
        case "currencyUsed":
          recordCurrency(msg.to).then(
            () => done(true),
            () => done(false),
          );
          return true;
        case "weather":
          weather(msg.place, msg.unit).then(done, () => done(null));
          return true;
        case "calcUsed": {
          const settings = cachedSettings();
          if (settings) {
            if (settings.calcHistory) void recordCalc(msg.entry);
          } else {
            loadSettings().then((s) => {
              if (s.calcHistory) void recordCalc(msg.entry);
            });
          }
          return;
        }
        case "saveDraft":
          saveDraft(msg.draft).catch(() => {});
          return;
        case "draft":
          loadDraft().then(done, () => done(null));
          return true;
        case "act":
          act(msg.item, msg.action, ctx)
            .catch(() => {})
            .then(() => done(true));
          return true;
        case "used":
          if (typeof __MITTY_PERF__ !== "undefined" && __MITTY_PERF__) {
            recordUse(msg.q, msg.item).then(() => {
              globalThis.__perfWorker?.push({
                type: "used",
                q: msg.q,
                ms: performance.now() - perfStart,
              });
            });
          } else {
            recordUse(msg.q, msg.item);
          }
          return;
        case "close":
          closePopup();
          return;
      }
    },
  );
});

const canInjectForNewTab = async (tabId: number): Promise<boolean> => {
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId },
      // Automated browsers (Playwright, Puppeteer, WebDriver) set
      // navigator.webdriver; leave their new tabs untouched.
      func: () => !navigator.webdriver,
    });
    return res?.result === true;
  } catch {
    return false;
  }
};

const loadOpening = async (tabId: number): Promise<Opening> => {
  const [items, draft, zoom, settings] = await Promise.all([
    query("").catch(() => []),
    loadDraft().catch(() => null),
    browser.tabs.getZoom(tabId).catch(() => 1),
    loadSettings(),
  ]);
  return { items, draft, zoom, settings };
};

// Hands the panel its first rows, so it opens complete in one frame. The
// overlay script only runs the first time in a page; it picks up `opening`.
const showOverlay = async (
  tabId: number,
  method: "open" | "toggle",
): Promise<boolean> => {
  try {
    const target = { tabId };
    const [res] = await browser.scripting.executeScript({
      target,
      args: [method, await loadOpening(tabId)],
      func: (method: "open" | "toggle", opening: Opening) => {
        if (window.__mittyPanel) {
          window.__mittyPanel[method](opening);
          return true;
        }
        window.__mittyOpening = opening;
        return false;
      },
    });
    if (!res?.result) {
      await browser.scripting.executeScript({ target, files: [OVERLAY] });
    }
    return true;
  } catch {
    // chrome://, New Tab page, Web Store: fall back to a floating window.
    return false;
  }
};
