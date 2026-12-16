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
  Scope,
  Weather,
} from "../types";
import { colorQuery } from "./color";
import { dateQuery, suggestTimeQueries, timeZoneQuery } from "./time";
import { describe, weatherPlace, weatherUnit } from "./weather";
import { actionsFor, type PaletteAction } from "./actions";
import { calculate, type Calc } from "./calc";
import {
  convertCurrency,
  currencyFlag,
  currencyName,
  parseCurrency,
  rateDate,
  type CurrencyQuery,
} from "./currency";
import {
  COMMAND_SVG,
  GOOGLE_SVG,
  MITTY_SVG,
  SEARCH_SVG,
  VIEW_SVG,
} from "./icons";
import { toneSpans } from "../background/operators";
import { matchRanges } from "../background/ranking";
import {
  DEFAULTS,
  loadSettings,
  onSettingsChange,
  type Settings,
} from "../settings";
import { keyLabels, keyMatches } from "./keys";
import CSS from "./style.css?inline";

declare global {
  interface Window {
    __mittyPanel?: { open(): void; toggle(): void };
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
const PRETTY_OP: Record<string, string> = { "*": "×", "/": "÷", "-": "−" };
const ROOT_PLACEHOLDER = "Search, enter address, !bang, or > for commands";

interface Conversion {
  currency: CurrencyQuery;
  answer: string;
  result?: Awaited<ReturnType<typeof convertCurrency>>;
}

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
  return browser.runtime.sendMessage(msg);
}

/** Toggles the palette, creating it on the first call in this page. */
export function startPalette() {
  if (window.__mittyPanel) {
    window.__mittyPanel.toggle();
    return;
  }

  const IS_WINDOW = location.pathname.endsWith("/panel.html");

  // Defaults until storage answers; the first results are redrawn then.
  let settings: Settings = DEFAULTS;
  loadSettings().then((s) => {
    settings = s;
    if (host) refresh();
  });
  onSettingsChange((s, changed) => {
    settings = s;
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
  let chip!: HTMLButtonElement;

  let items: Item[] = [];
  let sel = 0;
  let seq = 0;
  let busy = false; // a query is in flight
  let again = false; // input changed while busy
  let lastQuery = "";
  // The calculator card's contents (items[0]).
  let calc: (Calc & { swatch?: string }) | Conversion | null = null;
  // The forecast card's contents (items[0]) and its open tab.
  let forecast: { data: Weather; tab: "today" | "week" } | null = null;
  let pendingTarget: { to: string; timer: number } | undefined;
  // An answer on its way into Calculator History; see scheduleSave().
  let pendingSave: { entry: Omit<CalcEntry, "at">; timer: number } | undefined;
  // Set inside a "Search Bookmarks" / "History Search" view.
  let scope: Scope | null = null;
  let prevFocus: Element | null = null;
  let menu: {
    el: HTMLDivElement;
    input: HTMLInputElement;
    list: HTMLUListElement;
    actions: PaletteAction[];
    shown: PaletteAction[];
    sel: number;
    item: Item | undefined;
  } | null = null;

  function hostname(url: string | undefined): string {
    try {
      return new URL(url ?? "").hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls?: string | null,
    text?: string | null,
  ): HTMLElementTagNameMap[K] {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function keysEl(spec: string) {
    const wrap = el("span", "keys");
    if (spec) keyLabels(spec).forEach((k) => wrap.append(el("kbd", null, k)));
    return wrap;
  }

  // The title with the letters the query matched in bold.
  function marked(text: string, words: string[]): (string | Node)[] {
    if (!words.length) return [text];
    const out: (string | Node)[] = [];
    let at = 0;
    for (const [a, b] of matchRanges(words, text)) {
      if (a > at) out.push(text.slice(at, a));
      out.push(el("mark", null, text.slice(a, b)));
      at = b;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }

  function render() {
    list.replaceChildren();
    const words = lastQuery
      .replace(/^>/, "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    items.forEach((item, i) => {
      const li = el("li", i === sel ? "on" : "");
      li.dataset.kind = item.kind;
      if (item.tone) li.dataset.tone = item.tone;
      if (item.group) li.dataset.group = item.group;
      if (item.kind === "calc" && calc) calcCard(li, calc);
      else if (item.kind === "weather" && forecast) weatherCard(li, forecast);
      else row(li, item);
      li.addEventListener("click", () => {
        if (menu) return closeMenu();
        sel = items.indexOf(item); // rows can be removed in place

        runAction(item, actionsFor(item)[0]);
      });
      list.append(li);
    });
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

  function currencyCaption(code: string) {
    const caption = el("span", "cap", currencyName(code));
    const flag = currencyFlag(code);
    if (flag) {
      const img = el("img", "flag");
      img.alt = "";
      img.onerror = () => img.remove();
      img.src = browser.runtime.getURL("/") + `flags/${flag}.svg`;
      caption.prepend(img);
    }
    return caption;
  }

  function appendCalcText(parent: HTMLElement, text: string) {
    if (/^\d{1,2}:\d{2}/.test(text)) {
      let start = 0;
      for (const match of text.matchAll(/\s+(?:am|pm|hr|min|s)\b/g)) {
        parent.append(
          text.slice(start, match.index),
          el("span", "day-period", match[0]),
        );
        start = match.index + match[0].length;
      }
      parent.append(text.slice(start));
      return;
    }
    let start = 0;
    for (const match of text.matchAll(/(\s*)°(?=[CF]\b)/g)) {
      parent.append(
        text.slice(start, match.index),
        el("span", match[1] ? "deg" : "deg flush", "°"),
      );
      start = match.index + match[0].length;
    }
    parent.append(text.slice(start));
  }

  // Raycast-style answer card: expression -> answer, each with a caption.
  function calcCard(
    li: HTMLLIElement,
    c: (Calc & { swatch?: string }) | Conversion,
  ) {
    const expr = el("div", "expr");
    const arrow = el("span", "to", "→");
    const answer = el("div", "answer");
    appendCalcText(answer, c.answer);
    let left: HTMLSpanElement;
    let right: HTMLSpanElement;
    if ("currency" in c) {
      const { from, to, text, join, target, math } = c.currency;
      expr.append(text);
      if (join && target) expr.append(el("span", "op", join), target);
      left = math ? el("span", "cap", "Expression") : currencyCaption(from);
      const dest = c.result?.to ?? to ?? (math ? from : undefined);
      right = dest ? currencyCaption(dest) : el("span", "cap", "Currency");
      if (c.result?.date) {
        const date = el("span", "rate-date", rateDate(c.result.date));
        date.title = `Coinbase · Fetched ${c.result.date} UTC`;
        arrow.append(date);
      }
      if (!c.answer) {
        answer.classList.add("status");
        answer.textContent =
          c.result === undefined ? "Loading rates…" : "Rate unavailable";
      }
    } else {
      left = el("span", "cap", c.label);
      if (c.timeDifference)
        arrow.append(el("span", "time-difference", c.timeDifference));
      right = el("span", "cap", c.words || c.answer);
      for (const t of c.parts) {
        if ("text" in t) appendCalcText(expr, t.text);
        else {
          const paren = t.op === "(" || t.op === ")";
          expr.append(
            el("span", paren ? "op paren" : "op", PRETTY_OP[t.op] ?? t.op),
          );
        }
      }
    }
    if ("swatch" in c && c.swatch) {
      for (const value of [expr, answer]) {
        const swatch = el("span", "swatch");
        swatch.style.background = c.swatch;
        value.prepend(swatch);
      }
    }
    const side = (value: Node, caption: Node) => {
      const s = el("div", "side");
      s.append(value, caption);
      return s;
    };
    const card = el("div", "currency" in c ? "card conversion" : "card");
    card.append(side(expr, left), arrow, side(answer, right));
    li.append(el("div", "label", "Calculator"), card);
  }

  // Raycast-style forecast: now on the left, then the next hours or days.
  function weatherCard(
    li: HTMLLIElement,
    f: { data: Weather; tab: "today" | "week" },
  ) {
    const { data } = f;
    const head = el("div", "label");
    head.append(el("span", null, "Weather Forecast"));
    for (const [tab, name] of [
      ["today", "Today"],
      ["week", "This Week"],
    ] as const) {
      const button = el("button", f.tab === tab ? "tab on" : "tab", name);
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        setForecastTab(tab);
      });
      head.append(button);
    }
    const [icon, cond] = describe(data.now.code, data.now.day);
    const now = el("div", "now");
    const temp = el("div", "temp", `${data.now.temp}°`);
    temp.append(el("span", "icon", icon));
    now.append(
      temp,
      el("div", "place", data.place),
      el("div", "cond", cond),
      el("div", "hl", `H: ${data.high}° L: ${data.low}°`),
    );
    const cols = el("div", "cols");
    const col = (label: string, code: number, day: boolean, temp: string) => {
      const c = el("div", "col");
      c.append(
        el("div", "when", label),
        el("div", "icon", describe(code, day)[0]),
        el("div", "deg", temp),
      );
      cols.append(c);
    };
    if (f.tab === "today") {
      col("Now", data.now.code, data.now.day, `${data.now.temp}°`);
      for (const h of data.hours) col(h.label, h.code, h.day, `${h.temp}°`);
    } else {
      for (const d of data.days)
        col(d.label, d.code, true, `${d.high}° ${d.low}°`);
    }
    const card = el("div", "card");
    card.append(now, cols);
    li.append(head, card);
  }

  function setForecastTab(tab: "today" | "week") {
    if (!forecast) return;
    forecast.tab = tab;
    const li = list.querySelector<HTMLLIElement>('li[data-kind="weather"]');
    if (!li) return;
    li.replaceChildren();
    weatherCard(li, forecast);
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
    foot.replaceChildren();
    const item = items[sel];
    const primary = actionsFor(item)[0];
    if (primary) {
      const p = el("span", "hint");
      p.append(el("span", "primary", primary.title), keysEl("enter"));
      p.addEventListener("click", () => runAction(item, primary));
      foot.append(p);
    }
    // Always shown; dimmed until there's text to search.
    {
      const g = el("span", input.value.trim() ? "hint" : "hint off");
      const label = el("span", "with-ico", "Search");
      label.insertAdjacentHTML("beforeend", GOOGLE_SVG);
      g.title = "Search Google";
      g.append(label, keysEl("meta+enter"));
      g.addEventListener("click", () => searchTyped());
      foot.append(g);
    }
    const a = el("span", "hint");
    a.append(el("span", null, "Actions"), keysEl("meta+k"));
    a.addEventListener("click", toggleMenu);
    foot.append(a);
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
    [...list.children].forEach((li, i) => li.classList.toggle("on", i === sel));
    list.children[sel]?.scrollIntoView({ block: "nearest" });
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
      calcCard(li, conversion);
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
    if (save) send({ type: "calcUsed", entry });
    pendingSave = undefined;
  }

  function finishTarget(learn: boolean) {
    if (!pendingTarget) return;
    window.clearTimeout(pendingTarget.timer);
    if (learn) send({ type: "currencyUsed", to: pendingTarget.to });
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
    const actions = actionsFor(item);
    if (!actions.length) return;

    const box = el("div", "menu");
    const title = el("div", "title", item?.title || item?.url || "");
    const ul = el("ul");
    const search = el("div", "search");
    const mInput = el("input");
    mInput.placeholder = "Search for actions...";
    mInput.spellcheck = false;
    search.append(mInput);
    box.append(title, ul, search);
    box.addEventListener("mousedown", (e) => e.stopPropagation());
    // Mount beside the panel, not inside it: a blurred element nested in
    // another blurred element only blurs its parent, not the page.
    panel.parentNode?.append(box);
    const r = panel.getBoundingClientRect();
    box.style.left = `${r.right - 300 - 10}px`;
    box.style.bottom = `${window.innerHeight - r.bottom + 58}px`;
    // Keep the menu inside the panel, even when there are few results.
    box.style.maxHeight = `${Math.max(panel.clientHeight - 58, 180)}px`;

    const m = (menu = {
      el: box,
      input: mInput,
      list: ul,
      actions,
      shown: actions,
      sel: 0,
      item,
    });
    mInput.addEventListener("input", () => {
      const q = mInput.value.toLowerCase().trim();
      m.shown = m.actions.filter((a) => a.title.toLowerCase().includes(q));
      m.sel = 0;
      renderMenu();
    });
    renderMenu();
    mInput.focus();
  }

  function renderMenu() {
    const m = menu;
    if (!m) return;
    m.list.replaceChildren();
    if (!m.shown.length) {
      m.list.append(el("div", "empty", "No matching actions"));
      return;
    }
    m.shown.forEach((a, i) => {
      const li = el("li", i === m.sel ? "on" : "");
      li.append(
        el("span", "glyph", a.glyph),
        el("span", "txt", a.title),
        keysEl(a.keys),
      );
      li.addEventListener("mousemove", () => {
        if (m.sel !== i) {
          m.sel = i;
          paintMenu();
        }
      });
      li.addEventListener("click", () => runAction(m.item, a));
      m.list.append(li);
    });
  }

  function paintMenu() {
    const m = menu;
    if (!m) return;
    [...m.list.children].forEach((li, i) =>
      li.classList.toggle("on", i === m.sel),
    );
    m.list.children[m.sel]?.scrollIntoView({ block: "nearest" });
  }

  function closeMenu() {
    if (!menu) return;
    menu.el.remove();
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
    document.documentElement.append(ta);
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
      send({ type: "used", item, q });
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
    if (IS_WINDOW) send({ type: "close" });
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

  function onKey(e: KeyboardEvent) {
    if (!host || e.target !== host) return;
    e.stopImmediatePropagation();

    // A selection always takes priority over the Mac Ctrl+X row action.
    const field = menu?.input ?? input;
    if (keyMatches("ctrl+x", e) && field.selectionStart !== field.selectionEnd)
      return;

    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === ",") {
      e.preventDefault();
      send({ type: "openSettings" });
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
      e.key === "Tab" &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.ctrlKey
    ) {
      e.preventDefault();
      // On the forecast, Tab flips between Today and This Week.
      if (items[sel]?.kind === "weather" && forecast) {
        setForecastTab(forecast.tab === "today" ? "week" : "today");
        return;
      }
      const isHint = (i: Item | undefined) =>
        i?.kind === "bangHint" || i?.kind === "operator";
      const hint = isHint(items[sel]) ? items[sel] : items.find(isHint);
      if (hint?.kind === "operator") insertOperator(hint);
      else if (hint) completeBang(hint);
      return;
    }

    if (menu) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
      } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
        e.preventDefault();
        menu.sel = Math.min(menu.sel + 1, menu.shown.length - 1);
        paintMenu();
      } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
        e.preventDefault();
        menu.sel = Math.max(menu.sel - 1, 0);
        paintMenu();
      } else if (e.key === "Enter" && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        runAction(menu.item, menu.shown[menu.sel]);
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
  }

  // Let the results list (or action menu) scroll natively; swallow
  // everything else, including scrolls that would chain past its ends.
  function blockPageScroll(e: Event) {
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
  }

  let sheet: CSSStyleSheet | undefined;
  function open() {
    if (host) return;
    prevFocus = document.activeElement;
    host = el("mitty-panel" as "div");
    const root = host.attachShadow({ mode: "open" });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    const scrim = el("div", IS_WINDOW ? "scrim window" : "scrim");
    panel = el("div", "panel");
    const bar = el("div", "bar");
    bar.innerHTML = MITTY_SVG;
    input = el("input");
    input.placeholder = ROOT_PLACEHOLDER;
    chip = el("button", "scope");
    chip.hidden = true;
    chip.title = "Back to all results";
    chip.addEventListener("click", () => setScope(null));
    input.spellcheck = false;
    input.autocomplete = "off";
    hl = el("div", "hl");
    const field = el("div", "field");
    field.append(hl, input);
    input.addEventListener("scroll", syncScroll, { passive: true });
    input.addEventListener("keyup", syncScroll);
    list = el("ul", "results");
    list.addEventListener("scroll", updateFade, { passive: true });
    foot = el("div", "foot");
    bar.append(chip, field);
    panel.append(bar, list, foot);
    scrim.append(panel);
    root.append(scrim);

    // Scroll lock: the page behind never scrolls while the panel is open.
    scrim.addEventListener("wheel", blockPageScroll, { passive: false });
    scrim.addEventListener("touchmove", blockPageScroll, { passive: false });
    scrim.addEventListener("mousedown", (e) => {
      if (e.target === scrim) close();
      else if (menu && !menu.el.contains(e.target as Node)) closeMenu();
    });
    // No debounce: a query takes ~10ms, and refresh() never runs two at
    // once, so keystrokes during one collapse into a single follow-up.
    input.addEventListener("input", refresh);
    // Editors can cancel shortcuts and clipboard events during document
    // capture. Stop them one level earlier, leaving Chrome's defaults intact.
    editingEvents = new AbortController();
    const capture = { capture: true, signal: editingEvents.signal };
    window.addEventListener("keydown", onKey, capture);
    for (const type of ["copy", "cut", "paste", "beforeinput"]) {
      window.addEventListener(
        type,
        (event) => {
          if (event.target === host) event.stopImmediatePropagation();
        },
        capture,
      );
    }
    root.addEventListener("input", (e) => e.stopPropagation());
    root.addEventListener("keyup", (e) => e.stopPropagation());
    root.addEventListener("keypress", (e) => e.stopPropagation());

    // Mount on <html>, not <body>: a page that sets filter, opacity or mask
    // on body would otherwise stop the panel blurring the page.
    document.documentElement.append(host);
    requestAnimationFrame(() => input.focus());
    refresh();
    restoreDraft(host);
  }

  // Reopen as it was left after a recent close, like Raycast: same query,
  // text selection, view and selected row. Cmd+Esc starts fresh.
  async function restoreDraft(opened: HTMLElement) {
    const draft = await send({ type: "draft" }).catch(() => null);
    // Anything typed before the reply wins.
    if (!draft?.q && !draft?.scope) return;
    if (host !== opened || input.value || scope) return;
    setScope(draft.scope, draft.q);
    // Set after setScope() resets them, before its refresh() renders:
    // refresh() keeps the selection when the query matches lastQuery.
    lastQuery = draft.q;
    sel = draft.sel;
    input.setSelectionRange(...draft.range);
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
    send({ type: "saveDraft", draft: { q, scope, sel, range } });
    editingEvents?.abort();
    host.remove();
    host = null;
    menu = null;
    scope = null;
    // The next open builds a fresh list, so nothing is "already shown".
    items = [];
    calc = null;
    lastQuery = "";
    sel = 0;
    if (IS_WINDOW) {
      if (silent) return;
      send({ type: "close" });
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
  window.addEventListener("pagehide", () => close({ silent: true }));

  // Switching away from the tab dismisses the panel, like losing focus.
  if (!IS_WINDOW) {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) close();
    });
  }

  window.__mittyPanel = { open, toggle: () => (host ? close() : open()) };
  open();
}
