// Cmd+K action menu popover for the selected palette row.

import type { Item } from "../types";
import type { PaletteAction } from "./actions";
import { bindListbox, el, keysEl, syncActiveOption } from "./dom";

export interface ActionMenu {
  readonly el: HTMLDivElement;
  readonly input: HTMLInputElement;
  readonly list: HTMLUListElement;
  readonly item: Item | undefined;
  move(delta: 1 | -1): void;
  runSelected(): void;
  close(): void;
}

export const openActionMenu = (opts: {
  panel: HTMLDivElement;
  item: Item | undefined;
  actions: PaletteAction[];
  onRun: (item: Item | undefined, action: PaletteAction | undefined) => void;
}): ActionMenu | null => {
  const { panel, item, actions, onRun } = opts;
  if (!actions.length) return null;

  const box = el("div", "menu");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Actions");
  const title = el("div", "title", item?.title || item?.url || "");
  const ul = el("ul");
  ul.setAttribute("aria-label", "Actions");
  const search = el("div", "search");
  const mInput = el("input");
  bindListbox(mInput, ul, "actions");
  mInput.placeholder = "Search for actions...";
  mInput.setAttribute("aria-label", "Search for actions");
  mInput.spellcheck = false;
  search.append(mInput);
  box.append(title, ul, search);
  const handleMouseDown = (e: MouseEvent) => e.stopPropagation();
  box.addEventListener("mousedown", handleMouseDown);
  // Mount beside the panel, not inside it: a blurred element nested in
  // another blurred element only blurs its parent, not the page.
  panel.parentNode?.append(box);
  // Rects are in page pixels; the box is laid out in the palette's own
  // (zoom-compensated) pixels.
  const r = panel.getBoundingClientRect();
  const z = panel.currentCSSZoom;
  box.style.left = `${r.right / z - 300 - 10}px`;
  box.style.bottom = `${(window.innerHeight - r.bottom) / z + 58}px`;
  // Keep the menu inside the panel, even when there are few results.
  box.style.maxHeight = `${Math.max(panel.clientHeight - 58, 180)}px`;

  let shown = actions;
  let sel = 0;

  const paint = () => {
    if (!shown.length) return;
    syncActiveOption(mInput, ul, sel);
    [...ul.children].forEach((li, i) => {
      const selected = i === sel;
      li.classList.toggle("on", selected);
      li.setAttribute("aria-selected", String(selected));
    });
    ul.children[sel]?.scrollIntoView({ block: "nearest" });
  };

  const render = () => {
    ul.replaceChildren();
    if (!shown.length) {
      syncActiveOption(mInput, ul, sel);
      const empty = el("li", "empty", "No matching actions");
      empty.setAttribute("role", "option");
      empty.setAttribute("aria-disabled", "true");
      ul.append(empty);
      return;
    }
    shown.forEach((a, i) => {
      const li = el("li", i === sel ? "on" : "");
      li.id = `action-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === sel));
      li.append(
        el("span", "glyph", a.glyph),
        el("span", "txt", a.title),
        keysEl(a.keys),
      );
      const handleMouseMove = () => {
        if (sel !== i) {
          sel = i;
          paint();
        }
      };
      const handleClick = () => onRun(item, a);
      li.addEventListener("mousemove", handleMouseMove);
      li.addEventListener("click", handleClick);
      ul.append(li);
    });
    syncActiveOption(mInput, ul, sel);
  };

  const handleInput = () => {
    const q = mInput.value.toLowerCase().trim();
    shown = actions.filter((a) => a.title.toLowerCase().includes(q));
    sel = 0;
    render();
  };
  mInput.addEventListener("input", handleInput);

  render();
  mInput.focus();

  return {
    el: box,
    input: mInput,
    list: ul,
    item,
    move(delta) {
      sel = Math.max(0, Math.min(sel + delta, shown.length - 1));
      paint();
    },
    runSelected() {
      onRun(item, shown[sel]);
    },
    close() {
      box.remove();
    },
  };
};
