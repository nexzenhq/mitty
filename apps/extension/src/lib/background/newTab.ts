// Decides whether a newly created blank tab should be replaced by Mitty's
// overlay. Leaves agent/extension/automation tabs untouched whenever Chrome
// exposes a distinguishing signal.
//
// Platform limit: Chrome's tabs.onCreated does not expose who initiated a tab,
// so a bare tabs.create({}) in the focused normal window (active, ungrouped,
// no immediate navigation/grouping) is indistinguishable from Cmd+T without
// extra permissions like "debugger".

import { browser, type Browser } from "wxt/browser";
import { NEW_TAB_ACCESS } from "../settings";

const TAB_GROUP_ID_NONE = -1;

export type NewTabInfo = Pick<
  Browser.tabs.Tab,
  | "id"
  | "windowId"
  | "active"
  | "groupId"
  | "openerTabId"
  | "pendingUrl"
  | "url"
  | "lastAccessed"
>;

export type NewTabWindow = Pick<Browser.windows.Window, "focused" | "type">;

export interface NewTabDeps {
  consumeAllowNext: () => boolean;
  isEnabled: () => Promise<boolean> | boolean;
  getWindow: (windowId: number) => Promise<NewTabWindow | null>;
  queryTabs: (windowId: number) => Promise<NewTabInfo[]>;
  canInject: (tabId: number) => Promise<boolean>;
  getTab: (tabId: number) => Promise<NewTabInfo | null>;
  openOverlay: (tabId: number) => Promise<boolean>;
  activateTab: (tabId: number) => Promise<unknown>;
  removeTab: (tabId: number) => Promise<unknown>;
}

/**
 * "Open on new tab" used to be a synced setting on top of all-sites access that
 * every install had. Chrome keeps that access across the update, so hand it
 * back for anyone who had the setting off. Synced devices update at different
 * times, so the old key stays and each device marks itself done. It does that
 * first, because giving up access reloads the extension.
 */
export const migrateNewTabSetting = async (
  reason: `${Browser.runtime.OnInstalledReason}`,
) => {
  const { newTabMigrated } = await browser.storage.local.get("newTabMigrated");
  if (newTabMigrated) return;
  await browser.storage.local.set({ newTabMigrated: true });
  if (reason === "install") return;
  const { openOnNewTab } = await browser.storage.sync.get("openOnNewTab");
  if (openOnNewTab === false) await browser.permissions.remove(NEW_TAB_ACCESS);
};

/** True when a tab is pointing at Chrome's blank New Tab page. */
export const isBlankNewTabUrl = (
  tab: Pick<NewTabInfo, "pendingUrl" | "url">,
): boolean => (tab.pendingUrl || tab.url || "").startsWith("chrome://newtab");

/**
 * True only for a foreground, standalone blank new tab that looks
 * user-initiated (Cmd+T / "+"). Background tabs and tabs inside a tab group
 * (used by browser-agent extensions) are skipped.
 */
export const isUserNewTabCandidate = (tab: NewTabInfo): boolean => {
  if (!isBlankNewTabUrl(tab)) return false;
  if (!tab.active) return false;
  if (tab.groupId != null && tab.groupId !== TAB_GROUP_ID_NONE) return false;
  return true;
};

/**
 * True only for the focused standard browser window. Skips unfocused windows
 * (e.g. an agent driving Chrome while the user is in another app) and
 * popup/app/devtools windows.
 */
export const isFocusedNormalWindow = (
  win: NewTabWindow | null | undefined,
): boolean => Boolean(win?.focused && win.type === "normal");

/**
 * Handles Chrome's tabs.onCreated event for Zen-style "+" interception.
 * Returns true if the blank tab was replaced with Mitty's overlay.
 */
export const handleNewTabCreated = async (
  newTab: NewTabInfo,
  deps: NewTabDeps,
): Promise<boolean> => {
  if (!isBlankNewTabUrl(newTab)) return false;
  if (deps.consumeAllowNext()) return false;
  if (!isUserNewTabCandidate(newTab)) return false;
  if (!(await deps.isEnabled())) return false;
  if (newTab.id == null || newTab.windowId == null) return false;

  const [win, siblings] = await Promise.all([
    deps.getWindow(newTab.windowId),
    deps.queryTabs(newTab.windowId),
  ]);
  if (!isFocusedNormalWindow(win)) return false;

  const [prev] = siblings
    .filter((t) => t.id !== newTab.id)
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  if (!prev?.id) return false;
  // Recent Chrome (seen on 159) sets openerTabId to the tab you were on for
  // Cmd+T and "+". An opener pointing anywhere else means something else did.
  if (newTab.openerTabId != null && newTab.openerTabId !== prev.id) {
    return false;
  }
  if (!(await deps.canInject(prev.id))) return false;

  // Re-check before injecting: an extension may have already navigated or
  // grouped this tab right after tabs.create({}).
  const beforeOpen = await deps.getTab(newTab.id);
  if (!beforeOpen || !isUserNewTabCandidate(beforeOpen)) return false;

  if (!(await deps.openOverlay(prev.id))) return false;

  // Final re-check right before closing in case the tab navigated or was
  // grouped while the overlay was injecting into prev.
  const latest = await deps.getTab(newTab.id);
  if (!latest || !isUserNewTabCandidate(latest)) return false;

  await deps.activateTab(prev.id);
  await deps.removeTab(newTab.id);
  return true;
};
