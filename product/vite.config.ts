import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    VitePWA({
      registerType: "prompt",
      manifest: {
        name: "Anapsyxis Retreat Workspace",
        short_name: "Anapsyxis",
        theme_color: "#183d32",
        background_color: "#f7f6f0",
        display: "standalone",
        icons: [
          {
            src: "/mark.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg}"],
        navigateFallbackDenylist: [/^\/auth/],
        runtimeCaching: [],
      },
    }),
  ],
  server: { port: 5173 },
});
