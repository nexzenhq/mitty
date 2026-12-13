// Google search operators: rows for the "Google Search Builder" view, inline
// hints after "site:", "filetype:", "before:"/"after:" or "@", and the Google
// URL for queries that use the @time / @verbatim filters.

import type { Item, Tone } from "../types";

interface Operator {
  /** Shown as the row title, e.g. "site:". */
  title: string;
  /** Text it inserts. */
  insert: string;
  /** Cursor offset inside `insert`; its end by default. */
  caret?: number;
  desc: string;
  example: string;
  glyph: string;
  /** Extra words that find it in the builder ("pdf" finds filetype:). */
  keywords: string;
}

// Google has no typed syntax for these, only URL params (`tbs`). Typing the
// token in a query applies the filter; see googleUrl().
const FILTERS = {
  "@hour": { tbs: "qdr:h", desc: "Past hour" },
  "@day": { tbs: "qdr:d", desc: "Past 24 hours" },
  "@week": { tbs: "qdr:w", desc: "Past week" },
  "@month": { tbs: "qdr:m", desc: "Past month" },
  "@year": { tbs: "qdr:y", desc: "Past year" },
  "@verbatim": {
    tbs: "li:1",
    desc: "Exact words only, no autocorrect or synonyms",
  },
} as const;

type Filter = keyof typeof FILTERS;

const isFilter = (token: string): token is Filter =>
  Object.hasOwn(FILTERS, token);

const filterOps: Operator[] = Object.entries(FILTERS).map(
  ([title, { desc }]) => {
    const verbatim = title === "@verbatim";
    return {
      title,
      insert: `${title} `,
      desc,
      example: `${verbatim ? "rust lifetimes" : "rust release"} ${title}`,
      glyph: verbatim ? "≡" : "◷",
      keywords: verbatim ? "verbatim exact literal" : "time recent past",
    };
  },
);

// Most used first: the order of the builder's full list.
const OPERATORS: Operator[] = [
  {
    title: '"exact phrase"',
    insert: '""',
    caret: 1,
    desc: "These words in this order",
    example: '"error 404"',
    glyph: '"',
    keywords: "quote exact phrase",
  },
  {
    title: "-word",
    insert: "-",
    desc: "Leave out results with this word",
    example: "jaguar -car",
    glyph: "−",
    keywords: "exclude minus not without remove",
  },
  {
    title: "site:",
    insert: "site:",
    desc: "Only results from a site or domain",
    example: "site:github.com",
    glyph: "◎",
    keywords: "domain website",
  },
  {
    title: "filetype:",
    insert: "filetype:",
    desc: "Only files of one type",
    example: "filetype:pdf",
    glyph: "▤",
    keywords: "pdf doc file ext extension",
  },
  {
    title: "OR",
    insert: "OR ",
    desc: "Either word",
    example: "rust OR go",
    glyph: "∨",
    keywords: "either any alternative",
  },
  {
    title: "intitle:",
    insert: "intitle:",
    desc: "Word in the page title",
    example: "intitle:changelog",
    glyph: "T",
    keywords: "title heading",
  },
  {
    title: "inurl:",
    insert: "inurl:",
    desc: "Word in the URL",
    example: "inurl:docs",
    glyph: "⌁",
    keywords: "url link path address",
  },
  {
    title: "intext:",
    insert: "intext:",
    desc: "Word in the page text",
    example: "intext:tutorial",
    glyph: "¶",
    keywords: "body text content",
  },
  {
    title: "before:",
    insert: "before:",
    desc: "Published before a date",
    example: "before:2024-01-01",
    glyph: "◷",
    keywords: "date older time",
  },
  {
    title: "after:",
    insert: "after:",
    desc: "Published after a date",
    example: "after:2024-01-01",
    glyph: "◷",
    keywords: "date newer since time recent",
  },
  ...filterOps,
  {
    title: "*",
    insert: "*",
    desc: "Wildcard for any word",
    example: '"the * of"',
    glyph: "✱",
    keywords: "wildcard any blank",
  },
  {
    title: "AROUND(n)",
    insert: "AROUND(3) ",
    caret: 7,
    desc: "Two words within n words of each other",
    example: "rust AROUND(3) async",
    glyph: "⇿",
    keywords: "near proximity",
  },
  {
    title: "allintitle:",
    insert: "allintitle:",
    desc: "Every word in the page title",
    example: "allintitle:rust async",
    glyph: "T",
    keywords: "title heading",
  },
  {
    title: "allinurl:",
    insert: "allinurl:",
    desc: "Every word in the URL",
    example: "allinurl:docs api",
    glyph: "⌁",
    keywords: "url link path address",
  },
  {
    title: "allintext:",
    insert: "allintext:",
    desc: "Every word in the page text",
    example: "allintext:rust async",
    glyph: "¶",
    keywords: "body text content",
  },
  {
    title: "define:",
    insert: "define:",
    desc: "Dictionary definition",
    example: "define:ephemeral",
    glyph: "Aa",
    keywords: "meaning dictionary word",
  },
];

