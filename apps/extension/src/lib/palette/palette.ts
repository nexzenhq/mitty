// The palette UI. Runs injected into pages (entrypoints/overlay.ts) and in
// the fallback window (entrypoints/panel).

import { browser } from "wxt/browser";
import type {
  CalcEntry,
  CurrencyRate,
  Draft,
  Item,
  Kind,
  Message,
  Opening,
  Scope,
  Weather,
} from "../types";
import { colorQuery } from "./color";
import { dateQuery, suggestTimeQueries, timeZoneQuery } from "./time";
import { describe, weatherPlace, weatherUnit } from "./weather";
import { actionsFor, type PaletteAction } from "./actions";
import { calculate } from "./calc";
import {
  renderCalcCard,
  renderWeatherCard,
  type CalcCardData,
  type Conversion,
  type ForecastState,
} from "./cards";
import { convertCurrency, parseCurrency } from "./currency";
import {
  bindListbox,
  el,
  hostname,
  keysEl,
  marked,
  syncActiveOption,
} from "./dom";
import {
  COMMAND_SVG,
  GOOGLE_SVG,
  MITTY_SVG,
  SEARCH_SVG,
  VIEW_SVG,
} from "./icons";
import { toneSpans } from "../background/operators";
import {
  DEFAULTS,
  loadSettings,
  onSettingsChange,
  type Settings,
} from "../settings";
import { keyMatches } from "./keys";
import { applyLook } from "./look";
import { openActionMenu, type ActionMenu } from "./menu";
import CSS from "./style.css?inline";

declare global {
  interface Window {
    __mittyPanel?: {
      open(opening?: Opening): void;
      toggle(opening?: Opening): void;
      /** Called by the worker when the tab's zoom changes while open. */
      setZoom(zoom: number): void;
    };
    /** Left by the worker for the overlay script's first run in a page. */
    __mittyOpening?: Opening;
  }
}

const KIND_LABEL: Record<Kind, string> = {
  tab: "Switch to Tab",
  bookmark: "Bookmark",
  history: "",
  top: "",
  url: "Open",
  search: "Search",
  bang: "Search",
  bangHint: "Complete",
  command: "",
  operator: "Insert",
  calc: "",
  calcEntry: "",
  timeCorrection: "Apply",
  weather: "",
};

const SCOPES: Record<Scope, { label: string; placeholder: string }> = {
  bookmarks: { label: "Bookmarks", placeholder: "Search bookmarks..." },
  history: { label: "History", placeholder: "Search history..." },
  bangs: { label: "Bangs", placeholder: "Search bangs by trigger or site..." },
  calc: {
    label: "Calculator",
    placeholder: "Search past calculations and conversions...",
  },
  google: {
    label: "Google",
    placeholder: "Type a search, Tab inserts an operator...",
  },
};
const ROOT_PLACEHOLDER = "Search, enter address, !bang, or > for commands";

// Actions that open the row; these teach the ranking (see usage.ts).
const OPENS = new Set<string>([
  "open",
  "open-current",
  "open-window",
  "open-incognito",
]);

function send(msg: {
  type: "query";
  q: string;
  scope?: Scope;
}): Promise<Item[] | undefined>;
function send(msg: { type: "suggest"; q: string }): Promise<string[]>;
function send(
  msg: Extract<Message, { type: "currencyRate" }>,
): Promise<CurrencyRate | null>;
function send(msg: { type: "draft" }): Promise<Draft | null>;
function send(
  msg: Extract<Message, { type: "weather" }>,
): Promise<Weather | null>;
function send(msg: Message): Promise<unknown>;
function send(msg: Message): Promise<unknown> {
  // Once the extension reloads (turning off "Open on new tab" does that), a
  // palette still open in this page is orphaned and sendMessage throws right
  // away. Reject instead, so a caller like close() still finishes.
  try {
    return browser.runtime.sendMessage(msg);
  } catch (error) {
    return Promise.reject(error);
  }
}

/** Fire-and-forget send: nothing waits on the reply or its failure. */
const post = (msg: Message) => void send(msg).catch(() => {});

