importScripts("commands.js", "bangs.js", "history.js");

const PANEL_W = 720;
const PANEL_H = 470;
const SELF = `chrome-extension://${chrome.runtime.id}/`;

let popupWinId = null;
let originWinId = null;

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "toggle-panel") return;
  if (popupWinId !== null) return closePopup();
  if (!tab) {
    [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  }
  if (tab && (await injectOverlay(tab))) return;
  openPopup(tab?.windowId);
});

// Zen-style "+": the blank tab Chrome creates is closed and the panel
// opens over the tab you were on. Enter then opens the result in a new tab.
// Set by the "Chrome New Tab page" command so its tab isn't intercepted.
let allowNextNewTab = false;

chrome.tabs.onCreated.addListener(async (newTab) => {
  const url = newTab.pendingUrl || newTab.url || "";
  if (!url.startsWith("chrome://newtab")) return;
  if (allowNextNewTab) {
    allowNextNewTab = false;
    return;
  }

  const siblings = await chrome.tabs.query({ windowId: newTab.windowId });
  const [prev] = siblings
    .filter((t) => t.id !== newTab.id)
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  // New window, or previous page is chrome:// etc: keep Chrome's New Tab.
  if (!prev || !(await canInject(prev))) return;

  await chrome.tabs.update(prev.id, { active: true });
  await chrome.tabs.remove(newTab.id);
  await openOverlay(prev);
});

async function canInject(tab) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => true,
    });
    return true;
  } catch {
    return false;
  }
}

// Open (never toggle) the panel in a tab.
async function openOverlay(tab) {
  try {
    const [{ result: existing }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        if (!window.__mittyPanel) return false;
        window.__mittyPanel.open();
        return true;
      },
    });
    if (!existing) await injectOverlay(tab);
  } catch {}
}

async function injectOverlay(tab) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["overlay.js"],
    });
    return true;
  } catch {
    // chrome://, New Tab page, Web Store: fall back to a floating window.
    return false;
  }
}

async function openPopup(windowId) {
  originWinId = windowId ?? (await chrome.windows.getLastFocused()).id;
  const win = await chrome.windows.get(originWinId);
  const left = Math.round(win.left + (win.width - PANEL_W) / 2);
  const top = Math.round(win.top + win.height * 0.18);
  const popup = await chrome.windows.create({
    url: "panel.html",
    type: "popup",
    width: PANEL_W,
    height: PANEL_H,
    left: Math.max(left, 0),
    top: Math.max(top, 0),
    focused: true,
  });
  popupWinId = popup.id;
}

async function closePopup() {
  if (popupWinId === null) return;
  const id = popupWinId;
  popupWinId = null;
  try {
    await chrome.windows.remove(id);
  } catch {}
}

chrome.windows.onRemoved.addListener((id) => {
  if (id === popupWinId) popupWinId = null;
});

chrome.windows.onFocusChanged.addListener((id) => {
  if (id === chrome.windows.WINDOW_ID_NONE) return;
  if (popupWinId !== null && id !== popupWinId) closePopup();
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "query") {
    query(msg.q).then(reply);
    return true;
  }
  if (msg.type === "suggest") {
    suggest(msg.q).then(reply);
    return true;
  }
  if (msg.type === "open") {
    const ctx = sender.tab
      ? { windowId: sender.tab.windowId, tabId: sender.tab.id }
      : { windowId: originWinId, tabId: null };
    open(msg.item, msg.inPlace, ctx).then(() => reply(true));
    return true;
  }
  if (msg.type === "act") {
    const ctx = sender.tab
      ? { windowId: sender.tab.windowId, tabId: sender.tab.id }
      : { windowId: originWinId, tabId: null };
    act(msg.item, msg.action, ctx)
      .catch(() => {})
      .then(() => reply(true));
    return true;
  }
  if (msg.type === "close") closePopup();
  if (msg.type === "resize" && popupWinId !== null) {
    chrome.windows.update(popupWinId, { height: Math.round(msg.height) });
  }
});

function toUrl(q) {
  if (/\s/.test(q)) return null;
  if (/^[a-z][\w+.-]*:\/\//i.test(q) || /^(about|chrome):/i.test(q)) return q;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(q)) return `http://${q}`;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(q)) return `http://${q}`;
  if (/^[^/\s]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q)) return `https://${q}`;
  return null;
}