const FILETYPES: [type: string, desc: string][] = [
  ["pdf", "PDF documents"],
  ["docx", "Word documents"],
  ["doc", "Word documents (old)"],
  ["xlsx", "Excel spreadsheets"],
  ["xls", "Excel spreadsheets (old)"],
  ["pptx", "PowerPoint slides"],
  ["ppt", "PowerPoint slides (old)"],
  ["txt", "Plain text"],
  ["rtf", "Rich text"],
  ["odt", "OpenDocument text"],
  ["ods", "OpenDocument spreadsheets"],
  ["odp", "OpenDocument slides"],
  ["svg", "SVG images"],
  ["xml", "XML files"],
  ["kml", "Google Earth maps"],
  ["tex", "LaTeX sources"],
  ["py", "Python source"],
  ["java", "Java source"],
  ["cpp", "C++ source"],
];

const HINTS = 8;

const NAMED_TONES: Record<string, Tone> = {
  site: "site",
  inurl: "site",
  allinurl: "site",
  intitle: "text",
  allintitle: "text",
  intext: "text",
  allintext: "text",
  define: "text",
  filetype: "file",
  ext: "file",
  before: "time",
  after: "time",
};

/**
 * Colour group of one query token ("site:x", "-word", "@week", '"a b"'), or
 * undefined for a plain word. OR only counts in capitals, as on Google.
 */
export function toneOf(token: string): Tone | undefined {
  const key = token.toLowerCase();
  if (isFilter(key)) return key === "@verbatim" ? "logic" : "time";
  if (
    token === "OR" ||
    token === "|" ||
    token === "*" ||
    token.startsWith('"') ||
    token.startsWith("AROUND(")
  )
    return "logic";
  if (token.startsWith("-")) return "exclude";
  const name = /^([a-z]+):/.exec(key)?.[1];
  return name ? NAMED_TONES[name] : undefined;
}

/** `text` cut into plain runs and operator tokens, for the input's colours. */
export function toneSpans(text: string): { text: string; tone?: Tone }[] {
  const spans: { text: string; tone?: Tone }[] = [];
  let at = 0;
  // A quoted phrase (maybe still open) is one token; else split on spaces.
  for (const m of text.matchAll(/"[^"]*"?|(?<!\S)[^\s"]+/g)) {
    const tone = toneOf(m[0]);
    if (!tone) continue;
    if (m.index > at) spans.push({ text: text.slice(at, m.index) });
    spans.push({ text: m[0], tone });
    at = m.index + m[0].length;
  }
  if (at < text.length) spans.push({ text: text.slice(at) });
  return spans;
}

/**
 * Google search URL for `text`. @time / @verbatim tokens become `tbs`
 * params: Google has no typed syntax for them. The last time filter wins.
 */
export function googleUrl(text: string): string {
  let time: string | undefined;
  let verbatim = false;
  const q = text
    .split(/\s+/)
    .filter((token) => {
      const key = token.toLowerCase();
      if (!isFilter(key)) return true;
      if (key === "@verbatim") verbatim = true;
      else time = FILTERS[key].tbs;
      return false;
    })
    .join(" ");
  const tbs = [time, verbatim && FILTERS["@verbatim"].tbs].filter(Boolean);
  return (
    `https://www.google.com/search?q=${encodeURIComponent(q)}` +
    (tbs.length ? `&tbs=${tbs.join(",")}` : "")
  );
}

