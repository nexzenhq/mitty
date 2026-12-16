// Deterministic synthetic dataset modeled after Mitty's real perf profile
// (~18.3k history URLs, ~8k vocabulary tokens, 136 bookmarks, ~13.5k bangs,
// and saturated learned usage: 500 items, 500 queries x 5 picks).

import { makeRng } from "./stats";

export interface SyntheticHistoryItem {
  id: string;
  url: string;
  title: string;
  visitCount: number;
  typedCount: number;
  lastVisitTime: number;
}

export interface SyntheticBookmark {
  title: string;
  url: string;
  folder: string[];
  dateAdded: number;
  dateLastUsed: number;
}

/** [trigger, name, domain, url, rank] matching lib/background/bangs.ts BangRow. */
export type SyntheticBangRow = [string, string, string, string, number];

export interface SyntheticUsageV2 {
  v: 2;
  keys: string[];
  items: [key: number, n: number, lastMin: number][];
  picks: [query: string, rows: [key: number, n: number, lastMin: number][]][];
}

export interface SyntheticDataset {
  now: number;
  history: SyntheticHistoryItem[];
  bookmarks: SyntheticBookmark[];
  bangs: SyntheticBangRow[];
  tabs: {
    id: number;
    windowId: number;
    title: string;
    url: string;
    lastAccessed: number;
    active: boolean;
  }[];
  extensions: {
    id: string;
    name: string;
    enabled: boolean;
    type: string;
  }[];
  saturatedUsage: SyntheticUsageV2;
}

const FIXED_NOW = 1_765_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const HOSTS = [
  "github.com",
  "stackoverflow.com",
  "developer.mozilla.org",
  "react.dev",
  "youtube.com",
  "npmjs.com",
  "news.ycombinator.com",
  "tailwindcss.com",
  "typescriptlang.org",
  "bun.sh",
  "vitejs.dev",
  "wxt.dev",
  "reddit.com",
  "en.wikipedia.org",
  "docs.rs",
  "playwright.dev",
  "chrome.google.com",
  "developer.chrome.com",
  "web.dev",
  "vercel.com",
  "cloudflare.com",
  "linear.app",
  "figma.com",
  "notion.so",
  "gmail.com",
  "calendar.google.com",
  "amazon.com",
  "t3.chat",
  "localhost:5173",
  "localhost:3000",
];

const ADJECTIVES = [
  "fast",
  "minimal",
  "modern",
  "async",
  "typed",
  "reactive",
  "local",
  "cached",
  "fuzzy",
  "incremental",
  "compact",
  "native",
  "lazy",
  "atomic",
  "portable",
  "strict",
  "clean",
  "simple",
  "modular",
  "parallel",
  "custom",
  "dynamic",
  "static",
  "global",
  "scoped",
  "instant",
  "inline",
  "browser",
  "extension",
  "headless",
  "dark",
  "light",
];

const TOPICS = [
  "hooks",
  "router",
  "bundler",
  "compiler",
  "linter",
  "formatter",
  "runtime",
  "storage",
  "manifest",
  "worker",
  "overlay",
  "palette",
  "shortcuts",
  "bookmarks",
  "history",
  "ranking",
  "search",
  "bangs",
  "calculator",
  "currency",
  "timezone",
  "weather",
  "settings",
  "popup",
  "options",
  "tabs",
  "windows",
  "sessions",
  "sqlite",
  "canvas",
  "frames",
  "profiler",
  "benchmark",
  "memory",
  "snapshot",
  "frecency",
  "prefetch",
  "debounce",
  "throttle",
  "flexbox",
  "grid",
  "shadow",
  "gradient",
  "animation",
  "accessibility",
  "keyboard",
  "navigation",
  "parsing",
  "tokenizer",
  "protocol",
  "websocket",
  "stream",
  "crypto",
  "schema",
  "migration",
  "release",
  "changelog",
  "issues",
  "pulls",
  "discussions",
];

const ACTIONS = [
  "Guide",
  "Reference",
  "Tutorial",
  "Examples",
  "Overview",
  "API Docs",
  "Deep Dive",
  "Migration",
  "Performance",
  "Troubleshooting",
  "Best Practices",
  "Architecture",
  "Notes",
  "Checklist",
  "Benchmarks",
  "Patterns",
];

