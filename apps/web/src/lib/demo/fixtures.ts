// The made-up browser the live demo searches.

import {
  siAstro,
  siFigma,
  siGithub,
  siGmail,
  siGooglecalendar,
  siLinear,
  siMdnwebdocs,
  siNotion,
  siNpm,
  siReddit,
  siSpotify,
  siStackoverflow,
  siTailwindcss,
  siVercel,
  siWikipedia,
  siYcombinator,
  siYoutube,
} from "simple-icons";

const HOUR = 3_600_000;
const now = Date.now();

export const tabs = [
  [
    "nexzenhq/mitty: Command palette for Chrome",
    "https://github.com/nexzenhq/mitty",
  ],
  ["Landing page - Figma", "https://www.figma.com/design/landing-page"],
  ["lofi hip hop radio - YouTube", "https://www.youtube.com/watch?v=lofi"],
  ["Inbox - Gmail", "https://mail.google.com/mail/u/0/#inbox"],
].map(([title, url], i) => ({
  id: i + 1,
  windowId: 1,
  title,
  url,
  lastAccessed: now - i * HOUR,
}));

export const topSites = [
  { title: "GitHub", url: "https://github.com/" },
  { title: "Google Calendar", url: "https://calendar.google.com/" },
  { title: "Linear", url: "https://linear.app/" },
  { title: "Hacker News", url: "https://news.ycombinator.com/" },
  { title: "Notion", url: "https://www.notion.so/" },
  { title: "Spotify", url: "https://open.spotify.com/" },
];

export const bookmarks = [
  ["Tailwind CSS docs", "https://tailwindcss.com/docs"],
  ["Astro docs", "https://docs.astro.build/"],
  ["MDN Web Docs", "https://developer.mozilla.org/"],
  ["Vercel dashboard", "https://vercel.com/dashboard"],
  ["r/webdev", "https://www.reddit.com/r/webdev/"],
].map(([title, url], i) => ({
  id: `b${i}`,
  parentId: "1",
  title,
  url,
  dateAdded: now - i * 24 * HOUR,
}));

export const history = [
  ["GitHub", "https://github.com/"],
  ["Pull requests - GitHub", "https://github.com/pulls"],
  ["Issues - GitHub", "https://github.com/issues"],
  ["Typo - Wikipedia", "https://en.wikipedia.org/wiki/Typographical_error"],
  ["npm search: palette", "https://www.npmjs.com/search?q=palette"],
  [
    "How do I exit Vim? - Stack Overflow",
    "https://stackoverflow.com/questions/11828270",
  ],
  [
    "backdrop-filter - MDN",
    "https://developer.mozilla.org/docs/Web/CSS/backdrop-filter",
  ],
  ["Hacker News", "https://news.ycombinator.com/"],
].map(([title, url], i) => ({
  id: `h${i}`,
  title,
  url,
  visitCount: 40 - i * 4,
  typedCount: i < 2 ? 5 : 0,
  lastVisitTime: now - i * 5 * HOUR,
}));

const ICONS = {
  "github.com": siGithub,
  "figma.com": siFigma,
  "youtube.com": siYoutube,
  "mail.google.com": siGmail,
  "calendar.google.com": siGooglecalendar,
  "linear.app": siLinear,
  "news.ycombinator.com": siYcombinator,
  "notion.so": siNotion,
  "open.spotify.com": siSpotify,
  "tailwindcss.com": siTailwindcss,
  "docs.astro.build": siAstro,
  "developer.mozilla.org": siMdnwebdocs,
  "vercel.com": siVercel,
  "reddit.com": siReddit,
  "en.wikipedia.org": siWikipedia,
  "npmjs.com": siNpm,
  "stackoverflow.com": siStackoverflow,
};

const icons = new Map(
  Object.entries(ICONS).map(([host, { hex, path }]) => [
    host,
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 36 36"><path fill="#${hex}" d="M-6-6h36v36H-6z"/><path fill="#fff" d="${path}"/></svg>`,
    )}`,
  ]),
);

/** A favicon for the page, or null to show its first letter. */
export const iconFor = (page: string | undefined) => {
  if (!page || !URL.canParse(page)) return null;
  return icons.get(new URL(page).hostname.replace(/^www\./, "")) ?? null;
};
