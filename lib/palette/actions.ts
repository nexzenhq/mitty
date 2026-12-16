// Actions offered for each kind of result, in Cmd+K menu order.
// The first one runs on Enter.

import type { ActionId, Item } from "../types";

export interface PaletteAction {
  /** "complete", "copy" and "edit" run in the page; the rest go to the worker. */
  id: ActionId | "complete" | "copy" | "edit";
  title: string;
  glyph: string;
  /** Shortcut spec, e.g. "shift+meta+c". Empty for none. */
  keys: string;
  /** Text to copy, for "copy". */
  text?: string;
  /** Keep the palette open and refresh the results afterwards. */
  stay?: boolean;
}

// Ctrl+X is native Cut on Windows and Linux. Keep destructive actions
// available through the menu there.
const removeKeys = navigator.platform.startsWith("Mac") ? "ctrl+x" : "";

export const actionsFor = (item: Item | undefined): PaletteAction[] => {
  if (!item) return [];
  if (item.kind === "timeCorrection") {
    return [
      { id: "edit", title: "Apply Correction", glyph: "✎", keys: "enter" },
    ];
  }
  if (item.kind === "calc") {
    if (!item.title) return []; // Still loading, or no rate available.
    return [
      {
        id: "copy",
        title: "Copy Answer",
        glyph: "⎘",
        keys: "enter",
        text: item.title,
      },
    ];
  }
  if (item.kind === "weather") {
    return [
      { id: "open", title: "Open Forecast", glyph: "☁", keys: "enter" },
      {
        id: "copy",
        title: "Copy Weather",
        glyph: "⎘",
        keys: "shift+meta+c",
        text: item.sub,
      },
    ];
  }
  if (item.kind === "calcEntry") {
    return [
      {
        id: "copy",
        title: "Copy Answer",
        glyph: "⎘",
        keys: "enter",
        text: item.label,
      },
      {
        id: "copy",
        title: "Copy Expression",
        glyph: "⎘",
        keys: "shift+meta+c",
        text: item.title,
      },
      {
        id: "edit",
        title: "Edit in Calculator",
        glyph: "✎",
        keys: "shift+meta+e",
      },
      {
        id: "remove-calc",
        title: "Delete Entry",
        glyph: "✕",
        keys: removeKeys,
        stay: true,
      },
      {
        id: "clear-calc",
        title: "Clear History",
        glyph: "⌫",
        keys: "ctrl+shift+x",
        stay: true,
      },
    ];
  }
  if (item.kind === "bangHint") {
    return [
      { id: "complete", title: "Complete Bang", glyph: "⇥", keys: "enter" },
    ];
  }
  if (item.kind === "operator") {
    return [
      { id: "complete", title: "Insert Operator", glyph: "⇥", keys: "enter" },
    ];
  }
  if (item.kind === "command") {
    const list: PaletteAction[] = [
      { id: "open", title: "Run Command", glyph: "▶", keys: "enter" },
    ];
    if (item.id?.startsWith("ext:")) {
      list.push({
        id: "ext-details",
        title: "Open Extension Details",
        glyph: "⧉",
        keys: "meta+i",
      });
    }
    return list;
  }
  if (item.kind === "search") {
    return [
      { id: "open", title: "Search in New Tab", glyph: "⌕", keys: "enter" },
      {
        id: "open-current",
        title: "Search in Current Tab",
        glyph: "↪",
        keys: "shift+enter",
      },
      {
        id: "open-window",
        title: "Search in New Window",
        glyph: "▢",
        keys: "shift+meta+enter",
      },
      {
        id: "copy",
        title: "Copy Text",
        glyph: "⎘",
        keys: "shift+meta+c",
        text: item.title,
      },
    ];
  }

  const list: PaletteAction[] = [];
  if (item.kind === "tab") {
    list.push({
      id: "open",
      title: "Switch to Tab",
      glyph: "⇥",
      keys: "enter",
    });
  } else {
    list.push(
      { id: "open", title: "Open in New Tab", glyph: "↗", keys: "enter" },
      {
        id: "open-current",
        title: "Open in Current Tab",
        glyph: "↪",
        keys: "shift+enter",
      },
    );
  }
  list.push(
    {
      id: "open-window",
      title: "Open in New Window",
      glyph: "▢",
      keys: "shift+meta+enter",
    },
    {
      id: "open-incognito",
      title: "Open in Incognito Window",
      glyph: "◒",
      keys: "alt+meta+enter",
    },
    {
      id: "copy",
      title: "Copy URL",
      glyph: "⎘",
      keys: "shift+meta+c",
      text: item.url,
    },
    {
      id: "copy",
      title: "Copy as Markdown Link",
      glyph: "↕",
      keys: "alt+shift+meta+c",
      text: `[${item.title || item.url}](${item.url})`,
    },
    {
      id: "bookmark",
      title: "Add or Remove Bookmark",
      glyph: "☆",
      keys: "meta+d",
    },
  );
  if (item.kind === "tab") {
    list.push(
      {
        id: "pin",
        title: "Pin or Unpin Tab",
        glyph: "⌖",
        keys: "shift+meta+p",
      },
      {
        id: "mute",
        title: "Mute or Unmute Tab",
        glyph: "♪",
        keys: "shift+meta+m",
      },
      {
        id: "duplicate",
        title: "Duplicate Tab",
        glyph: "❐",
        keys: "shift+meta+d",
      },
      { id: "reload", title: "Reload Tab", glyph: "⟳", keys: "shift+meta+r" },
      {
        id: "move-window",
        title: "Move Tab to New Window",
        glyph: "⤤",
        keys: "",
      },
      {
        id: "close-tab",
        title: "Close Tab",
        glyph: "✕",
        keys: removeKeys,
        stay: true,
      },
    );
  }
  if (item.kind === "history") {
    list.push({
      id: "remove-history",
      title: "Remove from History",
      glyph: "✕",
      keys: removeKeys,
      stay: true,
    });
  }
  return list;
};
