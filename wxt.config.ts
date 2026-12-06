import { defineConfig } from "wxt";

// Icons come from public/icon-<size>.png and the version from package.json.
export default defineConfig({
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
    host_permissions: ["<all_urls>"],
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
        resources: ["_favicon/*"],
        matches: ["<all_urls>"],
      },
    ],
  },
});
