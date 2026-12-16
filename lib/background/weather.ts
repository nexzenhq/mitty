// Weather for the calculator's forecast card, from Open-Meteo (free, no
// key). Only the place name typed goes out, to geocode it.

import type { Weather } from "../types";

const GEO =
  "https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=";
const FORECAST = "https://api.open-meteo.com/v1/forecast";
const FRESH = 10 * 60_000;

interface Place {
  name: string;
  lat: number;
  lon: number;
}

const places = new Map<string, Place | null>();
const forecasts = new Map<string, { at: number; data: Weather }>();

const getJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url, {
    credentials: "omit",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

const geocode = async (query: string): Promise<Place | null> => {
  const key = query.toLowerCase();
  if (places.has(key)) return places.get(key)!;
  const body = (await getJson(GEO + encodeURIComponent(query))) as {
    results?: {
      name: string;
      country?: string;
      latitude: number;
      longitude: number;
    }[];
  };
  const hit = body.results?.[0];
  const place = hit
    ? {
        name: [hit.name, hit.country].filter(Boolean).join(", "),
        lat: hit.latitude,
        lon: hit.longitude,
      }
    : null;
  places.set(key, place);
  return place;
};

interface Forecast {
  current: {
    time: string;
    temperature_2m: number;
    weather_code: number;
    is_day: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    weather_code: number[];
    is_day: number[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

/** Now, the next seven hours and seven days, in the place's own time. */
export const weather = async (
  query: string,
  unit: "c" | "f",
): Promise<Weather | null> => {
  const place = await geocode(query);
  if (!place) return null;
  const key = `${place.lat},${place.lon},${unit}`;
  const cached = forecasts.get(key);
  if (cached && Date.now() - cached.at < FRESH) return cached.data;

  const params = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    current: "temperature_2m,weather_code,is_day",
    hourly: "temperature_2m,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    timezone: "auto",
    forecast_days: "7",
    temperature_unit: unit === "f" ? "fahrenheit" : "celsius",
  });
  const f = (await getJson(`${FORECAST}?${params}`)) as Forecast;
  // Hourly times are local "YYYY-MM-DDTHH:00"; start after the current hour.
  const hour = f.current.time.slice(0, 13);
  const start = f.hourly.time.findIndex((t) => t.slice(0, 13) === hour) + 1;
  const round = Math.round;
  const data: Weather = {
    place: place.name,
    unit: unit === "f" ? "°F" : "°C",
    now: {
      temp: round(f.current.temperature_2m),
      code: f.current.weather_code,
      day: !!f.current.is_day,
    },
    high: round(f.daily.temperature_2m_max[0]!),
    low: round(f.daily.temperature_2m_min[0]!),
    hours: f.hourly.time.slice(start, start + 7).map((time, i) => ({
      label: time.slice(11, 16),
      temp: round(f.hourly.temperature_2m[start + i]!),
      code: f.hourly.weather_code[start + i]!,
      day: !!f.hourly.is_day[start + i],
    })),
    days: f.daily.time.map((time, i) => ({
      label: i
        ? new Date(`${time}T12:00`).toLocaleDateString("en-US", {
            weekday: "short",
          })
        : "Today",
      high: round(f.daily.temperature_2m_max[i]!),
      low: round(f.daily.temperature_2m_min[i]!),
      code: f.daily.weather_code[i]!,
    })),
  };
  forecasts.set(key, { at: Date.now(), data });
  return data;
};
