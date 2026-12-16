// Shared DOM helpers for the palette UI.

import { matchRanges } from "../background/ranking";
import { keyLabels } from "./keys";

export const hostname = (url: string | undefined): string => {
  try {
    return new URL(url ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string | null,
  text?: string | null,
): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export const keysEl = (spec: string) => {
  const wrap = el("span", "keys");
  if (spec) keyLabels(spec).forEach((k) => wrap.append(el("kbd", null, k)));
  return wrap;
};

// The title with the letters the query matched in bold.
export const marked = (text: string, words: string[]): (string | Node)[] => {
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
};

export const bindListbox = (
  input: HTMLInputElement,
  list: HTMLUListElement,
  id: string,
) => {
  list.id = id;
  list.setAttribute("role", "listbox");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-controls", id);
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "true");
};

export const syncActiveOption = (
  input: HTMLInputElement,
  list: HTMLUListElement,
  index: number,
) => {
  const id = list.children[index]?.id;
  if (id) input.setAttribute("aria-activedescendant", id);
  else input.removeAttribute("aria-activedescendant");
};