const SYLLABLES = [
  "al",
  "ar",
  "be",
  "bi",
  "ca",
  "co",
  "da",
  "de",
  "el",
  "en",
  "fa",
  "fi",
  "ga",
  "go",
  "ha",
  "he",
  "in",
  "ir",
  "ja",
  "ka",
  "la",
  "le",
  "ma",
  "me",
  "na",
  "ne",
  "op",
  "or",
  "pa",
  "pe",
  "qu",
  "ra",
  "re",
  "sa",
  "se",
  "ta",
  "te",
  "ul",
  "un",
  "va",
  "ve",
  "wa",
  "wi",
  "xa",
  "ze",
  "zo",
];

const FOLDERS = [
  ["Dev", "Frontend"],
  ["Dev", "Browser Extensions"],
  ["Dev", "Performance"],
  ["Dev", "TypeScript"],
  ["Reference", "Docs"],
  ["Tools", "Daily"],
  ["Reading", "Articles"],
  ["Design", "UI"],
];

const pick = <T>(arr: readonly T[], rng: () => number): T =>
  arr[Math.floor(rng() * arr.length)]!;

/** Build a deterministic word pool of ~7,500 distinct realistic words. */
const buildVocabPool = (count: number, rng: () => number): string[] => {
  const seen = new Set<string>([...ADJECTIVES, ...TOPICS]);
  const pool = [...seen];
  while (pool.length < count) {
    const parts = 2 + Math.floor(rng() * 3);
    let word = "";
    for (let i = 0; i < parts; i++) word += pick(SYLLABLES, rng);
    if (!seen.has(word)) {
      seen.add(word);
      pool.push(word);
    }
  }
  return pool;
};

/**
 * Generates a reproducible dataset matching Mitty's real benchmark profile:
 * - ~18,300 history entries (~8k distinct title/host vocabulary tokens)
 * - 136 bookmarks across nested folders
 * - ~13,566 bangs (including real popular triggers + custom bangs)
 * - 500 saturated usage items & 500 queries x 5 picks
 */
