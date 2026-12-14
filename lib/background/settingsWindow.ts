import { browser } from "wxt/browser";

let opening: Promise<void> | undefined;

export function openSettings() {
  return (opening ??= focusOrCreate().finally(() => {
    opening = undefined;
  }));
}

async function focusOrCreate() {
  const url = browser.runtime.getURL("/options.html");
  // Look up the window again after service worker restarts.
  const [existing] = await browser.tabs.query({ url, windowType: "popup" });
  if (existing) {
    await browser.windows.update(existing.windowId, { focused: true });
    return;
  }
  const win = await browser.windows.getLastFocused({ windowTypes: ["normal"] });
  const width = Math.min(900, win.width ?? 900);
  const height = Math.min(650, win.height ?? 650);
  await browser.windows.create({
    url,
    type: "popup",
    focused: true,
    width,
    height,
    left: (win.left ?? 0) + Math.round(((win.width ?? width) - width) / 2),
    top: (win.top ?? 0) + Math.round(((win.height ?? height) - height) / 2),
  });
}
