import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";
import { VitePWA } from "vite-plugin-pwa";

// BASE_PATH is set by the GitHub Pages deploy workflow to "/<repo>/".
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [
    preact(),
    // Everything the front page can ask for is kept on the first visit, so it works with the network off.
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeManifestIcons: false,
      manifest: {
        name: "Cortex",
        short_name: "Cortex",
        description: "A crafting planner for Path of Exile 1 solo self-found.",
        lang: "en-AU",
        display: "standalone",
        background_color: "#05080d",
        theme_color: "#05080d",
        icons: [
          { src: "icons/192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["index.html", "assets/**/*.{js,css,woff2}", "data/*.{json,gz}", "prices/*.json", "icons/*"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // The page reads its own options, such as ?fps. They never change which file is meant.
        ignoreURLParametersMatching: [/./],
        navigateFallbackDenylist: [/\/design\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: "es2022",
    sourcemap: true,
    // The sample stream is only in the pages under /design, never in the product's.
    rollupOptions: { input: ["index.html", "design/index.html", "design/screen/index.html"] },
  },
  test: {
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    // The parity suite replays 5.6 million rolls; give it room.
    testTimeout: 900_000,
    hookTimeout: 900_000,
  },
});
