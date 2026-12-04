// Injected into pages (toggle) and loaded by panel.html (fallback window).
(() => {
  if (window.__mittyPanel) {
    window.__mittyPanel.toggle();
    return;
  }

  const IS_WINDOW = location.pathname.endsWith("/panel.html");
  const KIND_LABEL = {
    tab: "Switch to Tab",
    bookmark: "Bookmark",
    history: "",
    top: "",
    url: "Open",
    search: "Search",
    bang: "Search",
    bangHint: "Complete",
  };

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .scrim {
      --bg: rgba(18,18,20,.78); --fg: #f2f2f2; --muted: #a3a3a3;
      --line: rgba(255,255,255,.12); --hover: rgba(255,255,255,.09); --hover-soft: rgba(255,255,255,.045);
      --chip: rgba(255,255,255,.12); --menu: rgba(34,34,38,.72);
      --kbd-line: rgba(255,255,255,.32);
      --pill-fg: rgba(255,255,255,.78);
      position: fixed; inset: 0; z-index: 2147483647;
      display: flex; justify-content: center; align-items: flex-start;
      padding-top: ${IS_WINDOW ? "0" : "18vh"};
      background: ${IS_WINDOW ? "transparent" : "rgba(0,0,0,.08)"};
      font: 15px/1.3 -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif;
      animation: fade .12s ease-out;
    }
    @media (prefers-color-scheme: light) {
      .scrim {
        --bg: rgba(250,250,250,.66); --fg: #1a1a1a; --muted: #6b6b6b;
        --line: rgba(0,0,0,.08); --hover: rgba(0,0,0,.05); --hover-soft: rgba(0,0,0,.025); --chip: rgba(0,0,0,.08);
        --menu: rgba(244,244,246,.86);
        --kbd-line: rgba(0,0,0,.16);
        --pill-fg: rgba(0,0,0,.62);
      }
    }
    .panel {
      position: relative;
      width: ${IS_WINDOW ? "100vw" : "min(800px, calc(100vw - 32px))"};
      ${IS_WINDOW ? "border: none !important;" : ""}
      background: ${IS_WINDOW ? "#1e1e20" : "var(--bg)"}; color: var(--fg);
      backdrop-filter: blur(40px) saturate(180%);
      -webkit-backdrop-filter: blur(40px) saturate(180%);
      border: 1px solid var(--line);
      box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 0 0 1px rgba(0,0,0,.5), 0 2px 6px rgba(0,0,0,.2), 0 10px 28px rgba(0,0,0,.25), 0 24px 60px rgba(0,0,0,.25);
      border-radius: ${IS_WINDOW ? "0" : "20px"};
      animation: pop .14s cubic-bezier(.2,.9,.3,1.2);
    }
    /* Raycast: no divider; the list scrolls up under the search bar. */
    .bar {
      position: absolute; top: 0; left: 0; right: 0; z-index: 1;
      height: 66px; padding: 0 20px;
      display: flex; align-items: center; gap: 12px;
    }
    .bar svg { flex: none; color: var(--muted); }
    input {
      all: unset; flex: 1; font-size: 21px; color: var(--fg);
      caret-color: var(--fg);
    }
    input::placeholder { color: var(--muted); }
    ul { list-style: none; margin: 0; padding: 7px; max-height: 480px; overflow-y: auto; }
    /* Raycast-style scroll list: edges fade out (skiper87 scroll-fade),
       and the footer floats over the bottom fade. --ft/--fb set from JS. */
    ul.results {
      --ft: 0px; --fb: 0px;
      max-height: 586px;
      padding-top: 70px; padding-bottom: 60px; scroll-padding: 74px 0 60px;
      -webkit-mask-image: linear-gradient(to bottom, transparent 0, rgba(0,0,0,.12) calc(var(--ft) * .55), #000 var(--ft), #000 calc(100% - var(--fb)), rgba(0,0,0,.45) calc(100% - var(--fb) * .45), transparent 100%);
      mask-image: linear-gradient(to bottom, transparent 0, rgba(0,0,0,.12) calc(var(--ft) * .55), #000 var(--ft), #000 calc(100% - var(--fb)), rgba(0,0,0,.45) calc(100% - var(--fb) * .45), transparent 100%);
      scrollbar-width: thin; scrollbar-color: var(--chip) transparent;
      overscroll-behavior: contain;
    }
    li {
      display: flex; align-items: center; gap: 12px;
      padding: 12px 13px; border-radius: 12px; cursor: pointer; font-size: 16px;
    }
    li.on { background: var(--hover); }
    /* Hover is a softer highlight; it never moves the selection (Raycast). */
    ul.results li:hover:not(.on) { background: var(--hover-soft); }
    .foot .hint.off { opacity: .45; cursor: default; }
    .ico {
      width: 18px; height: 18px; flex: none; border-radius: 4px;
      display: grid; place-items: center; font-size: 11px; font-weight: 600;
      background: var(--chip); color: var(--fg); overflow: hidden;
    }
    .ico img { width: 18px; height: 18px; display: block; }
    .txt { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { color: var(--muted); }
    .tag {
      flex: none; display: flex; align-items: center; gap: 8px;
      color: var(--muted); font-size: 13px; opacity: 0;
    }
    li.on .tag, li[data-kind="tab"] .tag { opacity: 1; }
    .arrow {
      width: 18px; height: 18px; border-radius: 4px; background: var(--chip);
      display: grid; place-items: center; font-size: 11px;
    }

    /* Action hints float straight on the bottom fade; outlined keycaps. */
    .foot {
      position: absolute; right: 20px; bottom: 10px;
      display: flex; align-items: center; gap: 20px; height: 40px;
      font-size: 13px; color: var(--pill-fg);
    }
    .foot .hint { display: flex; align-items: center; gap: 8px; cursor: pointer; }
    .foot .keys { gap: 3px; }
    .foot kbd {
      min-width: 20px; height: 20px; padding: 0 4px; border-radius: 6px;
      background: transparent; border: 1px solid var(--kbd-line);
      color: var(--pill-fg); font-size: 11px;
    }
    .foot .primary { color: var(--fg); font-weight: 500; }
    .foot .with-ico { display: flex; align-items: center; gap: 6px; }
    .foot .with-ico svg { display: block; }
    .keys { display: flex; gap: 4px; }
    kbd {
      min-width: 22px; height: 22px; padding: 0 5px;
      display: grid; place-items: center;
      border: 1px solid var(--line); border-radius: 6px;
      background: var(--chip); color: var(--muted);
      font: 500 12px/1 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
    }

    .menu {
      position: fixed; width: 300px; z-index: 1;
      font-size: 13.5px;
      display: flex; flex-direction: column;
      background: var(--menu); color: var(--fg);
      backdrop-filter: blur(40px) saturate(180%);
      -webkit-backdrop-filter: blur(40px) saturate(180%);
      border: 1px solid var(--line); border-radius: 16px;
      box-shadow: 0 0 0 1px rgba(0,0,0,.4), 0 12px 32px rgba(0,0,0,.45), 0 30px 80px rgba(0,0,0,.5);
      overflow: hidden; animation: pop .12s ease-out;
    }
    .menu .title {
      padding: 10px 14px 4px; font-size: 12px; color: var(--muted);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .menu ul { flex: 1 1 auto; min-height: 0; max-height: 320px; padding: 4px 6px 6px; }
    .menu li { padding: 6px 9px; border-radius: 9px; gap: 9px; font-size: 13.5px; }
    .menu kbd { min-width: 19px; height: 19px; font-size: 11px; border-radius: 5px; }
    .menu li + li { margin-top: 1px; }
    .menu .glyph { width: 18px; flex: none; text-align: center; color: var(--muted); }
    .menu .empty { padding: 10px 16px; color: var(--muted); font-size: 13px; }
    .menu .search { border-top: 1px solid var(--line); padding: 9px 14px; }
    .menu .search input { font-size: 13px; width: 100%; }

    @keyframes fade { from { opacity: 0 } }
    @keyframes pop { from { opacity: 0; transform: translateY(-6px) scale(.985) } }
  `;

  const SEARCH_SVG =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  const MITTY_SVG =
    '<svg width="22" height="22" viewBox="0 0 54 54" fill="none" aria-hidden="true">' +
    '<path d="M12.6372 1.30273C15.1121 0.14659 17.6299 -0.249614 20.3452 0.0908203C21.7671 0.269129 23.7225 0.843448 24.8677 1.41895C27.6702 2.82754 30.3827 5.60958 31.5239 8.24512L31.8853 9.08008L32.9575 9.08301C38.3761 9.09623 43.5486 11.1808 47.4722 14.9316C50.7944 18.1079 52.9027 22.0359 53.7095 26.5527C54.1178 28.8389 54.0904 33.8689 53.6567 36.2402C52.8041 40.9024 50.9046 44.5063 47.6851 47.5703C44.1112 50.9712 39.25 53.0451 32.7241 53.9531C30.9864 54.1947 25.8296 54.1959 24.0288 53.9551C20.2932 53.4553 17.2647 52.5554 14.189 51.0312C9.16292 48.5404 5.52559 44.9889 3.15088 40.2529C1.55394 37.0681 0.938387 34.3023 0.747559 29.4512C0.427636 21.3105 2.49531 12.5943 5.99463 7.33105C8.02316 4.27994 9.89019 2.5858 12.6372 1.30273Z" fill="#FF9D52"/>' +
    '<rect x="19.1738" y="18.5449" width="7.16999" height="16.9334" rx="3.58499" fill="white"/>' +
    '<rect x="37.1753" y="18.5449" width="7.16999" height="16.9334" rx="3.58499" fill="white"/>' +
    "</svg>";

  const GOOGLE_SVG =
    '<svg width="15" height="15" viewBox="0 0 48 48" aria-hidden="true">' +
    '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>' +
    '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>' +
    '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>' +
    '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>' +
    "</svg>";

  // Shortcut spec: "shift+meta+c", "enter", "ctrl+x" ...
  const GLYPH = {
    meta: "⌘",
    shift: "⇧",
    alt: "⌥",
    ctrl: "⌃",
    enter: "↵",
    tab: "⇥",
  };
  const keyLabels = (spec) =>
    spec.split("+").map((k) => GLYPH[k] || k.toUpperCase());
  const keyMatches = (spec, e) => {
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

  function actionsFor(item) {
    if (!item) return [];
    if (item.kind === "bangHint") {
      return [
        { id: "complete", title: "Complete Bang", glyph: "⇥", keys: "enter" },
      ];
    }
    if (item.kind === "command") {
      const list = [
        { id: "open", title: "Run Command", glyph: "▶", keys: "enter" },
      ];
      if (item.id?.startsWith("ext:")) {
        list.push({
          id: "ext-details",
          title: "Open Extension Details",
          glyph: "⧉",
          keys: "meta+i",
        });
      }
      return list;
    }
    if (item.kind === "search") {
      return [
        { id: "open", title: "Search in New Tab", glyph: "⌕", keys: "enter" },
        {
          id: "open-current",
          title: "Search in Current Tab",
          glyph: "↪",
          keys: "shift+enter",
        },
        {
          id: "open-window",
          title: "Search in New Window",
          glyph: "▢",
          keys: "shift+meta+enter",
        },
        {
          id: "copy",
          title: "Copy Text",
          glyph: "⎘",
          keys: "shift+meta+c",
          text: item.title,
        },
      ];
    }

    const list = [];
    if (item.kind === "tab") {
      list.push({
        id: "open",
        title: "Switch to Tab",
        glyph: "⇥",
        keys: "enter",
      });
    } else {
      list.push(
        { id: "open", title: "Open in New Tab", glyph: "↗", keys: "enter" },
        {
          id: "open-current",
          title: "Open in Current Tab",
          glyph: "↪",
          keys: "shift+enter",
        },
      );
    }
    list.push(
      {
        id: "open-window",
        title: "Open in New Window",
        glyph: "▢",
        keys: "shift+meta+enter",
      },
      {
        id: "open-incognito",
        title: "Open in Incognito Window",
        glyph: "◒",
        keys: "alt+meta+enter",
      },
      {
        id: "copy",
        title: "Copy URL",
        glyph: "⎘",
        keys: "shift+meta+c",
        text: item.url,
      },
      {
        id: "copy",
        title: "Copy as Markdown Link",
        glyph: "↕",
        keys: "alt+shift+meta+c",
        text: `[${item.title || item.url}](${item.url})`,
      },
      {
        id: "bookmark",
        title: "Add or Remove Bookmark",
        glyph: "☆",
        keys: "meta+d",
      },
    );
    if (item.kind === "tab") {
      list.push(
        {
          id: "pin",
          title: "Pin or Unpin Tab",
          glyph: "⌖",
          keys: "shift+meta+p",
        },
        {
          id: "mute",
          title: "Mute or Unmute Tab",
          glyph: "♪",
          keys: "shift+meta+m",
        },
        {
          id: "duplicate",
          title: "Duplicate Tab",
          glyph: "❐",
          keys: "shift+meta+d",
        },
        { id: "reload", title: "Reload Tab", glyph: "⟳", keys: "shift+meta+r" },
        {
          id: "move-window",
          title: "Move Tab to New Window",
          glyph: "⤤",
          keys: "",
        },
        {
          id: "close-tab",
          title: "Close Tab",
          glyph: "✕",
          keys: "ctrl+x",
          stay: true,
        },
      );
    }
    if (item.kind === "history") {
      list.push({
        id: "remove-history",
        title: "Remove from History",
        glyph: "✕",
        keys: "ctrl+x",
        stay: true,
      });
    }
    return list;
  }

  let host = null;
  let input = null;
  let list = null;
  let foot = null;
  let panel = null;
  let items = [];
  let sel = 0;
  let seq = 0;
  let busy = false; // a query is in flight
  let again = false; // input changed while busy
  let prevFocus = null;
  let menu = null; // { el, input, list, actions, shown, sel, item }

  function hostname(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function keysEl(spec) {
    const wrap = el("span", "keys");
    if (spec) keyLabels(spec).forEach((k) => wrap.append(el("kbd", null, k)));
    return wrap;
  }

  function render() {
    list.replaceChildren();
    items.forEach((item, i) => {
      const li = el("li", i === sel ? "on" : "");
      li.dataset.kind = item.kind;

      const ico = el("span", "ico");
      if (item.glyph) ico.textContent = item.glyph;
      else if (item.kind === "search")
        ico.innerHTML = SEARCH_SVG.replace(/18/g, "13");
      else if (item.icon) {
        const img = document.createElement("img");
        img.src = item.icon;
        img.onerror = () =>
          ico.replaceChildren((hostname(item.url)[0] || "?").toUpperCase());
        ico.append(img);
      } else {
        ico.textContent = (hostname(item.url)[0] || "?").toUpperCase();
      }

      const txt = el("span", "txt");
      if (item.kind === "search") {
        txt.append(
          item.title,
          el("span", "sub", item.suggest ? "  Suggestion" : "  Search"),
        );
      } else {
        txt.append(item.title || item.url);
        const h = item.sub || hostname(item.url);
        if (h && item.kind !== "url") txt.append(el("span", "sub", ` · ${h}`));
      }

      const tag = el("span", "tag", item.label || KIND_LABEL[item.kind] || "");
      tag.append(el("span", "arrow", "→"));

      li.append(ico, txt, tag);
      li.addEventListener("click", () => {
        if (menu) return closeMenu();
        sel = i;
        runAction(item, actionsFor(item)[0]);
      });
      list.append(li);
    });
    renderFoot();
    requestAnimationFrame(updateFade);
  }

  function renderFoot() {
    foot.replaceChildren();
    const item = items[sel];
    const primary = actionsFor(item)[0];
    if (primary) {
      const p = el("span", "hint");
      p.append(el("span", "primary", primary.title), keysEl("enter"));
      p.addEventListener("click", () => runAction(item, primary));
      foot.append(p);
    }
    // Always shown; dimmed until there's text to search.
    {
      const g = el("span", input.value.trim() ? "hint" : "hint off");
      const label = el("span", "with-ico", "Search");
      label.insertAdjacentHTML("beforeend", GOOGLE_SVG);
      g.title = "Search Google";
      g.append(label, keysEl("meta+enter"));
      g.addEventListener(
        "click",
        () =>
          input.value.trim() &&
          runAction(
            { kind: "search", title: input.value.trim() },
            { id: "open" },
          ),
      );
      foot.append(g);
    }
    const a = el("span", "hint");
    a.append(el("span", null, "Actions"), keysEl("meta+k"));
    a.addEventListener("click", toggleMenu);
    foot.append(a);
  }

  // Fade grows with distance from each edge. Top covers the search bar
  // (66px) plus a 44px ramp once you scroll; bottom reaches 150px.
  function updateFade() {
    const max = list.scrollHeight - list.clientHeight;
    const top = list.scrollTop;
    const ramp = (dist, size) => Math.min(Math.max(dist, 0), size);
    list.style.setProperty("--ft", `${ramp(top * 3, 110)}px`);
    list.style.setProperty(
      "--fb",
      `${max > 1 ? ramp((max - top) * 2, 150) : 0}px`,
    );
  }

  function paintSel() {
    [...list.children].forEach((li, i) => li.classList.toggle("on", i === sel));
    list.children[sel]?.scrollIntoView({ block: "nearest" });
    renderFoot();
  }

  // One query in flight at a time: keystrokes during it collapse into a
  // single follow-up instead of queueing a search each.
  async function refresh() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    const id = ++seq;
    const q = input.value;
    // Local results render at once; Google suggestions merge in after.
    const suggestions = chrome.runtime.sendMessage({ type: "suggest", q });
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: "query", q });
    } finally {
      busy = false;
      if (again) {
        again = false;
        refresh();
      }
    }
    if (id !== seq || !host) return;
    items = res || [];
    sel = Math.min(sel, Math.max(items.length - 1, 0));
    if (q !== lastQuery) sel = 0;
    lastQuery = q;
    render();
    if (IS_WINDOW) fitWindow();

    const extra = await suggestions.catch(() => []);
    if (id !== seq || !host || !extra?.length) return;
    mergeSuggestions(extra);
  }

  const rowKey = (item) => `${item?.kind}|${item?.url || item?.title}`;

  // Suggestions go after your own results, before commands, so rows
  // above them don't move. The selected row stays selected.
  function mergeSuggestions(list) {
    const have = new Set(
      items
        .filter((i) => i.kind === "search")
        .map((i) => i.title.toLowerCase()),
    );
    const rows = list
      .filter((t) => !have.has(t.toLowerCase()))
      .map((t) => ({ kind: "search", title: t, suggest: true }));
    if (!rows.length) return;
    const keep = rowKey(items[sel]);
    let at = items.findIndex((i) => i.kind === "command");
    if (at < 0) at = items.length;
    items = [...items.slice(0, at), ...rows, ...items.slice(at)];
    sel = Math.max(
      items.findIndex((i) => rowKey(i) === keep),
      0,
    );
    render();
    if (IS_WINDOW) fitWindow();
  }
  let lastQuery = "";

  function fitWindow() {
    requestAnimationFrame(() => {
      const chromeH = window.outerHeight - window.innerHeight;
      const h = Math.ceil(panel.offsetHeight);
      chrome.runtime.sendMessage({ type: "resize", height: h + chromeH });
    });
  }

  // ---- Cmd+K action menu ----

  function toggleMenu() {
    if (menu) closeMenu();
    else openMenu();
  }

  function openMenu() {
    const item = items[sel];
    const actions = actionsFor(item);
    if (!actions.length) return;

    const box = el("div", "menu");
    const title = el("div", "title", item.title || item.url || "");
    const ul = el("ul");
    const search = el("div", "search");
    const mInput = el("input");
    mInput.placeholder = "Search for actions...";
    mInput.spellcheck = false;
    search.append(mInput);
    box.append(title, ul, search);
    box.addEventListener("mousedown", (e) => e.stopPropagation());
    // Mount beside the panel, not inside it: a blurred element nested in
    // another blurred element only blurs its parent, not the page.
    panel.parentNode.append(box);
    const r = panel.getBoundingClientRect();
    box.style.left = `${r.right - 300 - 10}px`;
    box.style.bottom = `${window.innerHeight - r.bottom + 58}px`;
    // Keep the menu inside the panel, even when there are few results.
    box.style.maxHeight = `${Math.max(panel.clientHeight - 58, 180)}px`;

    menu = {
      el: box,
      input: mInput,
      list: ul,
      actions,
      shown: actions,
      sel: 0,
      item,
    };
    mInput.addEventListener("input", () => {
      const q = mInput.value.toLowerCase().trim();
      menu.shown = menu.actions.filter((a) =>
        a.title.toLowerCase().includes(q),
      );
      menu.sel = 0;
      renderMenu();
    });
    renderMenu();
    mInput.focus();
  }

  function renderMenu() {
    menu.list.replaceChildren();
    if (!menu.shown.length) {
      menu.list.append(el("div", "empty", "No matching actions"));
      return;
    }
    menu.shown.forEach((a, i) => {
      const li = el("li", i === menu.sel ? "on" : "");
      li.append(
        el("span", "glyph", a.glyph),
        el("span", "txt", a.title),
        keysEl(a.keys),
      );
      li.addEventListener("mousemove", () => {
        if (menu.sel !== i) {
          menu.sel = i;
          paintMenu();
        }
      });
      li.addEventListener("click", () => runAction(menu.item, a));
      menu.list.append(li);
    });
  }

  function paintMenu() {
    [...menu.list.children].forEach((li, i) =>
      li.classList.toggle("on", i === menu.sel),
    );
    menu.list.children[menu.sel]?.scrollIntoView({ block: "nearest" });
  }

  function closeMenu() {
    if (!menu) return;
    menu.el.remove();
    menu = null;
    input?.focus();
  }

  // ---- running actions ----

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {}
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.documentElement.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  async function runAction(item, action) {
    if (!item || !action) return;
    if (action.id === "complete") {
      completeBang(item);
      return;
    }
    if (action.id === "copy") {
      await copy(action.text || "");
      close();
      return;
    }
    if (action.stay) {
      await chrome.runtime.sendMessage({
        type: "act",
        item,
        action: action.id,
      });
      closeMenu();
      refresh();
      return;
    }
    close({ silent: true });
    await chrome.runtime.sendMessage({ type: "act", item, action: action.id });
    // Fallback window: close it if the action didn't already.
    if (IS_WINDOW) chrome.runtime.sendMessage({ type: "close" });
  }

  // Swap the trailing "!y" for the chosen "!yt ", Raycast-style.
  function completeBang(item) {
    closeMenu();
    input.value = input.value.replace(/!\S*$/, item.complete);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    refresh();
  }

  // Any action shortcut works whether or not the menu is open.
  function shortcutFor(e) {
    const item = menu ? menu.item : items[sel];
    const action = actionsFor(item).find(
      (a) => a.keys && keyMatches(a.keys, e),
    );
    return action ? [item, action] : null;
  }

  function onKey(e) {
    if (!host) return;
    e.stopPropagation();

    // Cmd+Enter: always search the typed text, whatever row is selected.
    if (e.metaKey && !e.shiftKey && !e.altKey && e.key === "Enter") {
      e.preventDefault();
      const q = input.value.trim();
      if (q) runAction({ kind: "search", title: q }, { id: "open" });
      return;
    }

    if (e.metaKey && !e.shiftKey && !e.altKey && e.code === "KeyK") {
      e.preventDefault();
      toggleMenu();
      return;
    }

    // Tab completes the selected bang hint, or the first one shown.
    if (
      !menu &&
      e.key === "Tab" &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.ctrlKey
    ) {
      e.preventDefault();
      const hint =
        items[sel]?.kind === "bangHint"
          ? items[sel]
          : items.find((i) => i.kind === "bangHint");
      if (hint) completeBang(hint);
      return;
    }

    if (menu) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
      } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
        e.preventDefault();
        menu.sel = Math.min(menu.sel + 1, menu.shown.length - 1);
        paintMenu();
      } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
        e.preventDefault();
        menu.sel = Math.max(menu.sel - 1, 0);
        paintMenu();
      } else if (e.key === "Enter" && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        runAction(menu.item, menu.shown[menu.sel]);
      } else {
        const hit = shortcutFor(e);
        if (hit) {
          e.preventDefault();
          runAction(...hit);
        }
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault();
      sel = Math.min(sel + 1, items.length - 1);
      paintSel();
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault();
      sel = Math.max(sel - 1, 0);
      paintSel();
    } else {
      const hit = shortcutFor(e);
      if (hit) {
        e.preventDefault();
        runAction(...hit);
      }
    }
  }

  // Let the results list (or action menu) scroll natively; swallow
  // everything else, including scrolls that would chain past its ends.
  function blockPageScroll(e) {
    const path = e.composedPath();
    const scroller = [menu?.list, list].find((el) => el && path.includes(el));
    if (scroller && e.type === "wheel") {
      const max = scroller.scrollHeight - scroller.clientHeight;
      const up = e.deltaY < 0 && scroller.scrollTop > 0;
      const down = e.deltaY > 0 && scroller.scrollTop < max - 1;
      if (up || down) return;
    } else if (scroller) {
      return; // touch: overscroll-behavior stops the chain
    }
    e.preventDefault();
  }

  function open() {
    if (host) return;
    prevFocus = document.activeElement;
    host = document.createElement("mitty-panel");
    const root = host.attachShadow({ mode: "open" });
    const style = el("style", null, CSS);
    const scrim = el("div", "scrim");
    panel = el("div", "panel");
    const bar = el("div", "bar");
    bar.innerHTML = MITTY_SVG;
    input = el("input");
    input.placeholder = "Search, enter address, !bang, or > for commands";
    input.spellcheck = false;
    input.autocomplete = "off";
    list = el("ul", "results");
    list.addEventListener("scroll", updateFade, { passive: true });
    foot = el("div", "foot");
    bar.append(input);
    panel.append(bar, list, foot);
    scrim.append(panel);
    root.append(style, scrim);

    // Scroll lock: the page behind never scrolls while the panel is open.
    scrim.addEventListener("wheel", blockPageScroll, { passive: false });
    scrim.addEventListener("touchmove", blockPageScroll, { passive: false });
    scrim.addEventListener("mousedown", (e) => {
      if (e.target === scrim) close();
      else if (menu && !menu.el.contains(e.target)) closeMenu();
    });
    // No debounce: a query takes ~10ms, and refresh() never runs two at
    // once, so keystrokes during one collapse into a single follow-up.
    input.addEventListener("input", refresh);
    root.addEventListener("keydown", onKey);
    root.addEventListener("keyup", (e) => e.stopPropagation());
    root.addEventListener("keypress", (e) => e.stopPropagation());

    (document.body || document.documentElement).append(host);
    requestAnimationFrame(() => input.focus());
    refresh();
  }

  function close({ silent = false } = {}) {
    if (!host) return;
    host.remove();
    host = null;
    menu = null;
    lastQuery = "";
    sel = 0;
    if (IS_WINDOW) {
      if (silent) return;
      chrome.runtime.sendMessage({ type: "close" });
      return;
    }
    prevFocus?.focus?.();
  }

  // Switching away from the tab dismisses the panel, like losing focus.
  if (!IS_WINDOW) {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) close();
    });
  }

  window.__mittyPanel = { open, toggle: () => (host ? close() : open()) };
  open();
})();
