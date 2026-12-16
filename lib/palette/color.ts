// Color conversion for the calculator: "#ff8800", "#f80 to rgb",
// "rgb(255 136 0) to hsl", "hsl(32, 100%, 50%) to hex".

import type { Calc } from "./calc";

type Format = "hex" | "rgb" | "hsl";
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NUM = String.raw`(-?[\d.]+)`;
const SEP = String.raw`\s*[,\s]\s*`;
const ALPHA = String.raw`(?:\s*[,/]\s*([\d.]+%?))?`;
const RGB = new RegExp(
  String.raw`^rgba?\(\s*${NUM}${SEP}${NUM}${SEP}${NUM}${ALPHA}\s*\)$`,
  "i",
);
const HSL = new RegExp(
  String.raw`^hsla?\(\s*${NUM}(?:deg)?${SEP}${NUM}%?${SEP}${NUM}%?${ALPHA}\s*\)$`,
  "i",
);

const alpha = (text: string | undefined) =>
  text === undefined
    ? 1
    : text.endsWith("%")
      ? parseFloat(text) / 100
      : parseFloat(text);

const fromHsl = (h: number, s: number, l: number) => {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
  return { r: f(0), g: f(8), b: f(4) };
};

const parse = (text: string): [Rgba, Format] | null => {
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(text);
  if (hex) {
    let h = hex[1]!;
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [
      { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 },
      "hex",
    ];
  }
  const rgb = RGB.exec(text);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number);
    if ([r, g, b].some((v) => !(v! >= 0 && v! <= 255))) return null;
    return [{ r: r!, g: g!, b: b!, a: alpha(rgb[4]) }, "rgb"];
  }
  const hsl = HSL.exec(text);
  if (hsl) {
    const [h, s, l] = [hsl[1], hsl[2], hsl[3]].map(Number);
    if (!(s! >= 0 && s! <= 100 && l! >= 0 && l! <= 100)) return null;
    return [{ ...fromHsl(h!, s! / 100, l! / 100), a: alpha(hsl[4]) }, "hsl"];
  }
  return null;
};

const toHsl = ({ r, g, b }: Rgba) => {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  let h = 0;
  if (d) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s: s * 100, l: l * 100 };
};

const round = (n: number) => Math.round(n * 10) / 10;

const format = (c: Rgba, to: Format) => {
  const a = c.a < 1 ? round(c.a * 100) / 100 : undefined;
  if (to === "hex") {
    const parts = [c.r, c.g, c.b, ...(a === undefined ? [] : [c.a * 255])];
    return (
      "#" +
      parts.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")
    );
  }
  if (to === "rgb") {
    const rgb = [c.r, c.g, c.b].map(Math.round).join(", ");
    return a === undefined ? `rgb(${rgb})` : `rgba(${rgb}, ${a})`;
  }
  const { h, s, l } = toHsl(c);
  const hsl = `${round(h)}, ${round(s)}%, ${round(l)}%`;
  return a === undefined ? `hsl(${hsl})` : `hsla(${hsl}, ${a})`;
};

const NAMES: Record<Format, string> = { hex: "HEX", rgb: "RGB", hsl: "HSL" };

/** A color, converted to the target format, or to hex (from hex, to RGB). */
export const colorQuery = (q: string): (Calc & { swatch: string }) | null => {
  const trimmed = q.trim();
  const c = trimmed[0];
  if (c !== "#" && c !== "r" && c !== "R" && c !== "h" && c !== "H")
    return null;
  const m = /^(.+?)(?:\s+(?:to|in|as)\s+(hex|rgba?|hsla?))?$/i.exec(trimmed);
  if (!m) return null;
  const parsed = parse(m[1]!.trim());
  if (!parsed) return null;
  const [color, from] = parsed;
  const to = (m[2]?.toLowerCase().slice(0, 3) ??
    (from === "hex" ? "rgb" : "hex")) as Format;
  return {
    parts: [{ text: m[1]!.trim() }],
    answer: format(color, to),
    label: NAMES[from],
    words: NAMES[to],
    swatch: format(color, "rgb"),
  };
};
