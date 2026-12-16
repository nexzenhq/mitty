// Weather queries for the forecast card: "dhaka weather", "weather in
// london", "tokyo temp", or just "weather" for where your clock says you are.

const WORD = "(?:weather|forecast|temp|temperature)";
const BARE = new RegExp(`^${WORD}$`, "i");
const QUERY = new RegExp(
  `^(?:${WORD}(?: (?:in|at|for))? (.+)|(.+?) ${WORD})$`,
  "i",
);

let cachedLocalCity: string | undefined;

/** The place a weather query asks about, or null. */
export const weatherPlace = (q: string): string | null => {
  const text = q.trim().replace(/\s+/g, " ");
  if (BARE.test(text)) {
    // Your time zone names a nearby city, e.g. Asia/Dhaka.
    if (cachedLocalCity === undefined) {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      cachedLocalCity = zone
        .slice(zone.lastIndexOf("/") + 1)
        .replaceAll("_", " ");
    }
    return cachedLocalCity;
  }
  const m = QUERY.exec(text);
  const place = (m?.[1] ?? m?.[2])?.trim();
  return place && place.length >= 2 ? place : null;
};

// Countries that use Fahrenheit.
const FAHRENHEIT = new Set(["US", "LR", "MM", "BS", "KY", "PW", "FM", "MH"]);

let cachedAutoUnit: "c" | "f" | undefined;

export const weatherUnit = (setting: "auto" | "c" | "f"): "c" | "f" => {
  if (setting !== "auto") return setting;
  if (cachedAutoUnit) return cachedAutoUnit;
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    cachedAutoUnit = region && FAHRENHEIT.has(region) ? "f" : "c";
  } catch {
    cachedAutoUnit = "c";
  }
  return cachedAutoUnit;
};

/** Icon and words for a WMO weather code. */
export const describe = (
  code: number,
  day = true,
): [icon: string, text: string] => {
  if (code === 0) return [day ? "☀️" : "🌙", "Clear"];
  if (code === 1) return [day ? "🌤️" : "🌙", "Mainly Clear"];
  if (code === 2) return [day ? "⛅" : "☁️", "Partly Cloudy"];
  if (code === 3) return ["☁️", "Overcast"];
  if (code === 45 || code === 48) return ["🌫️", "Fog"];
  if (code >= 51 && code <= 55) return ["🌦️", "Drizzle"];
  if (code === 56 || code === 57) return ["🌧️", "Freezing Drizzle"];
  if (code >= 61 && code <= 65)
    return ["🌧️", code === 65 ? "Heavy Rain" : "Rain"];
  if (code === 66 || code === 67) return ["🌧️", "Freezing Rain"];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return ["🌨️", "Snow"];
  if (code >= 80 && code <= 82) return ["🌦️", "Rain Showers"];
  if (code === 95) return ["⛈️", "Thunderstorm"];
  if (code === 96 || code === 99) return ["⛈️", "Thunderstorm with Hail"];
  return ["🌡️", "Unknown"];
};
