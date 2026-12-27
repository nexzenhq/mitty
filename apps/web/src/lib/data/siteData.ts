export const REPO = "https://github.com/nexzenhq/mitty";

export const siteData = {
  name: "Mitty Search - Command palette for Chrome",
  shortName: "Mitty",
  description:
    "Mitty is an open source command palette for Chrome. Search tabs, bookmarks and history, do math and conversions, and use !bangs from one box.",
  ogImage: {
    src: "/ogImage.webp",
    alt: "The Mitty command palette open over a web page.",
    width: 1200,
    height: 630,
  },
  themeColor: "#0a0705",
  author: { name: "Ardzero", url: "https://ardzero.com", twitter: "@ardzero_" },
};

/** The main button. Point it at the Chrome Web Store once the listing is live. */
export const install = {
  label: "Install from source",
  href: `${REPO}#install`,
};

/** Queries the hero types into the live palette. */
export const examples = [
  "20% off 50",
  "5pm ldn in sf",
  "4000 bdt to euro",
  "!yt lofi",
  "gihub",
];

export const navLinks = [{ label: "Features", href: "#features" }];

export const footerLinks = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "Install", href: install.href },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Source code", href: REPO },
      { label: "Report a bug", href: `${REPO}/issues/new/choose` },
      { label: "Privacy policy", href: `${REPO}/blob/main/PRIVACY.md` },
    ],
  },
];
