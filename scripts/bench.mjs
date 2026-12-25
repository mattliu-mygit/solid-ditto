// Times Ditto's Diff and AgentChat on invented data in Chrome and WebKit: builds bench/ as a page
// bundles Ditto, serves it with a Prompting Time plugin page's CSP inside a sandboxed frame, runs
// each scenario on a fresh page, and prints one JSON line per run.
// Usage: node scripts/bench.mjs [--browsers=chromium,webkit] [--runs=3] [--csp=strict|wasm|workers] [--build=0] "scenario=diff&lazy=1" …
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { chromium, webkit } from "playwright";
import { build } from "vite";

const args = process.argv.slice(2);
const option = (name, fallback) => args.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const queries = args.filter((arg) => !arg.startsWith("--"));
const browsers = option("browsers", "chromium,webkit").split(",");
const runs = Number(option("runs", "3"));
const out = resolve(process.env.BENCH_OUT ?? "/tmp/ditto-bench");
if (option("build", "1") === "1") await build({ configFile: resolve(import.meta.dirname, "../bench/vite.config.ts"), logLevel: "warn" });

// Prompting Time's plugin page policy, with 'self' for its pt-plugin: scheme; "wasm" adds what
// WebAssembly needs and "workers" what a blob worker needs too.
const csp = option("csp", "strict");
const scriptSrc = ["'self'", ...(csp === "wasm" || csp === "workers" ? ["'wasm-unsafe-eval'"] : [])].join(" ");
const policy = [
  "default-src 'none'",
  `script-src ${scriptSrc}`,
  ...(csp === "workers" ? ["worker-src 'self' blob:"] : []),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".wasm": "application/wasm" };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  try {
    const body = await readFile(join(out, path === "/" ? "index.html" : path));
    response.setHeader("Content-Type", types[extname(path)] ?? "application/octet-stream");
    // The sandboxed frame's origin is opaque, so its module scripts are cross-origin requests.
    response.setHeader("Access-Control-Allow-Origin", "*");
    if (!path.endsWith("index.html") && path !== "/") response.setHeader("Content-Security-Policy", policy);
    response.end(body);
  } catch {
    response.statusCode = 404;
    response.end();
  }
});
await new Promise((done) => server.listen(5193, "127.0.0.1", done));

for (const name of browsers) {
  const engine = name === "webkit" ? webkit : chromium;
  const browser = await engine.launch(name === "chromium" ? { channel: "chrome" } : {});
  for (const query of queries) {
    for (let run = 0; run < runs; run += 1) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errors = [];
      page.on("console", (message) => message.type() === "error" && errors.push(message.text().slice(0, 300)));
      page.on("pageerror", (error) => errors.push(error.message.slice(0, 300)));
      await page.goto(`http://127.0.0.1:5193/index.html?${query}`);
      const frame = await (await page.waitForSelector("iframe")).contentFrame();
      const handle = await frame.waitForFunction(() => window.__result, null, { timeout: 180_000, polling: 100 });
      const result = await handle.jsonValue();
      delete result.userAgent;
      console.log(JSON.stringify({ browser: name, csp, query, run, ...result, ...(errors.length ? { errors: errors.slice(0, 3) } : {}) }));
      await page.close();
    }
  }
  await browser.close();
}
server.close();
