// Command entries: Chrome pages, tab and window actions, extension toggles.

import { browser } from "wxt/browser";
import type { Context, Item } from "../types";
import { cachedSettings, loadSettings } from "../settings";
import { openSettings } from "./settingsWindow";
import { looseMatches } from "./ranking";

/**
 * Set by the "Chrome default New Tab" command so the new tab listener lets its
 * tab through instead of replacing it with the palette.
 */
export const newTabGate = { allowNext: false };

const PAGES: Item[] = (
  [
    ["Settings", "chrome://settings", "⚙", "preferences options"],
    ["Downloads", "chrome://downloads", "↓", "files"],
    ["History", "chrome://history", "↺", "visited"],
    ["Extensions", "chrome://extensions", "⧉", "addons plugins"],
    [
      "Extension shortcuts",
      "chrome://extensions/shortcuts",
      "⌘",
      "keyboard keybindings hotkeys",
    ],
    ["Bookmark manager", "chrome://bookmarks", "★", "favorites"],
    ["Password manager", "chrome://password-manager", "⚿", "passwords login"],
    [
      "Clear browsing data",
      "chrome://settings/clearBrowserData",
      "✕",
      "cache cookies delete",
    ],
    ["Privacy and security", "chrome://settings/privacy", "⛨", ""],
    [
      "Site settings",
      "chrome://settings/content",
      "◎",
      "permissions camera microphone notifications location",
    ],
    ["Appearance", "chrome://settings/appearance", "◐", "theme font zoom"],
    ["Search engines", "chrome://settings/searchEngines", "⌕", "default"],
    ["Sync and Google services", "chrome://settings/syncSetup", "⇄", "account"],
    ["Experiments", "chrome://flags", "⚗", "flags"],
    ["About Chrome", "chrome://settings/help", "ⓘ", "version update"],
  ] as const
).map(([title, url, glyph, keywords]) => ({
  kind: "command",
  id: `page:${url}`,
  title,
  sub: url.replace("chrome://", ""),
  glyph,
  keywords,
  url,
  label: "Open",
}));

const ACTIONS: Item[] = (
  [
    ["new-tab-page", "Chrome default New Tab", "⊞", "newtab page google ntp"],
    [
      "settings",
      "Mitty Settings",
      "⚙",
      "preferences options addons extensions",
    ],
    ["new-window", "New window", "▢", ""],
    ["new-incognito", "New incognito window", "◒", "private"],
    ["reopen-closed", "Reopen closed tab", "↶", "undo restore"],
    ["duplicate", "Duplicate tab", "⎘", "copy"],
    ["pin", "Pin or unpin tab", "⌖", ""],
    ["mute", "Mute or unmute tab", "♪", "sound audio"],
    ["reload", "Reload tab", "⟳", "refresh"],
    ["hard-reload", "Hard reload tab", "⟳", "refresh cache"],
    ["bookmark", "Bookmark this tab", "☆", "save"],
    ["move-window", "Move tab to new window", "↗", "detach"],
    ["close-others", "Close other tabs", "⊖", ""],
    ["close-tab", "Close tab", "✕", ""],
  ] as const
).map(([id, title, glyph, keywords]) => ({
  kind: "command",
  id: `action:${id}`,
  title,
  glyph,
  keywords,
  label: "Run",
}));

// Open a sub-view of the palette that searches one source. The palette
// handles these itself; they never reach runCommand.
const VIEWS: Item[] = (
  [
    ["bookmarks", "Search Bookmarks", "★", "favorites saved folders"],
    ["history", "History Search", "↺", "visited recent past"],
    ["bangs", "Search Bangs", "!", "bang shortcuts duckduckgo sites"],
    [
      "calc",
      "Calculator History",
      "=",
      "calculations conversions currency math past answers",
    ],
    [
      "google",
      "Google Search Builder",
      "⌕",
      "help operators advanced site filetype intitle",
    ],
  ] as const
).map(([id, title, glyph, keywords]) => ({
  kind: "command",
  id: `mode:${id}`,
  title,
  glyph,
  keywords,
  label: "Open",
}));