export const generateDataset = (options?: {
  historyCount?: number;
  bookmarkCount?: number;
  bangCount?: number;
  seed?: number;
  now?: number;
}): SyntheticDataset => {
  const historyCount = options?.historyCount ?? 18_300;
  const bookmarkCount = options?.bookmarkCount ?? 136;
  const bangCount = options?.bangCount ?? 13_566;
  const now = options?.now ?? FIXED_NOW;
  const rng = makeRng(options?.seed ?? 20261216);

  const vocabPool = buildVocabPool(7_400, rng);

  // Anchor rows ensure every correctness assertion and common fixture query
  // has high-signal matches (github, react hooks, stackoverflow, newtab, etc.).
  const history: SyntheticHistoryItem[] = [
    {
      id: "h-0",
      url: "https://github.com/ardzero/mitty",
      title: "ardzero/mitty: Raycast-style command palette for Chrome",
      visitCount: 84,
      typedCount: 22,
      lastVisitTime: now - 300_000,
    },
    {
      id: "h-1",
      url: "https://github.com/notifications",
      title: "GitHub Notifications",
      visitCount: 52,
      typedCount: 14,
      lastVisitTime: now - 900_000,
    },
    {
      id: "h-2",
      url: "https://react.dev/reference/react/hooks",
      title: "Built-in React Hooks – React",
      visitCount: 41,
      typedCount: 6,
      lastVisitTime: now - 1_800_000,
    },
    {
      id: "h-3",
      url: "https://stackoverflow.com/questions/tagged/typescript",
      title: "Newest 'typescript' Questions - Stack Overflow",
      visitCount: 33,
      typedCount: 4,
      lastVisitTime: now - 3_600_000,
    },
    {
      id: "h-4",
      url: "https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver",
      title: "MutationObserver - Web APIs | MDN",
      visitCount: 27,
      typedCount: 2,
      lastVisitTime: now - 7_200_000,
    },
    {
      id: "h-5",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "YouTube - Performance Profiling in Chromium",
      visitCount: 29,
      typedCount: 5,
      lastVisitTime: now - 5_400_000,
    },
    {
      id: "h-6",
      url: "https://bun.sh/docs/cli/test",
      title: "Test runner – Bun Docs",
      visitCount: 19,
      typedCount: 3,
      lastVisitTime: now - 10_800_000,
    },
    {
      id: "h-7",
      url: "https://wxt.dev/guide/essentials/entrypoints.html",
      title: "Entrypoints | WXT Chrome Extension Framework",
      visitCount: 24,
      typedCount: 2,
      lastVisitTime: now - 14_400_000,
    },
    {
      id: "h-8",
      url: "https://tailwindcss.com/docs/theme",
      title: "Theme variables - Core concepts - Tailwind CSS",
      visitCount: 31,
      typedCount: 4,
      lastVisitTime: now - 18_000_000,
    },
    {
      id: "h-9",
      url: "https://www.t3.chat/",
      title: "T3 Chat",
      visitCount: 47,
      typedCount: 12,
      lastVisitTime: now - 600_000,
    },
  ];

  // Fill remaining history entries with realistic distribution of visits,
  // recency (up to 90 days), hosts, and ~8k distinct vocabulary words.
  for (let i = history.length; i < historyCount; i++) {
    const useCommonHost = rng() < 0.72;
    const host = useCommonHost
      ? pick(HOSTS, rng)
      : `${pick(vocabPool, rng)}.${rng() < 0.5 ? "dev" : "io"}`;
    const adj = pick(ADJECTIVES, rng);
    const topic = pick(TOPICS, rng);
    const extra = vocabPool[i % vocabPool.length]!;
    const extra2 = pick(vocabPool, rng);
    const action = pick(ACTIONS, rng);
    const ageMs = Math.floor(Math.pow(rng(), 2) * 90 * DAY_MS);
    const visits = 1 + Math.floor(Math.pow(rng(), 4) * 40);
    const typed = rng() < 0.15 ? 1 + Math.floor(rng() * 5) : 0;
    const slug = `${topic}/${extra}-${i}`;
    history.push({
      id: `h-${i}`,
      url: `https://${host}/${slug}`,
      title: `${adj} ${topic} ${extra} ${extra2} ${action}`,
      visitCount: visits,
      typedCount: typed,
      lastVisitTime: now - ageMs,
    });
  }

  // Bookmarks (136 default, matching real profile)
  const bookmarks: SyntheticBookmark[] = [
    {
      title: "Mitty Search Repository",
      url: "https://github.com/ardzero/mitty",
      folder: ["Dev", "Browser Extensions"],
      dateAdded: now - 20 * DAY_MS,
      dateLastUsed: now - 1 * DAY_MS,
    },
    {
      title: "React Hooks Reference",
      url: "https://react.dev/reference/react/hooks",
      folder: ["Dev", "Frontend"],
      dateAdded: now - 30 * DAY_MS,
      dateLastUsed: now - 2 * DAY_MS,
    },
    {
      title: "Bookmarks & History API - Chrome Developers",
      url: "https://developer.chrome.com/docs/extensions/reference/api/bookmarks",
      folder: ["Dev", "Browser Extensions"],
      dateAdded: now - 15 * DAY_MS,
      dateLastUsed: now - 3 * DAY_MS,
    },
  ];
  for (let i = bookmarks.length; i < bookmarkCount; i++) {
    const folder = pick(FOLDERS, rng);
    const host = pick(HOSTS, rng);
    const topic = pick(TOPICS, rng);
    const extra = pick(vocabPool, rng);
    const added = now - Math.floor(rng() * 180 * DAY_MS);
    const used = rng() < 0.6 ? now - Math.floor(rng() * 30 * DAY_MS) : 0;
    bookmarks.push({
      title: `${pick(ADJECTIVES, rng)} ${topic} ${extra} ${pick(ACTIONS, rng)}`,
      url: `https://${host}/bookmarks/${topic}/${i}`,
      folder,
      dateAdded: added,
      dateLastUsed: used,
    });
  }

  // Bangs (~13,566 rows matching DuckDuckGo's bang.js size)
  const coreBangs: SyntheticBangRow[] = [
    [
      "g",
      "Google",
      "www.google.com",
      "https://www.google.com/search?q={{{s}}}",
      9000,
    ],
    [
      "yt",
      "YouTube",
      "www.youtube.com",
      "https://www.youtube.com/results?search_query={{{s}}}",
      8500,
    ],
    [
      "youtube",
      "YouTube",
      "www.youtube.com",
      "https://www.youtube.com/results?search_query={{{s}}}",
      7200,
    ],
    [
      "w",
      "Wikipedia",
      "en.wikipedia.org",
      "https://en.wikipedia.org/wiki/Special:Search?search={{{s}}}",
      8000,
    ],
    [
      "r",
      "Reddit",
      "www.reddit.com",
      "https://www.reddit.com/search?q={{{s}}}",
      7500,
    ],
    ["gh", "GitHub", "github.com", "https://github.com/search?q={{{s}}}", 7000],
    [
      "so",
      "Stack Overflow",
      "stackoverflow.com",
      "https://stackoverflow.com/search?q={{{s}}}",
      6500,
    ],
    [
      "npm",
      "npm",
      "www.npmjs.com",
      "https://www.npmjs.com/search?q={{{s}}}",
      5000,
    ],
    [
      "mdn",
      "Mozilla Developer Network",
      "developer.mozilla.org",
      "https://developer.mozilla.org/search?q={{{s}}}",
      4800,
    ],
    [
      "a",
      "Amazon.com",
      "www.amazon.com",
      "https://www.amazon.com/s?k={{{s}}}",
      6000,
    ],
    ["t3", "T3 Chat", "www.t3.chat", "https://www.t3.chat/new?q={{{s}}}", 3000],
    [
      "t3docs",
      "T3 Stack Docs",
      "create.t3.gg",
      "https://create.t3.gg/search?q={{{s}}}",
      1200,
    ],
  ];
  const usedTriggers = new Set(coreBangs.map(([t]) => t));
  const bangs: SyntheticBangRow[] = [...coreBangs];
  for (let i = bangs.length; i < bangCount; i++) {
    const w1 = vocabPool[(i * 7) % vocabPool.length]!;
    const w2 = pick(TOPICS, rng);
    let trigger = `${w1.slice(0, 3)}${i.toString(36)}`;
    while (usedTriggers.has(trigger)) trigger += "x";
    usedTriggers.add(trigger);
    const domain = `${w1}.com`;
    bangs.push([
      trigger,
      `${w1} ${w2}`,
      domain,
      `https://${domain}/search?q={{{s}}}`,
      Math.floor(rng() * 500),
    ]);
  }

  // Open tabs
  const tabs = [
    {
      id: 1,
      windowId: 1,
      title: "ardzero/mitty: Raycast-style command palette for Chrome",
      url: "https://github.com/ardzero/mitty",
      lastAccessed: now - 5_000,
      active: true,
    },
    {
      id: 2,
      windowId: 1,
      title: "Built-in React Hooks – React",
      url: "https://react.dev/reference/react/hooks",
      lastAccessed: now - 60_000,
      active: false,
    },
    {
      id: 3,
      windowId: 1,
      title: "Bun - A fast all-in-one JavaScript runtime",
      url: "https://bun.sh/",
      lastAccessed: now - 120_000,
      active: false,
    },
    {
      id: 4,
      windowId: 1,
      title: "T3 Chat",
      url: "https://www.t3.chat/",
      lastAccessed: now - 180_000,
      active: false,
    },
  ];

  const extensions = [
    {
      id: "ext-react-dev",
      name: "React Developer Tools",
      enabled: true,
      type: "extension",
    },
    {
      id: "ext-ublock",
      name: "uBlock Origin",
      enabled: true,
      type: "extension",
    },
    {
      id: "ext-1pass",
      name: "1Password",
      enabled: true,
      type: "extension",
    },
  ];

  // Saturated usage store matching bench/HARNESS.md:
  // 500 keys (from real history URLs), 500 items, 500 queries x 5 picks each.
  const prefixes = ["github", "react hooks", "newtab", "a"];
  const words = ["guide", "reference", "docs", "tutorial", "examples"];
  const keys = history.slice(0, 500).map((h) => `url:${h.url}`);
  const nowMin = Math.floor(now / 60_000);
  const items: [number, number, number][] = [];
  const picks: [string, [number, number, number][]][] = [];
  for (let i = 0; i < 500; i++) {
    items.push([i, 1 + (i % 30), nowMin - i]);
    const q = `${prefixes[i % 4]} ${words[Math.floor(i / 4) % 5]} ${Math.floor(i / 20)}`;
    const rows: [number, number, number][] = [];
    for (let j = 0; j < 5; j++) {
      rows.push([(i * 7 + j) % 500, j + 1, nowMin - j * 60]);
    }
    picks.push([q, rows]);
  }

  return {
    now,
    history,
    bookmarks,
    bangs,
    tabs,
    extensions,
    saturatedUsage: { v: 2, keys, items, picks },
  };
};
