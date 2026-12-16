// Inline answer cards (calculator, currency conversion, and weather forecast).

import { browser } from "wxt/browser";
import type { Weather } from "../types";
import type { Calc } from "./calc";
import {
  convertCurrency,
  currencyFlag,
  currencyName,
  rateDate,
  type CurrencyQuery,
} from "./currency";
import { el } from "./dom";
import { describe } from "./weather";

const PRETTY_OP: Record<string, string> = { "*": "×", "/": "÷", "-": "−" };

export interface Conversion {
  currency: CurrencyQuery;
  answer: string;
  result?: Awaited<ReturnType<typeof convertCurrency>>;
}

export type CalcCardData = (Calc & { swatch?: string }) | Conversion;

export interface ForecastState {
  data: Weather;
  tab: "today" | "week";
}

const currencyCaption = (code: string) => {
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
};

const appendCalcText = (parent: HTMLElement, text: string) => {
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
};

// Raycast-style answer card: expression -> answer, each with a caption.
export const renderCalcCard = (li: HTMLLIElement, c: CalcCardData) => {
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
};

// Raycast-style forecast: now on the left, then the next hours or days.
export const renderWeatherCard = (
  li: HTMLLIElement,
  f: ForecastState,
  onSelectTab: (tab: "today" | "week") => void,
) => {
  const { data } = f;
  const head = el("div", "label");
  head.append(el("span", null, "Weather Forecast"));
  for (const [tab, name] of [
    ["today", "Today"],
    ["week", "This Week"],
  ] as const) {
    const button = el("button", f.tab === tab ? "tab on" : "tab", name);
    button.type = "button";
    button.setAttribute("aria-pressed", String(f.tab === tab));
    const handleTabClick = (e: MouseEvent) => {
      e.stopPropagation();
      onSelectTab(tab);
    };
    button.addEventListener("click", handleTabClick);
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
};
