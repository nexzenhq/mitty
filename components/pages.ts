import { SettingsIcon } from "@solar-icons/react/bold-duotone/settings";
import { CalculatorIcon } from "@solar-icons/react/bold-duotone/calculator";
import { CloudSun2Icon } from "@solar-icons/react/bold-duotone/cloud-sun-2";
import { DangerSquareIcon } from "@solar-icons/react/bold-duotone/danger-square";
import { PaintRollerIcon } from "@solar-icons/react/bold-duotone/paint-roller";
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
    }
  | {
      type: "select";
      key: "timeFormat";
      label: string;
      desc?: string;
      options: [Settings["timeFormat"], string][];
    }
  | {
      type: "select";
      key: "theme";
      label: string;
      desc?: string;
      options: [Settings["theme"], string][];
    }
  | {
      type: "color";
      key: "panelColor" | "accentColor";
      label: string;
      desc?: string;
      /** [#rrggbb, name] swatches; the built-in look comes first. */
      presets: [string, string][];
    }
  | {
      type: "range";
      key: "panelOpacity" | "panelBlur";
      label: string;
      desc?: string;
      min: number;
      max: number;
      unit: string;
    };

interface Page {
  id: string;
  title: string;
  desc: string;
  Icon: typeof SettingsIcon;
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
/** Shown in the Appearance page header, beside the title. */
export const theme = {
  type: "select",
  key: "theme",
  label: "Theme",
  options: [
    ["light", "Light"],
    ["dark", "Dark"],
  ],
} satisfies Field;
export const PAGES: Page[] = [
  {
    id: "general",
    title: "General Settings",
    desc: "Choose how Mitty opens and searches.",
    Icon: SettingsIcon,
    fields: [
      openOnNewTab,
      suggestions,
      {
        type: "toggle",
        key: "searchBuilder",
        label: "Google Search Builder",
        desc: "Type “search help” to explore operators, time filters and more.",
      },
    ],
  },
  {
    id: "appearance",
    title: "Appearance",
    desc: "Change the palette's theme, colors and glass.",
    Icon: PaintRollerIcon,
    fields: [
      {
        type: "color",
        key: "panelColor",
        label: "Background color",
        presets: [
          ["#0b0b0d", "Black"],
          ["#1e293b", "Slate"],
          ["#1e1b4b", "Indigo"],
          ["#3b0764", "Plum"],
          ["#052e16", "Forest"],
          ["#431407", "Ember"],
          ["#f5f0e6", "Cream"],
        ],
      },
      {
        type: "color",
        key: "accentColor",
        label: "Accent color",
        presets: [
          ["#ff9d52", "Orange"],
          ["#3b82f6", "Blue"],
          ["#8b5cf6", "Violet"],
          ["#ec4899", "Pink"],
          ["#22c55e", "Green"],
          ["#eab308", "Yellow"],
          ["#ef4444", "Red"],
        ],
      },
      {
        type: "range",
        key: "panelOpacity",
        label: "Background opacity",
        desc: "Lower lets more of the page show through.",
        min: 0,
        max: 100,
        unit: "%",
      },
      {
        type: "range",
        key: "panelBlur",
        label: "Blur",
        desc: "How much the page behind is blurred. 0 is clear glass.",
        min: 0,
        max: 80,
        unit: "px",
      },
    ],
  },
  {
    id: "calculator",
    title: "Calculator",
    desc: "Maths, units, currencies, time zones and dates in plain language",
    Icon: CalculatorIcon,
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
        type: "select",
        key: "timeFormat",
        label: "Time format",
        desc: "How times appear in time zone results.",
        options: [
          ["12", "12-hour (am/pm)"],
          ["24", "24-hour"],
        ],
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
        key: "calcHistory",
        label: "Calculator History",
        desc: "Keep recent answers grouped by day.",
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
      "> Calculator History",
    ],
  },
  {
    id: "weather",
    title: "Weather",
    desc: "Forecasts from Open-Meteo for any city.",
    Icon: CloudSun2Icon,
    addon: "calcWeather",
    fields: [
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
    ],
    examples: ["dhaka weather", "weather in london"],
  },
  {
    id: "bangs",
    title: "Bangs",
    desc: "DuckDuckGo !bangs search a site directly, like !yt or !gh.",
    Icon: DangerSquareIcon,
    addon: "bangs",
    fields: [],
    examples: ["!yt lofi", "cats !w", "> Search Bangs"],
  },
];
