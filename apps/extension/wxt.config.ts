import tailwindcss from "@tailwindcss/vite";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "wxt";
import { currencyFlag } from "./src/lib/palette/currency";

// Icons come from public/icon-<size>.png and the version from package.json.
export default defineConfig({
  srcDir: "src",
  // WXT would otherwise name the zip after the workspace package.
  zip: { name: "mitty-search" },
  vite: () => ({
    define: {
      __MITTY_PERF__: JSON.stringify(process.env.MITTY_PERF === "1"),
    },
    plugins: [tailwindcss()],
    // Older targets make the CSS minifier swap light-dark() for a polyfill
    // that only follows the OS theme, so the Theme setting couldn't force one.
    build: { cssTarget: "chrome123" },
    resolve: {
      alias: {
        "react-dom": "preact/compat",
        react: "preact/compat",
      },
    },
  }),
  hooks: {
    "build:publicAssets"(_, files) {
      const solar = dirname(
        fileURLToPath(import.meta.resolve("@solar-icons/react/package.json")),
      );
      files.push(
        {
          absoluteSrc: fileURLToPath(
            import.meta.resolve("@fontsource/lexend/LICENSE"),
          ),
          relativeDest: "licenses/lexend.txt",
        },
        {
          absoluteSrc: join(solar, "LICENSE"),
          relativeDest: "licenses/solar-react.txt",
        },
        {
          absoluteSrc: join(solar, "LICENSE-THIRD-PARTY"),
          relativeDest: "licenses/solar-icons.txt",
        },
      );
      const license = fileURLToPath(import.meta.resolve("flag-icons/LICENSE"));
      files.push({ absoluteSrc: license, relativeDest: "flags/LICENSE.txt" });
      const flags = new Set(
        Intl.supportedValuesOf("currency").map(currencyFlag),
      );
      for (const flag of flags) {
        if (!flag) continue;
        files.push({
          absoluteSrc: join(dirname(license), "flags/4x3", `${flag}.svg`),
          relativeDest: `flags/${flag}.svg`,
        });
      }
    },
  },
  manifest: {
    name: "Mitty Search - Command Palette for Chrome",
    short_name: "Mitty Search",
    description:
      "Raycast-style command palette and search bar for Chrome, with !bangs and live Google suggestions.",
    permissions: [
      "tabs",
      "history",
      "bookmarks",
      "topSites",
      "search",
      "scripting",
      "activeTab",
      "favicon",
      "management",
      "sessions",
      "storage",
    ],
    // Only the endpoints without CORS headers; Coinbase and Open-Meteo allow
    // any origin. "Open on new tab" requests <all_urls> when switched on.
    host_permissions: [
      "https://suggestqueries.google.com/*",
      "https://duckduckgo.com/*",
    ],
    optional_host_permissions: ["<all_urls>"],
    commands: {
      "toggle-panel": {
        suggested_key: {
          default: "Ctrl+Shift+K",
          mac: "MacCtrl+Shift+K",
        },
        description: "Toggle Mitty Search",
      },
    },
    web_accessible_resources: [
      {
        resources: ["_favicon/*", "flags/*.svg"],
        matches: ["<all_urls>"],
      },
    ],
  },
});
