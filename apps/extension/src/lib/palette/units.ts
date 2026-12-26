// Units the calculator understands, by dimension. A value converts to the
// dimension's base unit as `n * factor + offset` (offset: temperatures only).

/** L length, M mass, T time, K temperature, B data (bits), A angle, C CSS
 * pixels, $ money. Powers combine: speed is { L: 1, T: -1 }. */
export type Dim = "L" | "M" | "T" | "K" | "B" | "A" | "C" | "$";
export type Dims = Partial<Record<Dim, number>>;

export interface UnitDef {
  /** Shown after answers, e.g. "cm", "°F", "km/h". */
  symbol: string;
  /** Shown under answers, e.g. "Centimeters". */
  label: string;
  dims: Dims;
  factor: number;
  offset?: number;
  /** Time units read better as words: "2 hours", "$5/hour". */
  word?: boolean;
  /** ISO code of a currency; its factor comes from exchange rates. */
  currency?: string;
  /** "rem" and "em" scale with the rem size setting. */
  rem?: boolean;
}

type Row = [symbol: string, label: string, factor: number, aliases: string];

const PI = Math.PI;

// Aliases are "|"-separated and may contain spaces. Lowercase aliases also
// match any case; mixed-case ones (Mb, K) only match exactly.
const TABLE: [Dims, Row[], Partial<UnitDef>?][] = [
  [
    { L: 1 },
    [
      ["nm", "Nanometers", 1e-9, "nanometer|nanometers"],
      ["µm", "Micrometers", 1e-6, "um|micrometer|micrometers|micron|microns"],
      [
        "mm",
        "Millimeters",
        1e-3,
        "millimeter|millimeters|millimetre|millimetres",
      ],
      [
        "cm",
        "Centimeters",
        1e-2,
        "centimeter|centimeters|centimetre|centimetres",
      ],
      ["m", "Meters", 1, "meter|meters|metre|metres"],
      [
        "km",
        "Kilometers",
        1e3,
        "kms|kilometer|kilometers|kilometre|kilometres",
      ],
      ["in", "Inches", 0.0254, 'inch|inches|"'],
      ["ft", "Feet", 0.3048, "foot|feet|'"],
      ["yd", "Yards", 0.9144, "yard|yards|yds"],
      ["mi", "Miles", 1609.344, "mile|miles"],
      ["nmi", "Nautical Miles", 1852, "nautical mile|nautical miles"],
    ],
  ],
  [
    { L: 2 },
    [
      [
        "mm²",
        "Square Millimeters",
        1e-6,
        "mm2|sq mm|square millimeter|square millimeters",
      ],
      [
        "cm²",
        "Square Centimeters",
        1e-4,
        "cm2|sq cm|square centimeter|square centimeters",
      ],
      [
        "m²",
        "Square Meters",
        1,
        "m2|sq m|sqm|square meter|square meters|square metre|square metres",
      ],
      [
        "km²",
        "Square Kilometers",
        1e6,
        "km2|sq km|square kilometer|square kilometers",
      ],
      [
        "in²",
        "Square Inches",
        6.4516e-4,
        "in2|sq in|square inch|square inches",
      ],
      [
        "ft²",
        "Square Feet",
        0.09290304,
        "ft2|sq ft|sqft|square foot|square feet",
      ],
      ["yd²", "Square Yards", 0.83612736, "yd2|sq yd|square yard|square yards"],
      [
        "mi²",
        "Square Miles",
        2589988.110336,
        "mi2|sq mi|square mile|square miles",
      ],
      ["ha", "Hectares", 1e4, "hectare|hectares"],
      ["ac", "Acres", 4046.8564224, "acre|acres"],
    ],
  ],
  [
    { L: 3 },
    [
      [
        "ml",
        "Milliliters",
        1e-6,
        "milliliter|milliliters|millilitre|millilitres",
      ],
      ["cl", "Centiliters", 1e-5, "centiliter|centiliters"],
      ["dl", "Deciliters", 1e-4, "deciliter|deciliters"],
      ["l", "Liters", 1e-3, "liter|liters|litre|litres"],
      [
        "cm³",
        "Cubic Centimeters",
        1e-6,
        "cm3|cc|cubic centimeter|cubic centimeters",
      ],
      ["m³", "Cubic Meters", 1, "m3|cubic meter|cubic meters"],
      ["ft³", "Cubic Feet", 0.028316846592, "ft3|cubic foot|cubic feet"],
      ["tsp", "Teaspoons", 4.92892159375e-6, "teaspoon|teaspoons"],
      ["tbsp", "Tablespoons", 1.478676478125e-5, "tablespoon|tablespoons"],
      [
        "fl oz",
        "Fluid Ounces",
        2.95735295625e-5,
        "floz|fluid ounce|fluid ounces",
      ],
      ["cup", "Cups", 2.365882365e-4, "cups"],
      ["pint", "Pints", 4.73176473e-4, "pints"],
      ["qt", "Quarts", 9.46352946e-4, "quart|quarts"],
      ["gal", "Gallons", 3.785411784e-3, "gallon|gallons"],
    ],
  ],
  [
    { M: 1 },
    [
      ["mg", "Milligrams", 1e-6, "milligram|milligrams"],
      ["g", "Grams", 1e-3, "gram|grams"],
      ["kg", "Kilograms", 1, "kilogram|kilograms|kilo|kilos"],
      ["t", "Tonnes", 1e3, "tonne|tonnes|metric ton|metric tons"],
      ["oz", "Ounces", 0.028349523125, "ounce|ounces"],
      ["lb", "Pounds", 0.45359237, "lbs|pound|pounds"],
      ["st", "Stones", 6.35029318, "stone|stones"],
    ],
  ],
  [
    { T: 1 },
    [
      ["ms", "Milliseconds", 1e-3, "msec|millisecond|milliseconds"],
      ["sec", "Seconds", 1, "s|secs|second|seconds"],
      ["min", "Minutes", 60, "mins|minute|minutes"],
      ["hour", "Hours", 3600, "h|hr|hrs|hours"],
      ["day", "Days", 86400, "d|days"],
      ["week", "Weeks", 604800, "wk|wks|weeks"],
      ["month", "Months", 2629800, "mo|months"],
      ["year", "Years", 31557600, "y|yr|yrs|years"],
    ],
    { word: true },
  ],
  [
    { L: 1, T: -1 },
    [
      ["m/s", "Meters per Second", 1, "mps|meters per second"],
      [
        "km/h",
        "Kilometers per Hour",
        1 / 3.6,
        "kmh|kph|kmph|km/hr|kilometers per hour",
      ],
      ["mph", "Miles per Hour", 0.44704, "mi/h|miles per hour"],
      ["kn", "Knots", 1852 / 3600, "knot|knots|kt"],
    ],
  ],
  [
    { B: 1 },
    [
      ["bit", "Bits", 1, "bits|b"],
      ["B", "Bytes", 8, "byte|bytes"],
      ["kB", "Kilobytes", 8e3, "kb|kilobyte|kilobytes"],
      ["MB", "Megabytes", 8e6, "mb|megabyte|megabytes"],
      ["GB", "Gigabytes", 8e9, "gb|gigabyte|gigabytes"],
      ["TB", "Terabytes", 8e12, "tb|terabyte|terabytes"],
      ["PB", "Petabytes", 8e15, "pb|petabyte|petabytes"],
      ["KiB", "Kibibytes", 8 * 2 ** 10, "kib|kibibyte|kibibytes"],
      ["MiB", "Mebibytes", 8 * 2 ** 20, "mib|mebibyte|mebibytes"],
      ["GiB", "Gibibytes", 8 * 2 ** 30, "gib|gibibyte|gibibytes"],
      ["TiB", "Tebibytes", 8 * 2 ** 40, "tib|tebibyte|tebibytes"],
      ["kbit", "Kilobits", 1e3, "Kb|kilobit|kilobits"],
      ["Mbit", "Megabits", 1e6, "Mb|megabit|megabits"],
      ["Gbit", "Gigabits", 1e9, "Gb|gigabit|gigabits"],
    ],
  ],
  [
    { B: 1, T: -1 },
    [
      ["kbps", "Kilobits per Second", 1e3, "kbit/s"],
      ["Mbps", "Megabits per Second", 1e6, "mbit/s"],
      ["Gbps", "Gigabits per Second", 1e9, "gbit/s"],
      ["MB/s", "Megabytes per Second", 8e6, "mb/s"],
    ],
  ],
  [
    { A: 1 },
    [
      ["rad", "Radians", 1, "radian|radians"],
      ["°", "Degrees", PI / 180, "deg|degree|degrees"],
    ],
  ],
  [
    { C: 1 },
    [
      ["px", "Pixels", 1, "pixel|pixels"],
      ["pt", "Points", 4 / 3, "point|points"],
    ],
  ],
];

