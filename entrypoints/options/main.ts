// The settings page: a Raycast-style sidebar of add-ons, each with an on/off
// switch and its own options. Every control saves as soon as it changes.

import { browser } from "wxt/browser";
import {
  GOOGLE_SVG,
  MITTY_SVG,
  SEARCH_SVG,
  VIEW_SVG,
} from "@/lib/palette/icons";
import {
  DEFAULTS,
  loadSettings,
  onSettingsChange,
  saveSetting,
  type Settings,
} from "@/lib/settings";
import "./style.css";

type Key = keyof Settings;
type BoolKey = { [K in Key]: Settings[K] extends boolean ? K : never }[Key];

type Field =
  | { type: "toggle"; key: BoolKey; label: string; desc?: string }
  | {
      type: "number";
      key: "remBase";
      label: string;
      desc?: string;
      min: number;
      max: number;
    }
  | {
      type: "select";
      key: "weatherUnit";
      label: string;
      desc?: string;
      options: [Settings["weatherUnit"], string][];
    };

interface Page {
  id: string;
  title: string;
  desc: string;
  icon: string;
  /** The add-on's own on/off switch, shown in the page header. */
  addon?: BoolKey;
  fields: Field[];
  /** Example queries, shown under the options. */
  examples?: string[];
}

const PAGES: Page[] = [
  {
    id: "general",
    title: "General",
    desc: "Open Mitty from any tab with a keyboard shortcut.",
    icon: MITTY_SVG,
    fields: [],
  },
  {
    id: "calculator",
    title: "Calculator",
    desc: "Math, units, currencies, time zones and dates in plain language.",
    icon: VIEW_SVG["mode:calc"]!,
    addon: "calculator",
    fields: [
      {
        type: "toggle",
        key: "calcUnits",
        label: "Unit conversion",
        desc: "Length, area, volume, mass, temperature, speed, time and data.",
      },
      {
        type: "toggle",
        key: "calcCurrency",
        label: "Currency conversion",
        desc: "Reference rates from Frankfurter, fetched at most once an hour.",
      },
      {
        type: "toggle",
        key: "calcCrypto",
        label: "Crypto prices",
        desc: "Bitcoin, Ether and other coins, from Coinbase's public rates.",
      },
      {
        type: "toggle",
        key: "calcTime",
        label: "Time zones",
        desc: "Times in other cities, and converting times between them.",
      },
      {
        type: "toggle",
        key: "calcDates",
        label: "Dates and durations",
        desc: "Days until a date, dates in or ago, and timespans.",
      },
      {
        type: "toggle",
        key: "calcColor",
        label: "Color conversion",
        desc: "Hex, RGB and HSL, with a swatch.",
      },
      {
        type: "toggle",
        key: "calcWeather",
        label: "Weather",
        desc: "Forecasts from Open-Meteo for any city.",
      },
      {
        type: "select",
        key: "weatherUnit",
        label: "Temperature unit",
        desc: "Automatic uses °F in the US and °C elsewhere.",
        options: [
          ["auto", "Automatic"],
          ["c", "Celsius"],
          ["f", "Fahrenheit"],
        ],
      },
      {
        type: "number",
        key: "remBase",
        label: "REM/EM to pixel conversion",
        desc: "Pixels in 1 rem or em.",
        min: 1,
        max: 100,
      },
    ],
    examples: [
      "32% of 5",
      "square root of 625",
      "23C to F",
      "3 teaspoons in ml",
      "8 dollars/hour in gbp",
      "5 btc in usd",
      "5pm ldn in sf",
      "time in tokyo",
      "days until 25 dec",
      "monday in 3 weeks",
      "145 mins to timespan",
      "#ff8800 to rgb",
      "2rem to px",
      "dhaka weather",
    ],
  },
  {
    id: "calcHistory",
    title: "Calculator History",
    desc: "Answers you copied or kept on screen, grouped by day.",
    icon: VIEW_SVG["mode:history"]!,
    addon: "calcHistory",
    fields: [],
    examples: ["> Calculator History", "calc"],
  },
  {
    id: "searchBuilder",
    title: "Google Search Builder",
    desc: "Build searches with Google's operators, plus time and verbatim filters.",
    icon: GOOGLE_SVG,
    addon: "searchBuilder",
    fields: [],
    examples: ["search help", "rust site:github.com", "news @week"],
  },
  {
    id: "bangs",
    title: "Bangs",
    desc: "DuckDuckGo !bangs search a site directly, like !yt or !gh.",
    icon: VIEW_SVG["mode:bangs"]!,
    addon: "bangs",
    fields: [],
    examples: ["!yt lofi", "cats !w", "> Search Bangs"],
  },
  {
    id: "suggestions",
    title: "Google Suggestions",
    desc: "Live search suggestions from Google while you type.",
    icon: SEARCH_SVG,
    addon: "suggestions",
    fields: [],
  },
];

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

