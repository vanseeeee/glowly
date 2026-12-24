import { defineConfig } from "vite";
import { rules } from "./shared/rules";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gzipSync, brotliCompressSync } from "node:zlib";
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
          dates: ["luxon"],
          rules: ["zod"],
        },
      },
    },
  },
  plugins: [
    {
      name: "calendar-title",
      transformIndexHtml: (html) => html.replace("__APP_TITLE__", rules.title),
    },
    {
      name: "compressed-assets",
      apply: "build",
      closeBundle() {
        for (const file of readdirSync("dist/assets")) {
          if (!/\.(js|css)$/.test(file)) continue;
          const path = "dist/assets/" + file;
          const data = readFileSync(path);
          writeFileSync(path + ".gz", gzipSync(data));
          writeFileSync(path + ".br", brotliCompressSync(data));
        }
      },
    },
  ],
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:3080" } },
});
