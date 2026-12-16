// Shortcut specs: "shift+meta+c", "enter", "ctrl+x" ...

const GLYPH: Record<string, string> = {
  meta: "⌘",
  shift: "⇧",
  alt: "⌥",
  ctrl: "⌃",
  enter: "↵",
  tab: "⇥",
};

export const keyLabels = (spec: string) =>
  spec.split("+").map((k) => GLYPH[k] || k.toUpperCase());

export const keyMatches = (spec: string, e: KeyboardEvent): boolean => {
  const parts = spec.split("+");
  const key = parts.pop();
  const want = new Set(parts);
  // e.code, not e.key: Option changes the typed character on macOS.
  const pressed = e.code.startsWith("Key")
    ? e.code.slice(3).toLowerCase()
    : e.key.toLowerCase();
  return (
    pressed === key &&
    e.metaKey === want.has("meta") &&
    e.shiftKey === want.has("shift") &&
    e.altKey === want.has("alt") &&
    e.ctrlKey === want.has("ctrl")
  );
};
