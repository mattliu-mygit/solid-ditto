import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

// Solid and every runtime dependency stay external, so the app's copies are the only ones on the page.
const external = [...Object.keys(pkg.peerDependencies), ...Object.keys(pkg.dependencies)].map((name) => new RegExp(`^${name}(/|$)`));

export default defineConfig({
  plugins: [solid()],
  // `npm run gallery` serves gallery/index.html (chat), gallery/core.html, and gallery/viz.html here.
  server: { host: "localhost", port: 5190, strictPort: true },
  // `npm run build` compiles the core controls to dist/index.js, the chat to dist/chat.js, the
  // charts to dist/viz.js, and the plugin page protocol to dist/plugin-page.js; code more than one
  // uses is in dist/chunks.
  build: {
    lib: {
      entry: { index: "src/index.ts", chat: "src/chat/index.ts", viz: "src/viz/index.ts", "plugin-page": "src/plugin-page/index.ts" },
      formats: ["es"],
    },
    rolldownOptions: { external, output: { chunkFileNames: "chunks/shared-[hash].js" } },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