function matches(words, ...fields) {
  const hay = fields.join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ---- ranking ----

const DAY = 24 * 60 * 60 * 1000;
const RESULTS = 14;

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

// Does some word in t start with w?
function hasWordStart(t, w) {
  for (let i = t.indexOf(w); i !== -1; i = t.indexOf(w, i + 1)) {
    if (i === 0 || !WORD_CHAR.test(t[i - 1])) return true;
  }
  return false;
}

// How well the words match: host/title prefix > word start > substring.
// 0 means some word didn't match at all. f comes from textFields().
function textScore(words, { t, u, host }) {
  let total = 0;
  for (const w of words) {
    if (host.startsWith(w)) total += 4;
    else if (t.startsWith(w)) total += 3.5;
    else if (hasWordStart(t, w)) total += 2.5;
    else if (host.includes(w)) total += 2;
    else if (t.includes(w)) total += 1;
    else if (u.includes(w)) total += 0.3;
    else return 0;
  }
  return total / words.length;
}

// Visits, typed count and recency, roughly like Chrome's frecency.
function frecency(c, now) {
  return (
    Math.log2(1 + c.visits) +
    1.5 * Math.log2(1 + c.typed) +
    3 * Math.exp(-(now - c.last) / (14 * DAY))
  );
}

const KIND_BOOST = { tab: 2, bookmark: 1.5, history: 0 };

async function query(raw) {
  const q = (raw || "").trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);

  // ">" switches to command-only mode, like VS Code.
  if (q.startsWith(">")) return findCommands(q.slice(1), true);

  // "!yt cats": resolve the bang locally. No bang: fall through to Google.
  const bangs = await bangRows(q);
  if (bangs) return withIcons(bangs);

  const tabs = (await chrome.tabs.query({})).filter(
    (t) => t.url && !t.url.startsWith(SELF),
  );

  if (!q) {
    loadHistory(); // warm the index while the panel is open
    return withIcons(await emptyRows(tabs));
  }

  const now = Date.now();
  const cands = new Map();
  const add = (url, title, kind, sig = {}) => {
    if (!url || url.startsWith(SELF)) return;
    const c = cands.get(url) || {
      url,
      title: title || url,
      kind,
      visits: 0,
      typed: 0,
      last: 0,
    };
    // An open tab wins the row; a bookmark beats plain history.
    if (KIND_BOOST[kind] > KIND_BOOST[c.kind]) c.kind = kind;
    if (kind === "tab") {
      Object.assign(c, sig.tab);
      c.f = null; // title may have changed
    }
    c.f ??= sig.f;
    c.visits = Math.max(c.visits, sig.visits || 0);
    c.typed = Math.max(c.typed, sig.typed || 0);
    c.last = Math.max(c.last, sig.last || 0);
    cands.set(url, c);
  };

  const [history, bookmarks] = await Promise.all([
    searchHistory(q, words),
    chrome.bookmarks.search(q),
  ]);
  history.forEach((h) => add(h.url, h.title, "history", h));
  bookmarks
    .filter((b) => b.url)
    .slice(0, 20)
    .forEach((b) => add(b.url, b.title, "bookmark", { last: b.dateLastUsed }));
  tabs
    .filter((t) => matches(words, t.title, t.url))
    .forEach((t) =>
      add(t.url, t.title, "tab", {
        last: t.lastAccessed,
        tab: { tabId: t.id, windowId: t.windowId, title: t.title || t.url },
      }),
    );
  // Bookmarks/history for a URL that's open in a tab become "Switch to Tab".
  for (const t of tabs) {
    const c = cands.get(t.url);
    if (c && c.kind !== "tab") {
      Object.assign(c, { kind: "tab", tabId: t.id, windowId: t.windowId });
    }
  }

  const ranked = [...cands.values()]
    .map((c) => {
      const text = textScore(words, (c.f ??= textFields(c.title, c.url)));
      return {
        c,
        text,
        score: 3 * text + frecency(c, now) + KIND_BOOST[c.kind],
      };
    })
    .filter((r) => r.text > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ c }) => ({
      kind: c.kind,
      title: c.title,
      url: c.url,
      ...(c.kind === "tab" && { tabId: c.tabId, windowId: c.windowId }),
    }));

  // What you typed goes first (like Chrome), unless it's an address or a
  // single word that is the start of a site's hostname ("git" -> github).
  const rows = [];
  const url = toUrl(q);
  if (url) rows.push({ kind: "url", title: url, url });
  else if (
    words.length === 1 &&
    q.length >= 2 &&
    ranked[0] &&
    hostOf(ranked[0].url).startsWith(words[0])
  ) {
    rows.push(ranked.shift());
  }
  rows.push({ kind: "search", title: q });
  const same = (a, b) => {
    try {
      return new URL(a).href === new URL(b).href;
    } catch {
      return a === b;
    }
  };
  rows.push(
    ...ranked.filter((r) => !url || !same(r.url, url)).slice(0, RESULTS),
  );
  if (q.length >= 2) rows.push(...(await findCommands(q)).slice(0, 4));

  return withIcons(rows);
}

