// Runs the real palette on /demo, which the hero embeds. The parent page posts
// a query to type, or "" to just focus the palette.

import { act } from "@mitty/extension/src/lib/background/actions";
import { FALLBACK_BANGS } from "@mitty/extension/src/lib/background/bangs";
import { recordCalc } from "@mitty/extension/src/lib/background/calcHistory";
import {
  currencyRate,
  recordCurrency,
} from "@mitty/extension/src/lib/background/currency";
import { query, scopedQuery } from "@mitty/extension/src/lib/background/search";
import { recordUse } from "@mitty/extension/src/lib/background/usage";
import { weather } from "@mitty/extension/src/lib/background/weather";
import { startPalette } from "@mitty/extension/src/lib/palette/palette";
import { DEFAULTS } from "@mitty/extension/src/lib/settings";
import type { Draft, Item, Message } from "@mitty/extension/src/lib/types";
import { browser, onMessage } from "./browser";
import { iconFor } from "./fixtures";

const status = document.querySelector<HTMLElement>("[data-status]")!;
const openButton = document.querySelector<HTMLElement>("[data-open]")!;

/** Set when the palette closed only because the visitor switched tabs. */
let hiddenDraft: Draft | null = null;

// The palette focuses itself as it opens, which would scroll the landing page
// and take its keyboard. Block that until the visitor picks up the demo.
let isActive = false;
const nativeFocus = HTMLElement.prototype.focus;
HTMLElement.prototype.focus = function () {
  if (isActive) nativeFocus.call(this, { preventScroll: true });
};

const withIcons = (rows: Item[]) =>
  rows.map((row) => ({
    ...row,
    icon: row.kind === "command" ? null : iconFor(row.iconUrl ?? row.url),
  }));

/** Says what the extension would have done, since there is no Chrome here. */
const describe = ({ url, title, kind }: Item) => {
  if (kind === "search") return `Mitty would search for "${title}".`;
  if (kind === "command" || !url) return `Mitty would run "${title}".`;
  return `Mitty would open ${new URL(url).hostname}.`;
};

onMessage(async (msg: Message) => {
  switch (msg.type) {
    case "query":
      return withIcons(
        await (msg.scope ? scopedQuery(msg.q, msg.scope) : query(msg.q)),
      );
    case "suggest":
      return []; // Google sends no CORS headers, so pages can't ask it.
    case "currencyRate":
      return currencyRate(msg.from, msg.to).catch(() => null);
    case "currencyUsed":
      return recordCurrency(msg.to);
    case "weather":
      return weather(msg.place, msg.unit).catch(() => null);
    case "calcUsed":
      return recordCalc(msg.entry);
    case "used":
      return recordUse(msg.q, msg.item);
    case "saveDraft":
      hiddenDraft = document.hidden ? msg.draft : null;
      return;
    case "openSettings":
      status.textContent = "Mitty would open its settings.";
      return;
    case "act":
      switch (msg.action) {
        // These keep the palette open, so the row has to really go.
        case "remove-history":
        case "remove-calc":
        case "clear-calc":
        case "close-tab":
          return act(msg.item, msg.action, { windowId: 1, tabId: 1 });
      }
      status.textContent = describe(msg.item);
  }
});

const findPalette = () => document.querySelector("mitty-panel");

const open = async (draft: Draft | null = null) => {
  const items = withIcons(await query(""));
  if (findPalette()) window.__mittyPanel?.toggle();
  status.textContent = "Mitty is closed.";
  window.__mittyOpening = { items, draft, zoom: 1, settings: DEFAULTS };
  startPalette();
};

const type = (q: string) =>
  open({ q, scope: null, sel: 0, range: [q.length, q.length] });

window.addEventListener("message", ({ origin, data }) => {
  if (origin !== location.origin || typeof data !== "string") return;
  isActive = true;
  if (data) return void type(data);
  const input = findPalette()?.shadowRoot?.querySelector("input");
  if (input) input.focus();
  else void open();
});

const handleOpen = () => {
  isActive = true;
  void open();
};
openButton.addEventListener("click", handleOpen);
window.addEventListener("keydown", (event) => {
  if (!event.ctrlKey || !event.shiftKey || event.code !== "KeyK") return;
  event.preventDefault();
  handleOpen();
});

document.addEventListener("visibilitychange", () => {
  isActive = false;
  if (!document.hidden && hiddenDraft) void open(hiddenDraft);
});

// Without a stored list, the bang module would try to download one.
await browser.storage.local.set({
  bangs: FALLBACK_BANGS,
  bangsFetchedAt: Date.now(),
});
await open();
// Clicks from before this point were lost, so the parent page repeats them.
if (parent !== window) parent.postMessage("ready", location.origin);