function icon(page: Page, cls: string) {
  const tile = el("span", `${cls} ${page.id}`);
  tile.innerHTML = page.icon;
  return tile;
}

function toggle(key: BoolKey, settings: Settings) {
  const input = el("input", "switch");
  input.type = "checkbox";
  input.role = "switch";
  input.checked = settings[key];
  input.addEventListener("change", () => saveSetting(key, input.checked));
  return input;
}

function control(field: Field, settings: Settings) {
  if (field.type === "toggle") return toggle(field.key, settings);
  if (field.type === "number") {
    const input = el("input", "number");
    input.type = "number";
    input.min = String(field.min);
    input.max = String(field.max);
    input.value = String(settings[field.key]);
    input.addEventListener("change", () => {
      const n = Math.round(Number(input.value));
      const value = n >= field.min && n <= field.max ? n : DEFAULTS[field.key];
      input.value = String(value);
      saveSetting(field.key, value);
    });
    return input;
  }
  const select = el("select");
  for (const [value, label] of field.options) {
    const option = el("option", null, label);
    option.value = value;
    select.append(option);
  }
  select.value = settings[field.key];
  select.addEventListener("change", () =>
    saveSetting(field.key, select.value as Settings["weatherUnit"]),
  );
  return select;
}

async function generalRows() {
  const card = el("div", "card");
  const [command] = await browser.commands.getAll();
  const row = el("div", "row");
  const text = el("div", "text");
  text.append(
    el("div", "label", "Open Mitty"),
    el(
      "div",
      "desc",
      command?.shortcut
        ? `Current shortcut: ${command.shortcut}`
        : "No shortcut set.",
    ),
  );
  const button = el("button", "button", "Change Shortcut");
  button.addEventListener("click", () =>
    browser.tabs.create({ url: "chrome://extensions/shortcuts" }),
  );
  row.append(text, button);
  card.append(row);

  const reset = el("div", "row");
  const resetText = el("div", "text");
  resetText.append(
    el("div", "label", "Reset settings"),
    el("div", "desc", "Turn every add-on back on and restore the defaults."),
  );
  const resetButton = el("button", "button", "Reset");
  resetButton.addEventListener("click", () =>
    browser.storage.sync.remove(Object.keys(DEFAULTS)),
  );
  reset.append(resetText, resetButton);
  card.append(reset);
  return card;
}

async function render(settings: Settings) {
  const current = PAGES.find((p) => `#${p.id}` === location.hash) ?? PAGES[0]!;
  const app = el("div", "app");

  const nav = el("nav");
  const brand = el("div", "brand");
  brand.innerHTML = MITTY_SVG;
  brand.append(el("span", null, "Mitty Search"));
  nav.append(brand);
  PAGES.forEach((page, i) => {
    if (i === 1) nav.append(el("div", "heading", "Add-ons"));
    const link = el("a", page === current ? "on" : null);
    link.href = `#${page.id}`;
    link.append(icon(page, "tile small"), el("span", "name", page.title));
    if (page.addon && !settings[page.addon]) {
      link.append(el("span", "badge", "Off"));
    }
    nav.append(link);
  });

  const main = el("main");
  const hero = el("header", "hero");
  const heroText = el("div");
  heroText.append(el("h1", null, current.title), el("p", null, current.desc));
  hero.append(icon(current, "tile big"), heroText);
  if (current.addon) hero.append(toggle(current.addon, settings));
  main.append(hero);

  if (current.id === "general") main.append(await generalRows());
  if (current.fields.length) {
    const card = el("div", "card");
    const off = current.addon && !settings[current.addon];
    if (off) card.classList.add("off");
    for (const field of current.fields) {
      const row = el("label", "row");
      const text = el("div", "text");
      text.append(el("div", "label", field.label));
      if (field.desc) text.append(el("div", "desc", field.desc));
      const input = control(field, settings);
      if (off) input.disabled = true;
      row.append(text, input);
      card.append(row);
    }
    main.append(card);
  }
  if (current.examples) {
    main.append(el("h2", null, "Try"));
    const list = el("div", "examples");
    for (const q of current.examples) list.append(el("code", null, q));
    main.append(list);
  }

  app.append(nav, main);
  document.body.replaceChildren(app);
}

let settings = await loadSettings();
render(settings);
onSettingsChange((s) => render((settings = s)));
window.addEventListener("hashchange", () => render(settings));