// Empty query: top sites, then recent tabs.
async function emptyRows(tabs) {
  const out = [];
  const seen = new Set();
  const tabByUrl = new Map(tabs.map((t) => [t.url, t]));
  const push = (item) => {
    if (seen.has(item.url)) return;
    seen.add(item.url);
    const tab = item.kind !== "tab" && tabByUrl.get(item.url);
    out.push(
      tab
        ? { ...item, kind: "tab", tabId: tab.id, windowId: tab.windowId }
        : item,
    );
  };
  (await chrome.topSites.get())
    .slice(0, 8)
    .forEach((s) => push({ kind: "top", title: s.title, url: s.url }));
  tabs
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    .slice(0, 10)
    .forEach((t) =>
      push({
        kind: "tab",
        title: t.title || t.url,
        url: t.url,
        tabId: t.id,
        windowId: t.windowId,
      }),
    );
  return out.slice(0, 18);
}

// ---- live Google suggestions ----

const SUGGEST_URL =
  "https://suggestqueries.google.com/complete/search?client=chrome&ie=UTF-8&oe=UTF-8&q=";
const suggestCache = new Map();
let suggestAbort = null;

async function suggest(raw) {
  const q = (raw || "").trim();
  if (!q || q.startsWith(">") || /(^|\s)!/.test(q) || toUrl(q)) return [];
  const key = q.toLowerCase();
  if (suggestCache.has(key)) return suggestCache.get(key);

  suggestAbort?.abort();
  const ctrl = new AbortController();
  suggestAbort = ctrl;
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const res = await fetch(SUGGEST_URL + encodeURIComponent(q), {
      signal: ctrl.signal,
      credentials: "omit",
    });
    const [, list = [], , , meta = {}] = await res.json();
    const types = meta["google:suggesttype"] || [];
    const out = list
      .filter((s, i) => (types[i] || "QUERY") === "QUERY")
      .filter((s) => s.toLowerCase() !== key)
      .slice(0, 4);
    suggestCache.set(key, out);
    if (suggestCache.size > 200) {
      suggestCache.delete(suggestCache.keys().next().value);
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function withIcons(rows) {
  return rows.map((item) => {
    const page = item.iconUrl || item.url;
    return {
      ...item,
      icon:
        page && item.kind !== "command"
          ? `${SELF}_favicon/?pageUrl=${encodeURIComponent(page)}&size=32`
          : null,
    };
  });
}

async function open(item, inPlace, ctx) {
  const fromPopup = !ctx.tabId;
  if (fromPopup) await closePopup();
  if (ctx.windowId != null) {
    await chrome.windows.update(ctx.windowId, { focused: true });
  }

  if (item.kind === "command") return runCommand(item, ctx);

  if (item.kind === "tab") {
    await chrome.tabs.update(item.tabId, { active: true });
    await chrome.windows.update(item.windowId, { focused: true });
    return;
  }

  let target = null;
  if (inPlace) {
    target = ctx.tabId
      ? { id: ctx.tabId }
      : (await chrome.tabs.query({ active: true, windowId: ctx.windowId }))[0];
  }

  if (item.kind === "search") {
    if (!target) {
      target = await chrome.tabs.create({
        windowId: ctx.windowId ?? undefined,
        url: "about:blank",
      });
    }
    await chrome.search.query({ text: item.title, tabId: target.id });
    return;
  }

  if (target) await chrome.tabs.update(target.id, { url: item.url });
  else
    await chrome.tabs.create({
      url: item.url,
      windowId: ctx.windowId ?? undefined,
    });
}

// Secondary actions from the Cmd+K menu.
async function act(item, action, ctx) {
  switch (action) {
    case "open":
      return open(item, false, ctx);
    case "open-current":
      return open(item, true, ctx);
    case "open-window": {
      if (!ctx.tabId) await closePopup();
      if (item.kind !== "search")
        return chrome.windows.create({ url: item.url });
      const win = await chrome.windows.create({});
      return chrome.search.query({ text: item.title, tabId: win.tabs[0].id });
    }
    case "open-incognito":
      if (!ctx.tabId) await closePopup();
      return chrome.windows.create({ url: item.url, incognito: true });
    case "close-tab":
      return chrome.tabs.remove(item.tabId);
    case "duplicate":
      return chrome.tabs.duplicate(item.tabId);
    case "move-window":
      return chrome.windows.create({ tabId: item.tabId });
    case "pin": {
      const tab = await chrome.tabs.get(item.tabId);
      return chrome.tabs.update(tab.id, { pinned: !tab.pinned });
    }
    case "mute": {
      const tab = await chrome.tabs.get(item.tabId);
      return chrome.tabs.update(tab.id, { muted: !tab.mutedInfo?.muted });
    }
    case "reload":
      return chrome.tabs.reload(item.tabId);
    case "remove-history":
      return chrome.history.deleteUrl({ url: item.url });
    case "bookmark": {
      const existing = await chrome.bookmarks.search({ url: item.url });
      if (existing.length) {
        return Promise.all(existing.map((b) => chrome.bookmarks.remove(b.id)));
      }
      return chrome.bookmarks.create({ title: item.title, url: item.url });
    }
    case "ext-details":
      return chrome.tabs.create({
        url: `chrome://extensions/?id=${item.id.slice(4)}`,
        windowId: ctx.windowId ?? undefined,
      });
  }
}
