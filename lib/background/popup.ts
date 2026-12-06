// Fallback window for pages the palette can't be injected into
// (chrome://, the New Tab page, the Web Store).

import { browser } from "wxt/browser";

const PANEL_W = 720;
const PANEL_H = 470;

let popupWinId: number | null = null;
let originWinId: number | null = null;

export const isPopupOpen = () => popupWinId !== null;

/** Window the fallback popup was opened from. */
export const originWindowId = () => originWinId;

export async function openPopup(windowId?: number) {
  originWinId = windowId ?? (await browser.windows.getLastFocused()).id ?? null;
  if (originWinId === null) return;
  const win = await browser.windows.get(originWinId);
  const left = Math.round((win.left ?? 0) + ((win.width ?? 0) - PANEL_W) / 2);
  const top = Math.round((win.top ?? 0) + (win.height ?? 0) * 0.18);
  const popup = await browser.windows.create({
    url: browser.runtime.getURL("/panel.html"),
    type: "popup",
    width: PANEL_W,
    height: PANEL_H,
    left: Math.max(left, 0),
    top: Math.max(top, 0),
    focused: true,
  });
  popupWinId = popup?.id ?? null;
}

export async function closePopup() {
  if (popupWinId === null) return;
  const id = popupWinId;
  popupWinId = null;
  try {
    await browser.windows.remove(id);
  } catch {}
}

export function resizePopup(height: number) {
  if (popupWinId === null) return;
  browser.windows.update(popupWinId, { height: Math.round(height) });
}

/** Call synchronously from the background's main(). */
export function registerPopup() {
  browser.windows.onRemoved.addListener((id) => {
    if (id === popupWinId) popupWinId = null;
  });

  browser.windows.onFocusChanged.addListener((id) => {
    if (id === browser.windows.WINDOW_ID_NONE) return;
    if (popupWinId !== null && id !== popupWinId) closePopup();
  });
}