/** Toggles the palette, creating it on the first call in this page. */
export const startPalette = () => {
  const firstOpening = window.__mittyOpening;
  window.__mittyOpening = undefined;
  if (window.__mittyPanel) {
    window.__mittyPanel.toggle(firstOpening);
    return;
  }

  const IS_WINDOW = location.pathname.endsWith("/panel.html");

  // Defaults until storage answers; results for typed text are redrawn then.
  let settings: Settings = DEFAULTS;
  loadSettings().then((s) => {
    settings = s;
    refreshLook();
    if (host && input.value) refresh();
  });
  onSettingsChange((s, changed) => {
    settings = s;
    refreshLook();
    if (
      host &&
      changed.some((key) =>
        ["timeFormat", "calcTime", "timeAliases", "calculator"].includes(key),
      )
    ) {
      refresh();
    }
  });

  // Set while the palette is open.
  let host: HTMLElement | null = null;
  let editingEvents: AbortController | undefined;
  let input!: HTMLInputElement;
  // Coloured copy of the input's text, drawn under it in the Google view.
  let hl!: HTMLDivElement;
  let list!: HTMLUListElement;
  let foot!: HTMLDivElement;
  let panel!: HTMLDivElement;
  let scrim: HTMLDialogElement | undefined;
  let chip!: HTMLButtonElement;

  let items: Item[] = [];
  let sel = 0;
  let seq = 0;
  let busy = false; // a query is in flight
  let again = false; // input changed while busy
  let lastQuery = "";
  // The calculator card's contents (items[0]).
  let calc: CalcCardData | null = null;
  // The forecast card's contents (items[0]) and its open tab.
  let forecast: ForecastState | null = null;
  let pendingTarget: { to: string; timer: number } | undefined;
  // An answer on its way into Calculator History; see scheduleSave().
  let pendingSave: { entry: Omit<CalcEntry, "at">; timer: number } | undefined;
  // Set inside a "Search Bookmarks" / "History Search" view.
  let scope: Scope | null = null;
  let prevFocus: Element | null = null;
  let menu: ActionMenu | null = null;

  function render() {
    list.replaceChildren();
    const words = lastQuery
      .replace(/^>/, "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    items.forEach((item, i) => {
      const li = el("li", i === sel ? "on" : "");
      li.id = `result-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === sel));
      li.dataset.kind = item.kind;
      if (item.tone) li.dataset.tone = item.tone;
      if (item.group) li.dataset.group = item.group;
      if (item.kind === "calc" && calc) renderCalcCard(li, calc);
      else if (item.kind === "weather" && forecast)
        renderWeatherCard(li, forecast, setForecastTab);
      else row(li, item);
      const handleRowClick = () => {
        if (menu) return closeMenu();
        sel = items.indexOf(item); // rows can be removed in place

        runAction(item, actionsFor(item)[0]);
      };
      li.addEventListener("click", handleRowClick);
      list.append(li);
    });
    syncActiveOption(input, list, sel);
    renderFoot();
    requestAnimationFrame(updateFade);

    function row(li: HTMLLIElement, item: Item) {
      const view = item.id ? VIEW_SVG[item.id] : undefined;
      const ico = el("span", view ? "ico view" : "ico");
      if (item.id === "action:settings") ico.classList.add("mitty");
      if (item.kind === "tab") ico.classList.add("open");
      const svg = view ?? (item.id ? COMMAND_SVG[item.id] : undefined);
      if (svg) ico.innerHTML = svg;
      else if (item.glyph) ico.textContent = item.glyph;
      else if (item.kind === "search")
        ico.innerHTML = SEARCH_SVG.replace(/18/g, "13");
      else if (item.icon) {
        const img = el("img");
        img.loading = "lazy"; // up to 100 rows in a view; most offscreen
        img.src = item.icon;
        img.onerror = () =>
          ico.replaceChildren((hostname(item.url)[0] || "?").toUpperCase());
        ico.append(img);
      } else {
        ico.textContent = (hostname(item.url)[0] || "?").toUpperCase();
      }

      const txt = el("span", "txt");
      if (item.kind === "timeCorrection") {
        txt.append(el("span", "sub", "Did you mean "), item.title, "?");
      } else if (item.kind === "search") {
        txt.append(
          item.title,
          el(
            "span",
            "sub",
            `  ${item.sub ?? (item.suggest ? "Suggestion" : "Search")}`,
          ),
        );
      } else if (item.kind === "operator") {
        txt.append(el("span", "op", item.title));
        if (item.sub) txt.append(el("span", "sub", ` · ${item.sub}`));
      } else {
        const title = item.title || item.url || "";
        txt.append(...(item.kind === "url" ? [title] : marked(title, words)));
        const h = item.sub || hostname(item.url);
        if (h && item.kind !== "url") txt.append(el("span", "sub", ` · ${h}`));
      }

      if (item.kind === "calcEntry") {
        li.append(ico, txt, el("span", "result", item.label ?? ""));
        return;
      }
      const tag = el("span", "tag", item.label || KIND_LABEL[item.kind] || "");
      tag.append(el("span", "arrow", "→"));

      li.append(ico, txt, tag);
    }
  }

  function setForecastTab(tab: "today" | "week") {
    if (!forecast) return;
    forecast.tab = tab;
    const li = list.querySelector<HTMLLIElement>('li[data-kind="weather"]');
    if (!li) return;
    li.replaceChildren();
    renderWeatherCard(li, forecast, setForecastTab);
  }

  // Shown once the forecast arrives, so a query that only looks like
  // weather ("temp agency") never flashes an empty card.
  async function loadWeather(id: number, place: string) {
    await new Promise((done) => setTimeout(done, 300));
    if (id !== seq || !host) return;
    const unit = weatherUnit(settings.weatherUnit);
    const data = await send({ type: "weather", place, unit }).catch(() => null);
    if (id !== seq || !host || !data) return;
    const [, cond] = describe(data.now.code, data.now.day);
    forecast = { data, tab: forecast?.tab ?? "today" };
    const item: Item = {
      kind: "weather",
      title: data.place,
      sub: `${data.now.temp}${data.unit} ${cond} in ${data.place}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`weather ${data.place}`)}`,
    };
    items = [item, ...items.filter((i) => i.kind !== "weather")];
    sel = 0;
    render();
  }

  function renderFoot() {
    const focused = host?.shadowRoot?.activeElement;
    const restore =
      focused && foot.contains(focused)
        ? focused.getAttribute("aria-label")
        : null;
    foot.replaceChildren();
    const item = items[sel];
    const primary = actionsFor(item)[0];
    if (primary) {
      const p = el("button", "hint");
      p.type = "button";
      p.setAttribute("aria-label", primary.title);
      p.append(el("span", "primary", primary.title), keysEl("enter"));
      const handlePrimaryClick = () => runAction(item, primary);
      p.addEventListener("click", handlePrimaryClick);
      foot.append(p);
    }
    // Always shown; dimmed until there's text to search.
    {
      const g = el("button", input.value.trim() ? "hint" : "hint off");
      g.type = "button";
      g.setAttribute("aria-label", "Search Google");
      const label = el("span", "with-ico", "Search");
      label.insertAdjacentHTML("beforeend", GOOGLE_SVG);
      g.disabled = !input.value.trim();
      g.title = "Search Google";
      g.append(label, keysEl("meta+enter"));
      const handleSearchClick = () => searchTyped();
      g.addEventListener("click", handleSearchClick);
      foot.append(g);
    }
    const a = el("button", "hint");
    a.type = "button";
    a.setAttribute("aria-label", "Actions");
    a.append(el("span", null, "Actions"), keysEl("meta+k"));
    const handleActionsClick = () => toggleMenu();
    a.addEventListener("click", handleActionsClick);
    foot.append(a);
    if (restore) {
      const button = [
        ...foot.querySelectorAll<HTMLButtonElement>("button:enabled"),
      ].find((b) => b.getAttribute("aria-label") === restore);
      (button ?? input).focus();
    }
  }

  // Search the typed text, whatever row is selected.
  function searchTyped() {
    const q = input.value.trim();
    if (q)
      runAction(
        { kind: "search", title: q },
        actionsFor({ kind: "search", title: q })[0],
      );
  }

  // Fade grows with distance from each edge. Top covers the search bar
  // (66px) plus a 44px ramp once you scroll; bottom reaches 150px.
  function updateFade() {
    const max = list.scrollHeight - list.clientHeight;
    const top = list.scrollTop;
    const ramp = (dist: number, size: number) =>
      Math.min(Math.max(dist, 0), size);
    list.style.setProperty("--ft", `${ramp(top * 3, 110)}px`);
    list.style.setProperty(
      "--fb",
      `${max > 1 ? ramp((max - top) * 2, 150) : 0}px`,
    );
  }

  function paintSel() {
    [...list.children].forEach((li, i) => {
      const selected = i === sel;
      li.classList.toggle("on", selected);
      li.setAttribute("aria-selected", String(selected));
    });
    list.children[sel]?.scrollIntoView({ block: "nearest" });
    syncActiveOption(input, list, sel);
    renderFoot();
  }

  // Colour operators in the Google view's input. The input's own text turns
  // transparent over this copy; only the caret and selection show from it.
  function paintInput() {
    const on = scope === "google";
    hl.parentElement!.classList.toggle("hl-on", on);
    if (!on) return hl.replaceChildren();
    const line = el("span");
    for (const { text, tone } of toneSpans(input.value)) {
      if (!tone) line.append(text);
      else {
        const span = el("span", null, text);
        span.dataset.tone = tone;
        line.append(span);
      }
    }
    hl.replaceChildren(line);
    syncScroll();
  }

  function syncScroll() {
    hl.scrollLeft = input.scrollLeft;
  }

  // One query in flight at a time: keystrokes during it collapse into a
  // single follow-up instead of queueing a search each.
  async function refresh() {
    paintInput();
    finishTarget(false);
    finishSave(false);
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    const id = ++seq;
    const q = input.value;
    // Local results render at once; Google suggestions merge in after.
    const calcOn = !scope && settings.calculator;
    const calcOpts = {
      units: settings.calcUnits,
      remBase: settings.remBase,
      crypto: settings.calcCrypto,
    };
    const currency =
      calcOn && settings.calcCurrency ? parseCurrency(q, calcOpts) : null;
    const conversionRequest = currency
      ? convertCurrency(currency, (from, to) =>
          send({ type: "currencyRate", from, to }),
        ).catch(() => null)
      : null;
    const suggestions =
      scope || currency ? Promise.resolve([]) : send({ type: "suggest", q });
    let res: Item[] | undefined;
    try {
      res = await send({ type: "query", q, ...(scope && { scope }) });
    } finally {
      busy = false;
      if (again) {
        again = false;
        refresh();
      }
    }
    if (id !== seq || !host) return;
    // The calculator rides on top of the results (root list only).
    const conversion: Conversion | null = currency
      ? { currency, answer: "" }
      : null;
    let missingTimePlace = "";
    const sum =
      conversion ??
      (calcOn
        ? answerFor(q, calcOpts, (name) => {
            missingTimePlace = name;
          })
        : null);
    const canCorrect =
      !sum && calcOn && settings.calcTime && !!missingTimePlace;
    const corrections = canCorrect
      ? suggestTimeQueries(q, [], settings.timeAliases)
      : [];
    const next: Item[] = [
      ...corrections.map(correctionRow),
      ...(sum ? [{ kind: "calc" as const, title: sum.answer }] : []),
      ...(res || []),
    ];
    // Same rows as shown (say, the refresh after an in-place removal):
    // keep the DOM (and the items its handlers hold) instead of
    // rebuilding up to 100 rows. Repaint the selection, which a restored
    // draft may have moved.
    const same =
      q === lastQuery &&
      next.length === items.length &&
      next.every((r, i) => rowKey(r) === rowKey(items[i]));
    // Changing a city shortcut can change the caption without changing the clock.
    if (same && !sum) return paintSel();
    calc = sum;
    items = next;
    sel = Math.min(sel, Math.max(items.length - 1, 0));
    if (q !== lastQuery) sel = 0;
    lastQuery = q;
    if (typeof __MITTY_PERF__ !== "undefined" && __MITTY_PERF__) {
      window.__perfRendered = q;
    }
    render();
    if (sum && !conversion) {
      scheduleSave({ expr: q.trim(), answer: sum.answer, kind: "math" });
    }
    const place =
      !sum && calcOn && settings.calcWeather ? weatherPlace(q) : null;
    if (place) loadWeather(id, place);

    if (conversion && conversionRequest) {
      const { from, to, math } = conversion.currency;
      const result = await conversionRequest;
      if (id !== seq || !host || calc !== conversion) return;
      conversion.result = result;
      conversion.answer = result?.answer ?? "";
      items[0]!.title = conversion.answer;
      const li = list.querySelector<HTMLLIElement>('li[data-kind="calc"]')!;
      li.replaceChildren();
      renderCalcCard(li, conversion);
      renderFoot();
      if (conversion.answer) {
        scheduleSave({
          expr: q.trim(),
          answer: conversion.answer,
          kind: "currency",
        });
      }
      // Only deliberate targets teach the default. A brief pause counts even
      // when the user reads the answer without copying it.
      if (
        to &&
        (to !== from || (math && math.currencies.size > 1)) &&
        conversion.answer
      ) {
        pendingTarget = {
          to,
          timer: window.setTimeout(() => finishTarget(true), 500),
        };
      }
      return;
    }

    const extra = await suggestions.catch(() => []);
    if (id !== seq || !host || !extra?.length) return;
    const fallback =
      canCorrect && !corrections.length
        ? suggestTimeQueries(q, extra, settings.timeAliases)
        : [];
    mergeSuggestions(extra, fallback);
  }

  // Math and units first, then times, dates and colors, as turned on.
  function answerFor(
    q: string,
    opts: { units: boolean; remBase: number },
    onMissingTime?: (name: string) => void,
  ) {
    return (
      calculate(q, opts) ??
      (settings.calcTime
        ? timeZoneQuery(
            q,
            Date.now(),
            settings.timeFormat,
            settings.timeAliases,
            onMissingTime,
          )
        : null) ??
      (settings.calcDates ? dateQuery(q) : null) ??
      (settings.calcColor ? colorQuery(q) : null)
    );
  }

  // Calculator History keeps answers that were copied or stayed on screen
  // for a second, not every keystroke on the way ("4", "45", "45 b").
  function scheduleSave(entry: Omit<CalcEntry, "at">) {
    finishSave(false);
    pendingSave = {
      entry,
      timer: window.setTimeout(() => finishSave(true), 1000),
    };
  }

  function finishSave(save: boolean) {
    if (!pendingSave) return;
    window.clearTimeout(pendingSave.timer);
    const entry = { ...pendingSave.entry, at: Date.now() };
    if (save) post({ type: "calcUsed", entry });
    pendingSave = undefined;
  }

  function finishTarget(learn: boolean) {
    if (!pendingTarget) return;
    window.clearTimeout(pendingTarget.timer);
    if (learn) post({ type: "currencyUsed", to: pendingTarget.to });
    pendingTarget = undefined;
  }

  const rowKey = (item: Item | undefined) =>
    `${item?.kind}|${item?.url || item?.title}`;

  function correctionRow(title: string): Item {
    return { kind: "timeCorrection", title, glyph: "✎" };
  }

  // Suggestions go after your own results, before commands, so rows
  // above them don't move. The selected row stays selected.
  function mergeSuggestions(suggested: string[], corrections: string[]) {
    const have = new Set(
      items
        .filter((i) => i.kind === "search" || i.kind === "timeCorrection")
        .map((i) => i.title.toLowerCase()),
    );
    const rows = corrections.map(correctionRow);
    for (const title of corrections) have.add(title.toLowerCase());
    for (const title of suggested) {
      if (!have.has(title.toLowerCase()))
        rows.push({ kind: "search", title, suggest: true });
    }
    if (!rows.length) return;
    const keep = rowKey(items[sel]);
    // Commands can sit anywhere above (views, New Tab, learned picks); the
    // trailing block starts after the last row that isn't a command.
    let at = items.length;
    while (at > 0 && items[at - 1]?.kind === "command") at--;
    items = [...items.slice(0, at), ...rows, ...items.slice(at)];
    sel = Math.max(
      items.findIndex((i) => rowKey(i) === keep),
      0,
    );
    render();
  }

  // ---- Cmd+K action menu ----

  function toggleMenu() {
    if (menu) closeMenu();
    else openMenu();
  }

  function openMenu() {
    const item = items[sel];
    menu = openActionMenu({
      panel,
      item,
      actions: actionsFor(item),
      onRun: runAction,
    });
  }

  function closeMenu() {
    if (!menu) return;
    menu.close();
    menu = null;
    input?.focus();
  }

  // ---- running actions ----

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {}
    const ta = el("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    // Inside the palette: while it is open, the rest of the page is inert.
    (scrim ?? document.documentElement).append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  async function runAction(
    item: Item | undefined,
    action: PaletteAction | undefined,
  ) {
    if (!item || !action) return;
    // Learn what was opened for this query (root list only, see usage.ts).
    if (!scope && OPENS.has(action.id)) {
      // The typed-query row can run before its results arrive; its own
      // text is the query then, not the last one shown.
      const q = item.kind === "search" ? item.title : lastQuery;
      post({ type: "used", item, q });
    }
    if (action.id === "open" && item.id?.startsWith("mode:")) {
      closeMenu();
      setScope(item.id.slice("mode:".length) as Scope);
      return;
    }
    if (action.id === "edit") {
      closeMenu();
      setScope(null, item.title);
      return;
    }
    if (action.id === "complete") {
      if (item.kind === "operator") insertOperator(item);
      else completeBang(item);
      return;
    }
    if (action.id === "copy") {
      if (item.kind === "calc") {
        finishTarget(true);
        finishSave(true);
      }
      await copy(action.text || "");
      close();
      return;
    }
    if (action.stay) {
      // Drop the row now; the worker can take a while (deleteUrl on a big
      // history), and the refresh afterwards reconciles.
      closeMenu();
      const at = items.indexOf(item);
      if (at >= 0) {
        items = items.filter((i) => i !== item);
        list.children[at]?.remove();
        sel = Math.min(sel, Math.max(items.length - 1, 0));
        paintSel();
      }
      await send({ type: "act", item, action: action.id });
      refresh();
      return;
    }
    close({ silent: true });
    await send({ type: "act", item, action: action.id });
    // Fallback window: close it if the action didn't already.
    if (IS_WINDOW) post({ type: "close" });
  }

  // Enter or leave a one-source view, starting from `q` (empty by default).
  function setScope(next: Scope | null, q = "") {
    scope = next;
    chip.hidden = !next;
    chip.textContent = next ? SCOPES[next].label : "";
    if (next === "google") chip.insertAdjacentHTML("afterbegin", GOOGLE_SVG);
    input.placeholder = next ? SCOPES[next].placeholder : ROOT_PLACEHOLDER;
    input.value = q;
    sel = 0;
    input.focus();
    refresh();
  }

  // Swap the trailing "!y" for the chosen "!yt ", Raycast-style.
  // From the Bangs view, go back to the root list with "!yt " typed.
  function completeBang(item: Item) {
    closeMenu();
    if (scope) {
      setScope(null);
      input.value = "";
    }
    input.value = input.value.replace(/!\S*$/, item.complete ?? "");
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    refresh();
  }

  // Replace the token being typed with the operator ("site:", '""'), or
  // append it after a space when the row says so (replaces is "").
  function insertOperator(item: Item) {
    closeMenu();
    const text = item.complete ?? "";
    const value = input.value;
    const replaces = item.replaces ?? "";
    const base =
      replaces && value.endsWith(replaces)
        ? value.slice(0, -replaces.length)
        : value.replace(/\S$/, "$& ");
    input.value = base + text;
    const at = base.length + (item.caret ?? text.length);
    input.focus();
    input.setSelectionRange(at, at);
    refresh();
  }

  // Any action shortcut works whether or not the menu is open.
  function shortcutFor(
    e: KeyboardEvent,
  ): [Item | undefined, PaletteAction] | null {
    const item = menu ? menu.item : items[sel];
    const action = actionsFor(item).find(
      (a) => a.keys && keyMatches(a.keys, e),
    );
    return action ? [item, action] : null;
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!host) return;
    if (e.target !== host) {
      if (e.key === "Escape" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
      return;
    }
    e.stopImmediatePropagation();

    const focused = host.shadowRoot?.activeElement;
    if (
      focused instanceof HTMLButtonElement &&
      (e.key === "Enter" || e.key === " ") &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey
    )
      return;

    // A selection always takes priority over the Mac Ctrl+X row action.
    const field = menu?.input ?? input;
    if (keyMatches("ctrl+x", e) && field.selectionStart !== field.selectionEnd)
      return;

    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === ",") {
      e.preventDefault();
      post({ type: "openSettings" });
      close();
      return;
    }

    // Cmd+Enter: always search the typed text, whatever row is selected.
    if (e.metaKey && !e.shiftKey && !e.altKey && e.key === "Enter") {
      e.preventDefault();
      searchTyped();
      return;
    }

    // Cmd+Esc: back to an empty root search, like Raycast's "pop to root".
    if (e.metaKey && !e.shiftKey && !e.altKey && e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      setScope(null);
      return;
    }

    if (e.metaKey && !e.shiftKey && !e.altKey && e.code === "KeyK") {
      e.preventDefault();
      toggleMenu();
      return;
    }

    // Tab completes the selected bang hint or operator, or the first shown.
    if (
      !menu &&
      focused === input &&
      e.key === "Tab" &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.ctrlKey
    ) {
      // On the forecast, Tab flips between Today and This Week.
      if (items[sel]?.kind === "weather" && forecast) {
        e.preventDefault();
        setForecastTab(forecast.tab === "today" ? "week" : "today");
        return;
      }
      const isHint = (i: Item | undefined) =>
        i?.kind === "bangHint" || i?.kind === "operator";
      const hint = isHint(items[sel]) ? items[sel] : items.find(isHint);
      if (hint) {
        e.preventDefault();
        if (hint.kind === "operator") insertOperator(hint);
        else completeBang(hint);
        return;
      }
    }

    if (e.key === "Tab") {
      const first = chip.hidden ? input : chip;
      if (menu) e.preventDefault();
      else if (focused === (e.shiftKey ? first : foot.lastElementChild)) {
        e.preventDefault();
        (e.shiftKey
          ? foot.querySelector<HTMLButtonElement>("button:last-child")
          : first
        )?.focus();
      }
      return;
    }

    if (menu) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
      } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
        e.preventDefault();
        menu.move(1);
      } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
        e.preventDefault();
        menu.move(-1);
      } else if (e.key === "Enter" && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        menu.runSelected();
      } else {
        const hit = shortcutFor(e);
        if (hit) {
          e.preventDefault();
          runAction(...hit);
        }
      }
      return;
    }

    // Esc clears a sum first; the next Esc closes as usual.
    // Checks the input too: the card lingers until the cleared query returns.
    const card = items[0]?.kind;
    if (
      e.key === "Escape" &&
      input.value &&
      (card === "calc" || card === "weather")
    ) {
      e.preventDefault();
      input.value = "";
      refresh();
    } else if (
      // Esc, or Backspace on an empty input, leaves a view before closing.

      scope &&
      (e.key === "Escape" || (e.key === "Backspace" && !input.value))
    ) {
      e.preventDefault();
      setScope(null);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault();
      // Shift moves 5 rows, stopping at the last; Down from there wraps.
      const last = items.length - 1;
      sel = sel < last ? Math.min(sel + (e.shiftKey ? 5 : 1), last) : 0;
      paintSel();
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault();
      // Shift moves 5 rows, stopping at the top; Up from there wraps.
      sel =
        sel > 0
          ? Math.max(sel - (e.shiftKey ? 5 : 1), 0)
          : Math.max(items.length - 1, 0);
      paintSel();
    } else {
      const hit = shortcutFor(e);
      if (hit) {
        e.preventDefault();
        runAction(...hit);
      }
    }
  };

  // Let the results list (or action menu) scroll natively; swallow
  // everything else, including scrolls that would chain past its ends.
  const handleScrollBlock = (e: Event) => {
    const path = e.composedPath();
    const scroller = [menu?.list, list].find((s) => s && path.includes(s));
    if (scroller && e instanceof WheelEvent) {
      const max = scroller.scrollHeight - scroller.clientHeight;
      const up = e.deltaY < 0 && scroller.scrollTop > 0;
      const down = e.deltaY > 0 && scroller.scrollTop < max - 1;
      if (up || down) return;
    } else if (scroller) {
      return; // touch: overscroll-behavior stops the chain
    }
    e.preventDefault();
  };

  let raising = false;
  let reclaiming = false;
  let reclaimAt = 0;
  let reclaimCount = 0;
  let bodyInerted = false;

  const focusInput = () => {
    if (!host || raising) return;
    // Pull focus out of embedded text-input iframes (e.g. Google Docs/Slides).
    if (document.activeElement instanceof HTMLIFrameElement) window.focus();
    const field = menu?.input ?? input;
    field.focus();
    // Focus is refused only while a native page :modal dialog makes us inert.
    if (host.shadowRoot?.activeElement === field || !document.hasFocus())
      return;
    if (scrim?.matches(":modal")) return;
    raise(true);
    field.focus();
  };

  // Cap reactive focus reclaims so a page focus trap or modal that fights
  // back cannot lock the tab in a focus/toggle ping-pong loop.
  const reclaimFocus = (raiseMode?: "popover" | "modal") => {
    if (!host || raising || reclaiming) return;
    const now = performance.now();
    if (now - reclaimAt > 200) {
      reclaimAt = now;
      reclaimCount = 0;
    }
    if (++reclaimCount > 10) return;
    reclaiming = true;
    try {
      if (raiseMode) raise(raiseMode === "modal");
      focusInput();
    } finally {
      reclaiming = false;
    }
  };

  // Use a manual popover by default: it enters the browser top layer above
  // page modals, popovers and fullscreen without marking the page inert
  // (which can hang Chrome when a page modal already manages inert/focus).
  // Promote to a modal <dialog> only if a native :modal dialog blocks focus.
  const raise = (modal = false) => {
    if (!scrim || raising) return;
    raising = true;
    try {
      if (modal || scrim.matches(":modal")) {
        if (scrim.matches(":popover-open")) scrim.hidePopover();
        scrim.removeAttribute("popover");
        if (scrim.open) scrim.close();
        scrim.showModal();
      } else {
        if (scrim.matches(":popover-open")) scrim.hidePopover();
        scrim.popover = "manual";
        scrim.showPopover();
      }
    } finally {
      raising = false;
    }
  };

  // Undo the page's zoom so the palette keeps one size on every site.
  // CSS zoom scales vh/vw too, so style.css multiplies them back by --pz.
  const setZoom = (zoom: number) => {
    if (!host) return;
    host.style.zoom = String(1 / zoom);
    host.style.setProperty("--pz", String(zoom));
  };

  const refreshLook = () => {
    if (scrim) applyLook(scrim, settings);
  };

  let sheet: CSSStyleSheet | undefined;
  function open(opening?: Opening) {
    if (host) return;
    prevFocus = document.activeElement;
    host = el("mitty-panel" as "div");
    if (opening) {
      // executeScript args drop null-valued keys (e.g. panelOpacity).
      settings = { ...DEFAULTS, ...opening.settings };
      setZoom(opening.zoom);
    }
    const root = host.attachShadow({ mode: "open" });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    scrim = el("dialog", IS_WINDOW ? "scrim window" : "scrim");
    scrim.setAttribute("aria-label", "Command palette");
    // Escape goes through handleKeyDown, never the browser's own close.
    scrim.setAttribute("closedby", "none");
    refreshLook();
    panel = el("div", "panel");
    const bar = el("div", "bar");
    bar.innerHTML = MITTY_SVG;
    input = el("input");
    input.placeholder = ROOT_PLACEHOLDER;
    input.setAttribute("aria-label", "Search");
    chip = el("button", "scope");
    chip.type = "button";
    chip.hidden = true;
    chip.title = "Back to all results";
    chip.setAttribute("aria-label", "Back to all results");
    const handleScopeReset = () => setScope(null);
    chip.addEventListener("click", handleScopeReset);
    input.spellcheck = false;
    input.autocomplete = "off";
    hl = el("div", "hl");
    const field = el("div", "field");
    field.append(hl, input);
    const handleScrollSync = () => syncScroll();
    input.addEventListener("scroll", handleScrollSync, { passive: true });
    input.addEventListener("keyup", handleScrollSync);
    list = el("ul", "results");
    bindListbox(input, list, "results");
    list.setAttribute("aria-label", "Results");
    const handleListScroll = () => updateFade();
    list.addEventListener("scroll", handleListScroll, { passive: true });
    foot = el("div", "foot");
    bar.append(chip, field);
    panel.append(bar, list, foot);
    scrim.append(panel);
    root.append(scrim);

    // Scroll lock: the page behind never scrolls while the panel is open.
    scrim.addEventListener("wheel", handleScrollBlock, { passive: false });
    scrim.addEventListener("touchmove", handleScrollBlock, { passive: false });
    const handleScrimMouseDown = (e: MouseEvent) => {
      if (e.target === scrim) close();
      else if (menu && !menu.el.contains(e.target as Node)) closeMenu();
    };
    scrim.addEventListener("mousedown", handleScrimMouseDown);
    // No debounce: a query takes ~10ms, and refresh() never runs two at
    // once, so keystrokes during one collapse into a single follow-up.
    const handleInput = () => void refresh();
    input.addEventListener("input", handleInput);
    // Editors and modal focus traps listen during document capture. Stop
    // palette events one level earlier on window, leaving Chrome defaults intact.
    editingEvents = new AbortController();
    const capture = { capture: true, signal: editingEvents.signal };
    window.addEventListener("keydown", handleKeyDown, capture);
    const handleEditingEvent = (event: Event) => {
      if (
        event.target === host ||
        (event instanceof FocusEvent && event.relatedTarget === host)
      ) {
        event.stopImmediatePropagation();
      }
    };
    for (const type of [
      "copy",
      "cut",
      "paste",
      "beforeinput",
      "focus",
      "blur",
      "focusin",
      "focusout",
    ]) {
      window.addEventListener(type, handleEditingEvent, capture);
    }
    // Keep focus inside the palette if the underlying page (e.g. Google
    // Docs/Slides' hidden accessibility iframe) tries to reclaim it on tab
    // activation. Allow focus to move freely to Chrome UI (e.g. Cmd+L).
    const handleFocusIn = (e: FocusEvent) => {
      if (raising) {
        e.stopImmediatePropagation();
        return;
      }
      if (
        !document.hidden &&
        e.target !== host &&
        !host?.shadowRoot?.activeElement
      ) {
        reclaimFocus();
      }
    };
    const handleWindowBlur = () => {
      if (
        !document.hidden &&
        document.activeElement instanceof HTMLIFrameElement
      ) {
        reclaimFocus();
      }
    };
    window.addEventListener("focusin", handleFocusIn, capture);
    // A dialog or popover the page opens later lands above the palette.
    const handleToggle = ({ target }: Event) => {
      if (raising || !(target instanceof Element)) return;
      if (target.matches(":modal")) reclaimFocus("modal");
      else if (target.matches(":popover-open")) reclaimFocus("popover");
    };
    document.addEventListener("toggle", handleToggle, capture);
    window.addEventListener("blur", handleWindowBlur, {
      signal: editingEvents.signal,
    });
    const handleStopPropagation = (e: Event) => e.stopPropagation();
    root.addEventListener("input", handleStopPropagation);
    root.addEventListener("keyup", handleStopPropagation);
    root.addEventListener("keypress", handleStopPropagation);

    // Mount on <html>, not <body>: a page that sets filter, opacity or mask
    // on body would otherwise stop the panel blurring the page. Marking <body>
    // inert keeps page modal focus traps (even window-capture ones) from
    // pulling focus back while Mitty is open, without using showModal().
    if (!IS_WINDOW && document.body && !document.body.inert) {
      document.body.inert = true;
      bodyInerted = true;
    }
    document.documentElement.append(host);
    raise();
    focusInput();
    requestAnimationFrame(focusInput);
    if (opening) {
      if (restoreDraft(opening.draft)) return;
      seq++; // drop a query still running from before the last close
      items = opening.items;
      render();
      return;
    }
    // The fallback window, which asks for its own rows.
    refresh();
    loadDraft(host);
  }

  // Reopen as it was left after a recent close, like Raycast: same query,
  // text selection, view and selected row. Cmd+Esc starts fresh.
  async function loadDraft(opened: HTMLElement) {
    const draft = await send({ type: "draft" }).catch(() => null);
    // Anything typed before the reply wins.
    if (host !== opened || input.value || scope) return;
    restoreDraft(draft);
  }

  function restoreDraft(draft: Draft | null) {
    if (!draft?.q && !draft?.scope) return false;
    setScope(draft.scope, draft.q);
    // Set after setScope() resets them, before its refresh() renders:
    // refresh() keeps the selection when the query matches lastQuery.
    lastQuery = draft.q;
    sel = draft.sel;
    input.setSelectionRange(...draft.range);
    return true;
  }

  function close({ silent = false } = {}) {
    if (!host) return;
    finishTarget(false);
    finishSave(false);
    const { value: q, selectionStart, selectionEnd } = input;
    const range: Draft["range"] = [
      selectionStart ?? q.length,
      selectionEnd ?? q.length,
    ];
    post({ type: "saveDraft", draft: { q, scope, sel, range } });
    editingEvents?.abort();
    host.remove();
    host = null;
    if (bodyInerted && document.body) {
      document.body.inert = false;
      bodyInerted = false;
    }
    menu = null;
    scope = null;
    // The next open builds a fresh list, so nothing is "already shown".
    items = [];
    calc = null;
    lastQuery = "";
    sel = 0;
    reclaimCount = 0;
    reclaimAt = 0;
    if (IS_WINDOW) {
      if (silent) return;
      post({ type: "close" });
      return;
    }
    // Hand focus back only to a field the user was typing in; refocusing
    // anything else (e.g. a tabindex=-1 section) scrolls and rings it.
    if (
      prevFocus instanceof HTMLElement &&
      prevFocus.isConnected &&
      (prevFocus.isContentEditable ||
        prevFocus.matches("input, textarea, select"))
    ) {
      prevFocus.focus({ preventScroll: true });
    }
  }

  // Leaving the page (closed tab, closed fallback window) still saves the draft.
  const handlePageHide = () => close({ silent: true });
  window.addEventListener("pagehide", handlePageHide);

  // Switching away from the tab dismisses the panel, like losing focus.
  // When opened just before the tab becomes visible, focus once it activates.
  if (!IS_WINDOW) {
    const handleVisibilityChange = () => {
      if (document.hidden) close();
      else if (host) focusInput();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  window.__mittyPanel = {
    open,
    toggle: (opening) => (host ? close() : open(opening)),
    setZoom,
  };
  open(firstOpening);
};
