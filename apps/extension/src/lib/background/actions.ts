// Runs a result: the default action on Enter, or one from the Cmd+K menu.

import { browser } from "wxt/browser";
import type { ActionId, Context, Item } from "../types";
import { clearCalc, removeCalc } from "./calcHistory";
import { runCommand } from "./commands";
import { removeHistory } from "./history";
import { cachedSettings, loadSettings } from "../settings";
import { googleUrl, hasFilters } from "./operators";
import { closePopup } from "./popup";

/**
 * Where a row opens. Searches with @time / @verbatim filters, and the Google
 * Search Builder's row, go to Google; other searches use the default engine.
 */
const urlOf = async (item: Item): Promise<string | undefined> => {
  if (item.kind !== "search" || item.url) return item.url;
  const { searchBuilder } = cachedSettings() ?? (await loadSettings());
  return searchBuilder && hasFilters(item.title)
    ? googleUrl(item.title)
    : undefined;
};

const open = async (item: Item, inPlace: boolean, ctx: Context) => {
  const fromPopup = !ctx.tabId;
  if (fromPopup) await closePopup();
  if (ctx.windowId != null) {
    await browser.windows.update(ctx.windowId, { focused: true });
  }

  if (item.kind === "command") return runCommand(item, ctx);

  if (item.kind === "tab") {
    if (item.tabId == null || item.windowId == null) return;
    await browser.tabs.update(item.tabId, { active: true });
    await browser.windows.update(item.windowId, { focused: true });
    return;
  }

  let target: { id?: number } | undefined;
  if (inPlace) {
    target = ctx.tabId
      ? { id: ctx.tabId }
      : (
          await browser.tabs.query({
            active: true,
            windowId: ctx.windowId ?? undefined,
          })
        )[0];
  }

  const url = await urlOf(item);
  if (item.kind === "search" && !url) {
    if (!target) {
      target = await browser.tabs.create({
        windowId: ctx.windowId ?? undefined,
        url: "about:blank",
      });
    }
    await browser.search.query({ text: item.title, tabId: target.id });
    return;
  }

  if (target?.id != null) await browser.tabs.update(target.id, { url });
  else
    await browser.tabs.create({
      url,
      windowId: ctx.windowId ?? undefined,
    });
};

export const act = async (
  item: Item,
  action: ActionId,
  ctx: Context,
): Promise<unknown> => {
  switch (action) {
    case "open":
      return open(item, false, ctx);
    case "open-current":
      return open(item, true, ctx);
    case "open-window": {
      if (!ctx.tabId) await closePopup();
      const url = await urlOf(item);
      if (item.kind !== "search" || url) return browser.windows.create({ url });
      const win = await browser.windows.create({});
      return browser.search.query({
        text: item.title,
        tabId: win?.tabs?.[0]?.id,
      });
    }
    case "open-incognito":
      if (!ctx.tabId) await closePopup();
      return browser.windows.create({ url: item.url, incognito: true });
    case "remove-history":
      if (!item.url) return;
      return removeHistory(item.url);
    case "bookmark": {
      if (!item.url) return;
      const existing = await browser.bookmarks.search({ url: item.url });
      if (existing.length) {
        return Promise.all(existing.map((b) => browser.bookmarks.remove(b.id)));
      }
      return browser.bookmarks.create({ title: item.title, url: item.url });
    }
    case "remove-calc":
      return removeCalc(item.title);
    case "clear-calc":
      return clearCalc();
    case "ext-details":
      return browser.tabs.create({
        url: `chrome://extensions/?id=${(item.id ?? "").slice(4)}`,
        windowId: ctx.windowId ?? undefined,
      });
  }

  // Everything below acts on an open tab.
  const tabId = item.tabId;
  if (tabId == null) return;
  switch (action) {
    case "close-tab":
      return browser.tabs.remove(tabId);
    case "duplicate":
      return browser.tabs.duplicate(tabId);
    case "move-window":
      return browser.windows.create({ tabId });
    case "pin": {
      const tab = await browser.tabs.get(tabId);
      return browser.tabs.update(tabId, { pinned: !tab.pinned });
    }
    case "mute": {
      const tab = await browser.tabs.get(tabId);
      return browser.tabs.update(tabId, { muted: !tab.mutedInfo?.muted });
    }
    case "reload":
      return browser.tabs.reload(tabId);
  }
};
