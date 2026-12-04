// Mitty Search command entries. Loaded by background.js via importScripts.

const PAGES = [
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
].map(([title, url, glyph, keywords]) => ({
  kind: "command",
  id: `page:${url}`,
  title,
  sub: url.replace("chrome://", ""),
  glyph,
  keywords,
  url,
  label: "Open",
}));

const ACTIONS = [
  [
    "new-tab-page",
    "Chrome New Tab page",
    "\u229e",
    "newtab default google ntp",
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
].map(([id, title, glyph, keywords]) => ({
  kind: "command",
  id: `action:${id}`,
  title,
  glyph,
  keywords,
  label: "Run",
}));

async function extensionCommands() {
  const all = await chrome.management.getAll();
  return all
    .filter((e) => e.type !== "theme" && e.id !== chrome.runtime.id)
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

async function findCommands(text, all) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const list = [...PAGES, ...ACTIONS, ...(await extensionCommands())];
  if (all && !words.length) return list;
  return list.filter((c) => {
    const hay = `${c.title} ${c.keywords} ${c.sub || ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

async function runCommand(item, ctx) {
  const [kind, arg] = [
    item.id.slice(0, item.id.indexOf(":")),
    item.id.slice(item.id.indexOf(":") + 1),
  ];

  if (kind === "ext") {
    const ext = await chrome.management.get(arg);
    await chrome.management.setEnabled(arg, !ext.enabled);
    return;
  }

  const [tab] = ctx.tabId
    ? [await chrome.tabs.get(ctx.tabId)]
    : await chrome.tabs.query({ active: true, windowId: ctx.windowId });

  if (kind === "page") {
    // Reuse an open tab for the same Chrome page instead of stacking copies.
    const open = (await chrome.tabs.query({})).find((t) =>
      (t.url || "").startsWith(arg),
    );
    if (open) {
      await chrome.tabs.update(open.id, { active: true });
      await chrome.windows.update(open.windowId, { focused: true });
    } else {
      await chrome.tabs.create({ url: arg, windowId: tab?.windowId });
    }
    return;
  }

  switch (arg) {
    case "new-tab-page":
      allowNextNewTab = true;
      return chrome.tabs.create({
        url: "chrome://newtab",
        windowId: tab?.windowId,
      });
    case "new-window":
      return chrome.windows.create({});
    case "new-incognito":
      return chrome.windows.create({ incognito: true });
    case "reopen-closed":
      return chrome.sessions.restore();
  }

  if (!tab) return;
  switch (arg) {
    case "duplicate":
      return chrome.tabs.duplicate(tab.id);
    case "pin":
      return chrome.tabs.update(tab.id, { pinned: !tab.pinned });
    case "mute":
      return chrome.tabs.update(tab.id, { muted: !tab.mutedInfo?.muted });
    case "reload":
      return chrome.tabs.reload(tab.id);
    case "hard-reload":
      return chrome.tabs.reload(tab.id, { bypassCache: true });
    case "bookmark":
      return chrome.bookmarks.create({ title: tab.title, url: tab.url });
    case "move-window":
      return chrome.windows.create({ tabId: tab.id });
    case "close-others": {
      const others = await chrome.tabs.query({
        windowId: tab.windowId,
        pinned: false,
      });
      return chrome.tabs.remove(
        others.filter((t) => t.id !== tab.id).map((t) => t.id),
      );
    }
    case "close-tab":
      return chrome.tabs.remove(tab.id);
  }
}