const TEMPERATURES: [UnitDef, string][] = [
  [
    {
      symbol: "°C",
      label: "Celsius",
      dims: { K: 1 },
      factor: 1,
      offset: 273.15,
    },
    "c|C|°c|℃|celsius|degc|deg c|degree celsius|degrees celsius",
  ],
  [
    {
      symbol: "°F",
      label: "Fahrenheit",
      dims: { K: 1 },
      factor: 5 / 9,
      offset: (459.67 * 5) / 9,
    },
    "f|F|°f|℉|fahrenheit|degf|deg f|degree fahrenheit|degrees fahrenheit",
  ],
  [
    { symbol: "K", label: "Kelvin", dims: { K: 1 }, factor: 1, offset: 0 },
    "K|kelvin|kelvins",
  ],
];

const REM: [UnitDef, string][] = [
  [
    { symbol: "rem", label: "Rems", dims: { C: 1 }, factor: 16, rem: true },
    "rems",
  ],
  [
    { symbol: "em", label: "Ems", dims: { C: 1 }, factor: 16, rem: true },
    "ems",
  ],
];

let exact: Map<string, UnitDef> | undefined;
let loose: Map<string, UnitDef> | undefined;

function index() {
  const exactMap = new Map<string, UnitDef>();
  const looseMap = new Map<string, UnitDef>();
  const add = (unit: UnitDef, aliases: string) => {
    for (const alias of [unit.symbol, ...aliases.split("|")]) {
      exactMap.set(alias, unit);
      // Mixed case marks a case-sensitive alias, like "Mb" or "K".
      if (alias === alias.toLowerCase() || alias === unit.symbol)
        if (!looseMap.has(alias.toLowerCase()))
          looseMap.set(alias.toLowerCase(), unit);
    }
  };
  for (const [dims, rows, extra] of TABLE) {
    for (const [symbol, label, factor, aliases] of rows) {
      add({ symbol, label, factor, dims, ...extra }, aliases);
    }
  }
  for (const [unit, aliases] of [...TEMPERATURES, ...REM]) add(unit, aliases);
  exact = exactMap;
  loose = looseMap;
}

/** The unit an alias names ("inches", "°F", "Mb"), if any. */
export function findUnit(text: string, remBase = 16): UnitDef | undefined {
  if (!exact) index();
  const key = text.replace(/\s+/g, " ");
  const unit = exact!.get(key) ?? loose!.get(key.toLowerCase());
  return unit?.rem ? { ...unit, factor: remBase } : unit;
}

export const sameDims = (a: Dims, b: Dims) =>
  (Object.keys({ ...a, ...b }) as Dim[]).every(
    (k) => (a[k] ?? 0) === (b[k] ?? 0),
  );
