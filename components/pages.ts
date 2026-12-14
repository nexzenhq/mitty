import {
  GOOGLE_SVG,
  MITTY_SVG,
  SEARCH_SVG,
  VIEW_SVG,
} from "@/lib/palette/icons";
import type { Settings } from "@/lib/settings";

type Key = keyof Settings;
type BoolKey = { [K in Key]: Settings[K] extends boolean ? K : never }[Key];

export type Field =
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

export const openOnNewTab = {
  type: "toggle",
  key: "openOnNewTab",
  label: "Open on new tab",
  desc: "Show Mitty instead of a blank tab.",
} as const;
export const suggestions = {
  type: "toggle",
  key: "suggestions",
  label: "Google suggestions",
  desc: "Show live suggestions as you type.",
} as const;
export const PAGES: Page[] = [
  {
    id: "general",
    title: "General",
    desc: "Choose how you open Mitty.",
    icon: MITTY_SVG,
    fields: [openOnNewTab],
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
        desc: "Coinbase rates, fetched on demand and cached for ten minutes.",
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
