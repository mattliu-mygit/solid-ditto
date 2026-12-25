import solid from "@solidjs/vite-plugin";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// The benchmark pages, built as a page bundles Ditto: Solid's production build, minified.
export default defineConfig({
  root: resolve(import.meta.dirname),
  plugins: [solid()],
  logLevel: "warn",
  build: {
    outDir: resolve(process.env.BENCH_OUT ?? "/tmp/ditto-bench"),
    emptyOutDir: true,
    minify: process.env.BENCH_MINIFY !== "0",
    rolldownOptions: { input: { index: resolve(import.meta.dirname, "index.html"), page: resolve(import.meta.dirname, "page.html") } },
  },
});
