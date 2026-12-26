// @ts-check
import { fileURLToPath } from "node:url";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  site: "https://mitty.nexzen.sh",
  integrations: [
    sitemap({ filter: (url) => new URL(url).pathname !== "/demo" }),
  ],
  trailingSlash: "never",
  // Pages build to demo.html, which vercel.json serves at /demo (cleanUrls).
  build: { format: "file" },
  vite: {
    plugins: [tailwindcss()],
    // The demo runs the extension's own palette on a stand-in for Chrome.
    resolve: {
      alias: {
        "wxt/browser": fileURLToPath(
          new URL("./src/lib/demo/browser.ts", import.meta.url),
        ),
      },
    },
    // The palette stylesheet needs native light-dark(); see wxt.config.ts.
    build: { cssTarget: ["chrome123", "firefox120", "safari17.5"] },
  },
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: "Sora",
      cssVariable: "--font-sora",
      weights: ["300 800"],
      fallbacks: ["sans-serif"],
    },
    {
      provider: fontProviders.fontsource(),
      name: "Bricolage Grotesque",
      cssVariable: "--font-bricolage",
      weights: ["200 800"],
      fallbacks: ["sans-serif"],
    },
  ],
});