/** Views that belong to an add-on, hidden while it is off. */
const VIEW_ADDON: Record<string, "bangs" | "searchBuilder" | "calcHistory"> = {
  "mode:bangs": "bangs",
  "mode:google": "searchBuilder",
  "mode:calc": "calcHistory",
};

async function extensionCommands(): Promise<Item[]> {
  const all = await browser.management.getAll();
  return all
    .filter((e) => e.type !== "theme" && e.id !== browser.runtime.id)
    .sort((a, b) => Number(b.enabled) - Number(a.enabled))
    .map((e) => ({
      kind: "command",
      id: `ext:${e.id}`,
      title: `${e.enabled ? "Disable" : "Enable"} ${e.name}`,
      sub: e.enabled ? "enabled" : "disabled",
      glyph: "⧉",
      keywords: "extension toggle",
      label: e.enabled ? "Disable" : "Enable",
    }));
}

export async function findCommands(text: string, all = false): Promise<Item[]> {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const settings = cachedSettings() ?? (await loadSettings());
  const views = VIEWS.filter((v) => {
    const addon = VIEW_ADDON[v.id ?? ""];
    return !addon || settings[addon];
  });
  const list = [...views, ...PAGES, ...ACTIONS, ...(await extensionCommands())];
  if (all && !words.length) return list;
  return list.filter((c) =>
    looseMatches(words, `${c.title} ${c.keywords} ${c.sub || ""}`),
  );
}

export async function runCommand(item: Item, ctx: Context): Promise<unknown> {
  const id = item.id ?? "";
  const kind = id.slice(0, id.indexOf(":"));
  const arg = id.slice(id.indexOf(":") + 1);

  if (kind === "ext") {
    const ext = await browser.management.get(arg);
    await browser.management.setEnabled(arg, !ext.enabled);
    return;
  }

  const [tab] = ctx.tabId
    ? [await browser.tabs.get(ctx.tabId)]
    : await browser.tabs.query({
        active: true,
        windowId: ctx.windowId ?? undefined,
      });

  if (kind === "page") {
    // Reuse an open tab for the same Chrome page instead of stacking copies.
    const open = (await browser.tabs.query({})).find((t) =>
      (t.url || "").startsWith(arg),
    );
    if (open?.id != null) {
      await browser.tabs.update(open.id, { active: true });
      await browser.windows.update(open.windowId, { focused: true });
    } else {
      await browser.tabs.create({ url: arg, windowId: tab?.windowId });
    }
    return;
  }

  switch (arg) {
    case "settings":
      return openSettings();
    case "new-tab-page":
      newTabGate.allowNext = true;
      return browser.tabs.create({
        url: "chrome://newtab",
        windowId: tab?.windowId,
      });
    case "new-window":
      return browser.windows.create({});
    case "new-incognito":
      return browser.windows.create({ incognito: true });
    case "reopen-closed":
      return browser.sessions.restore();
  }

  if (tab?.id == null) return;
  switch (arg) {
    case "duplicate":
      return browser.tabs.duplicate(tab.id);
    case "pin":
      return browser.tabs.update(tab.id, { pinned: !tab.pinned });
    case "mute":
      return browser.tabs.update(tab.id, { muted: !tab.mutedInfo?.muted });
    case "reload":
      return browser.tabs.reload(tab.id);
    case "hard-reload":
      return browser.tabs.reload(tab.id, { bypassCache: true });
    case "bookmark":
      return browser.bookmarks.create({ title: tab.title, url: tab.url });
    case "move-window":
      return browser.windows.create({ tabId: tab.id });
    case "close-others": {
      const others = await browser.tabs.query({
        windowId: tab.windowId,
        pinned: false,
      });
      return browser.tabs.remove(
        others.flatMap((t) => (t.id != null && t.id !== tab.id ? [t.id] : [])),
      );
    }
    case "close-tab":
      return browser.tabs.remove(tab.id);
  }
}
