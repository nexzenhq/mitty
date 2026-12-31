// Decides whether a newly created blank tab should be replaced by Mitty's
// overlay. Leaves agent/extension/automation tabs untouched whenever Chrome
// exposes a distinguishing signal.
//
// Platform limit: Chrome's tabs.onCreated does not expose who initiated a tab,
// so a bare tabs.create({}) in the focused normal window, or one whose opener
// is the tab you were on (active, ungrouped, no immediate navigation or
// grouping), is indistinguishable from Cmd+T without extra permissions like
// "debugger".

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
 * True while a tab is still a blank New Tab outside any tab group. Tab groups
 * are used by browser-agent extensions, so a grouped tab is theirs.
 */
const isUntouchedNewTab = (tab: NewTabInfo): boolean =>
  isBlankNewTabUrl(tab) &&
  (tab.groupId == null || tab.groupId === TAB_GROUP_ID_NONE);

/**
 * True only for a foreground, untouched blank new tab that looks
 * user-initiated (Cmd+T / "+"). Background tabs are skipped.
 */
export const isUserNewTabCandidate = (tab: NewTabInfo): boolean =>
  Boolean(tab.active) && isUntouchedNewTab(tab);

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
  if (newTab.id == null || newTab.windowId == null) return false;

  if (!(await deps.isEnabled())) return false;
  const newTabId = newTab.id;
  const opener = newTab.openerTabId;

  // Recent Chrome (seen on 159) sets openerTabId to the tab you were on for
  // Cmd+T and "+". Switch back to it before anything else, so the blank page
  // is gone after one call: Chrome's browser process is busy building the
  // New Tab page, and on a real profile each call waits behind it. Checks
  // run after; any bail returns to the new tab.
  let switched = false;
  if (opener != null) {
    if (
      !(await deps.activateTab(opener).then(
        () => true,
        () => false,
      ))
    ) {
      return false;
    }
    switched = true;
  }
  const giveBack = async () => {
    if (switched) await deps.activateTab(newTabId).catch(() => {});
    return false;
  };

  const [win, tabs] = await Promise.all([
    deps.getWindow(newTab.windowId),
    deps.queryTabs(newTab.windowId),
  ]);
  // Popup, app and devtools windows keep Chrome's own New Tab.
  if (win?.type !== "normal") return giveBack();

  // The fresh copy catches an extension that navigated or grouped this tab
  // right after tabs.create({}).
  const current = tabs.find((t) => t.id === newTabId);
  if (!current || !isUntouchedNewTab(current)) return giveBack();
  if (!switched && !current.active) return false;

  // With an opener, it is the tab to return to, and it must be in this
  // window. Without one (older Chrome, tabs.create({})), use the last tab
  // you were on, and require a focused window so an agent driving Chrome
  // while you're in another app keeps its tab. Chrome can report a real
  // Cmd+T window as unfocused, so the opener case skips that check.
  const prev =
    opener != null
      ? tabs.find((t) => t.id === opener)
      : tabs
          .filter((t) => t.id !== newTabId)
          .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  if (prev?.id == null) return giveBack();
  if (!switched) {
    if (!win.focused) return false;
    await deps.activateTab(prev.id);
    switched = true;
  }

  if (!(await deps.canInject(prev.id))) return giveBack();
  if (!(await deps.openOverlay(prev.id))) return giveBack();

  // Final re-check right before closing in case the tab navigated or was
  // grouped while the overlay was injecting into prev. It is in the
  // background now, so it no longer counts as active.
  const latest = await deps.getTab(newTab.id);
  if (!latest || !isUntouchedNewTab(latest)) return giveBack();

  await deps.removeTab(newTabId);
  return true;
};