/** Whether `text` uses a filter only googleUrl() can apply. */
export const hasFilters = (text: string) =>
  text.split(/\s+/).some((token) => isFilter(token.toLowerCase()));

/** The token being typed: text after the last space, "" after a space. */
const tailOf = (raw: string) => /\S*$/.exec(raw)?.[0] ?? "";

function opRow(op: Operator, replaces: string): Item {
  return {
    kind: "operator",
    title: op.title,
    sub: `${op.desc} · ${op.example}`,
    glyph: op.glyph,
    tone: toneOf(op.title),
    complete: op.insert,
    caret: op.caret,
    replaces,
    label: "Insert",
  };
}

function valueRow(op: string, value: string, sub: string, tail: string): Item {
  return {
    kind: "operator",
    title: `${op}:${value}`,
    sub,
    glyph: OPERATORS.find((o) => o.title === `${op}:`)?.glyph ?? "⌕",
    tone: toneOf(`${op}:`),
    complete: `${op}:${value} `,
    replaces: tail,
    label: "Insert",
  };
}

const ymd = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");

const longDate = (d: Date) =>
  d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

/**
 * Value completions for a half-typed "site:", "filetype:", "before:" or
 * "after:" token; null when the token isn't one of those.
 * `hosts` are open tabs' hosts, most recent first.
 */
function valueHints(tail: string, hosts: string[], now: Date): Item[] | null {
  const match = /^(site|filetype|ext|before|after):(.*)$/i.exec(tail);
  if (!match) return null;
  const op = match[1]!.toLowerCase();
  const value = match[2]!.toLowerCase();
  const rows: Item[] = [];
  if (op === "site") {
    // Hosts that start with the value first, then ones that contain it.
    const hits = hosts.filter((h) => h.includes(value));
    hits.sort((a, b) => +!a.startsWith(value) - +!b.startsWith(value));
    for (const host of hits) {
      rows.push(valueRow("site", host, "Open in a tab", tail));
    }
  } else if (op === "filetype" || op === "ext") {
    for (const [type, desc] of FILETYPES) {
      if (type.startsWith(value)) rows.push(valueRow(op, type, desc, tail));
    }
  } else {
    const year = now.getFullYear();
    const dates = [
      new Date(year, now.getMonth(), 1),
      new Date(year, 0, 1),
      new Date(year - 1, 0, 1),
    ];
    const word = op === "after" ? "Since" : "Before";
    for (const d of dates) {
      const day = ymd(d);
      if (day.startsWith(value)) {
        rows.push(valueRow(op, day, `${word} ${longDate(d)}`, tail));
      }
    }
  }
  return rows.slice(0, HINTS);
}

/**
 * Hint rows for the root list. Only explicit tokens trigger them, so plain
 * words never do: "@w" lists filters, "site:git" lists matching hosts.
 */
export function operatorHints(
  raw: string,
  hosts: string[],
  now = new Date(),
): Item[] {
  const tail = tailOf(raw);
  if (tail.startsWith("@")) {
    const token = tail.toLowerCase();
    return filterOps
      .filter((op) => op.title.startsWith(token))
      .map((op) => opRow(op, tail));
  }
  return valueHints(tail, hosts, now) ?? [];
}

/**
 * Rows for the "Google Search Builder" view: the composed search, then
 * operators. The token being typed narrows the operators by name or keyword
 * and gets replaced by the one picked; with no match, all are listed and the
 * pick is appended.
 */
export function builderRows(
  raw: string,
  hosts: string[],
  now = new Date(),
): Item[] {
  const q = raw.trim();
  const rows: Item[] = q
    ? [{ kind: "search", title: q, url: googleUrl(q), sub: "Search Google" }]
    : [];
  const tail = tailOf(raw);
  const values = valueHints(tail, hosts, now);
  if (values?.length) return [...rows, ...values];
  const token = tail.toLowerCase();
  const hits = token
    ? OPERATORS.filter(
        (op) =>
          op.title.toLowerCase().startsWith(token) ||
          op.keywords.split(" ").some((k) => k.startsWith(token)),
      )
    : [];
  return [
    ...rows,
    ...(hits.length
      ? hits.map((op) => opRow(op, tail))
      : OPERATORS.map((op) => opRow(op, ""))),
  ];
}
