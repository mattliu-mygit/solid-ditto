// The benchmark page: one scenario per load, chosen by the query, timed inside a sandboxed frame
// with a page's CSP (scripts/bench.mjs serves it). It writes its result to window.__result.
import { render, type JSX } from "@solidjs/web";
import { createSignal, flush, For } from "solid-js";
import "../src/styles.css";
import * as ditto from "../src";
import { Diff, excerptFile, highlightCode, Markdown, parsePatchFiles, type FileDiffMetadata } from "../src";
import * as chat from "../src/chat";
import { bigPatch, longChat, newFilePatch, random } from "./data";
import * as highlight from "../src/highlight";

const params = new URLSearchParams(location.search);
const scenario = params.get("scenario") ?? "diff";
const flag = (name: string) => params.get(name) === "1";
// Features a later Ditto adds, looked up by name so the page also builds against an older one.
const api = ditto as unknown as Record<string, unknown>;
const root = document.getElementById("root")!;
const result: Record<string, unknown> = { scenario, userAgent: navigator.userAgent };
const finish = (extra: Record<string, unknown>) => {
  Object.assign(result, extra);
  (window as unknown as { __result: unknown }).__result = result;
};
window.addEventListener("error", (event) => finish({ error: String(event.message) }));
window.addEventListener("unhandledrejection", (event) => finish({ error: String(event.reason) }));


/**
 * Watches the main thread from now with a timer every 10 ms, which a long task holds up, so it
 * works where a frame callback doesn't run, as in a frame the browser doesn't paint: each gap over
 * 50 ms counts its excess as blocked time, as Total Blocking Time does. `settled(check)` resolves
 * once check() holds and no gap has been long for `quiet` ms, with when check() first held.
 */
function watch() {
  const start = performance.now();
  let last = start;
  let blocked = 0;
  let longest = 0;
  let lastLate = start;
  let held: number | null = null;
  let check: (() => boolean) | null = null;
  let done: ((value: unknown) => void) | null = null;
  let quiet = 500;
  let limit = 120_000;
  const tick = () => {
    const now = performance.now();
    const gap = now - last;
    if (gap > 50) {
      blocked += gap - 50;
      lastLate = now;
    }
    longest = Math.max(longest, gap);
    last = now;
    if (check?.() && held === null) held = performance.now();
    if (done && ((held !== null && now - lastLate > quiet) || now - start > limit)) {
      done({ held: held === null ? null : Math.round(held - start), settled: Math.round(lastLate - start), blocked: Math.round(blocked), longestTask: Math.round(longest) });
      return;
    }
    setTimeout(tick, 10);
  };
  setTimeout(tick, 10);
  return {
    settled(until: () => boolean, quietFor = 500, limitAt = 120_000): Promise<{ held: number | null; settled: number; blocked: number; longestTask: number }> {
      check = until;
      quiet = quietFor;
      limit = limitAt;
      return new Promise((resolve) => (done = resolve as (value: unknown) => void));
    },
  };
}

/** Whether the diff in host has drawn colored code: Pierre's token spans carry a style. */
const highlighted = (host: Element) => !!host.querySelector("diffs-container")?.shadowRoot?.querySelector("[data-line] span[style]");
const inView = (element: Element, scroller: Element) => {
  const box = element.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  return box.bottom > view.top && box.top < view.bottom;
};

const LANGUAGES: Record<string, string> = { ts: "typescript", go: "go", py: "python", rs: "rust", css: "css", json: "json" };
const languageOf = (path: string) => LANGUAGES[path.split(".").at(-1) ?? ""] ?? "text";

/** The new and old sides of each hunk's lines, as Wooper's regions highlight them. */
function hunkSides(file: FileDiffMetadata): { news: string[]; olds: string[] }[] {
  const clean = (text: string | undefined) => (text ?? "").replace(/\r?\n$/, "");
  return file.hunks.map((hunk) => {
    const news: string[] = [];
    const olds: string[] = [];
    for (const part of hunk.hunkContent) {
      if (part.type === "context") {
        for (let i = 0; i < part.lines; i += 1) {
          news.push(clean(file.additionLines[part.additionLineIndex + i]));
          olds.push(clean(file.deletionLines[part.deletionLineIndex + i]));
        }
      } else {
        for (let i = 0; i < part.deletions; i += 1) olds.push(clean(file.deletionLines[part.deletionLineIndex + i]));
        for (let i = 0; i < part.additions; i += 1) news.push(clean(file.additionLines[part.additionLineIndex + i]));
      }
    }
    return { news, olds };
  });
}

/** Its children inside `depth` plain divs, as a page's layout puts a file's Diff some way below the scroller. */
const Nest = (props: { depth: number; children: JSX.Element }): JSX.Element =>
  props.depth > 0 ? (
    <div>
      <Nest depth={props.depth - 1}>{props.children}</Nest>
    </div>
  ) : (
    props.children
  );

async function diffScenario() {
  const count = Number(params.get("count") ?? 200);
  // How many elements stand between the scroller and the files, which they share, and between each
  // file's section and its Diff, as a page's layout nests a Diff below its scroller.
  const shared = Number(params.get("shared") ?? 0);
  const depth = Number(params.get("depth") ?? 0);
  // How many short paragraphs of the page's own stand above each file's Diff.
  const extra = Array.from({ length: Number(params.get("extra") ?? 0) }, (_, n) => n);
  const regions = params.get("regions") ?? "none";
  const patch = bigPatch(count);
  const parseStart = performance.now();
  const files = parsePatchFiles(patch).flatMap((parsed) => parsed.files);
  result.parse = Math.round(performance.now() - parseStart);
  result.patchBytes = patch.length;
  result.files = files.length;
  const engine = params.get("engine") ?? undefined;
  if (flag("workers")) {
    const { default: DiffWorker } = await import("@pierre/diffs/worker/worker-portable.js?worker&inline");
    const errors: string[] = [];
    result.workerErrors = errors;
    (api.configureHighlighter as (options: unknown) => void)({
      engine,
      workers: {
        create: () => {
          try {
            const worker = new DiffWorker();
            worker.addEventListener("error", (event) => errors.push(`error: ${(event as ErrorEvent).message ?? event.type}`));
            return worker;
          } catch (error) {
            errors.push(`create: ${String(error)}`);
            throw error;
          }
        },
      },
    });
  } else if (engine) (api.configureHighlighter as (options: unknown) => void)({ engine });
  if (flag("warm")) {
    if (typeof api.warmHighlighter !== "function") return finish({ error: "no warmHighlighter" });
    const warmStart = performance.now();
    await (api.warmHighlighter as (options: unknown) => Promise<void>)({ languages: [...new Set(files.map((file) => languageOf(file.name)))] });
    result.warm = Math.round(performance.now() - warmStart);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const watcher = watch();
  const mountStart = performance.now();
  let scroller!: HTMLDivElement;
  let hosts: HTMLElement[] = [];
  const separators = files.map(() => createSignal<readonly number[]>([]));
  const scanned: number[] = [];
  /** Wooper's regions: highlight each hunk again with scopes, then draw a separator from them. */
  const scan = async (file: FileDiffMetadata, index: number) => {
    const language = languageOf(file.name);
    for (const { news, olds } of hunkSides(file)) {
      await highlightCode(news.join("\n"), language, { scopes: true });
      if (olds.length) await highlightCode(olds.join("\n"), language, { scopes: true });
    }
    separators[index][1]([file.hunks[0]?.additionStart ?? 1]);
    scanned.push(index);
  };
  // With `root`, each Diff is told its scroller rather than finding it; Diff reads it once mounted.
  const lazy = () =>
    flag("root")
      ? {
          get root() {
            return scroller;
          },
        }
      : true;
  const review = () =>
    render(
      () => (
        <div ref={(element: HTMLDivElement) => (scroller = element)} style={{ height: "100vh", overflow: "auto" }}>
          <Nest depth={shared}>
            <For each={files}>
              {(file, index) => (
                <section ref={(element: HTMLElement) => hosts.push(element)} style={{ margin: "0 0 16px" }}>
                  <h3>{file.name}</h3>
                  {/* A page's own content around each file, such as a review's notes and bars. */}
                  <For each={extra}>
                    {(n) => (
                      <p>
                        <span>{file.name}</span> note {n}
                      </p>
                    )}
                  </For>
                  <Nest depth={depth}>
                    <Diff
                      file={file}
                      layout="split"
                      separators={separators[index()][0]()}
                      {...(flag("lazy") ? { lazy: lazy() } : {})}
                      {...(regions === "tokens"
                        ? {
                            onTokens: () => {
                              separators[index()][1]([file.hunks[0]?.additionStart ?? 1]);
                              scanned.push(index());
                            },
                          }
                        : {})}
                    />
                  </Nest>
                </section>
              )}
            </For>
          </Nest>
        </div>
      ),
      root,
    );
  let close = review();
  result.mount = Math.round(performance.now() - mountStart);
  if (regions === "highlight") files.forEach((file, index) => void scan(file, index));
  const visible = () => hosts.filter((host) => inView(host, scroller));
  let allDrawn: number | null = null;
  const timing = await watcher.settled(() => {
    const drawnHosts = hosts.filter((host) => host.querySelector("diffs-container"));
    if (allDrawn === null && drawnHosts.length > 0 && drawnHosts.every(highlighted)) allDrawn = Math.round(performance.now() - mountStart);
    return visible().every(highlighted) && (regions === "none" || visible().every((host) => scanned.includes(hosts.indexOf(host))));
  });
  if (flag("reopen")) {
    // The reader leaves the review and opens it again, as a page does from its list: the same
    // files, parsed and highlighted once already. `shown` is when the frame after the mount has
    // been drawn, which pays for the mount and its style and layout work; `held` is when the files
    // in view show colored. `styleReads` counts the page's getComputedStyle calls meanwhile, with
    // the time each took to give its first value.
    close();
    await new Promise((resolve) => setTimeout(resolve, 300));
    hosts = [];
    const original = window.getComputedStyle;
    const styleReads = { count: 0, ms: 0 };
    window.getComputedStyle = function (this: Window, ...args: Parameters<typeof getComputedStyle>) {
      const start = performance.now();
      const style = original.apply(this, args);
      void style.overflowY;
      styleReads.ms += performance.now() - start;
      styleReads.count += 1;
      return style;
    } as typeof getComputedStyle;
    const reopening = watch();
    const reopenStart = performance.now();
    close = review();
    const mounted = performance.now() - reopenStart;
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const shown = performance.now() - reopenStart;
    const read = await reopening.settled(() => visible().length > 0 && visible().every(highlighted), 500, 60_000);
    window.getComputedStyle = original;
    result.reopen = { mount: Math.round(mounted), shown: Math.round(shown), ...read, styleReads: { count: styleReads.count, ms: Math.round(styleReads.ms) } };
  }
  if (flag("scroll")) {
    // The reader pages down through the whole review, four screens every 100 ms.
    const reading = watch();
    const scrollStart = performance.now();
    while (scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1) {
      scroller.scrollTop += 4 * scroller.clientHeight;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const pages = Math.round((performance.now() - scrollStart) / 100);
    const read = await reading.settled(() => hosts.filter((host) => host.querySelector("diffs-container")).every(highlighted), 500, 60_000);
    result.scroll = { pages, ...read };
  }
  const pool = (highlight as unknown as { diffWorkers?: () => unknown }).diffWorkers?.() as unknown as { isWorkingPool(): boolean; workersFailed: boolean; initialized: unknown } | undefined;
  if (pool) result.workers = { working: pool.isWorkingPool(), failed: pool.workersFailed, initialized: String(pool.initialized) };
  finish({ engine: (highlight as unknown as { highlighterType?: () => string }).highlighterType?.() ?? "shiki-js", ...timing, allDrawnHighlighted: allDrawn, drawn: hosts.filter((host) => host.querySelector("diffs-container")).length, highlightedFiles: hosts.filter(highlighted).length });
}

/** Changes every diff's styles once all are drawn, as a new target or regions do. */
async function rerenderScenario() {
  const files = parsePatchFiles(bigPatch(Number(params.get("count") ?? 200))).flatMap((parsed) => parsed.files);
  const [css, setCss] = createSignal("");
  const hosts: HTMLElement[] = [];
  render(
    () => (
      <div style={{ height: "100vh", overflow: "auto" }}>
        <For each={files}>
          {(file) => (
            <section ref={(element: HTMLElement) => hosts.push(element)}>
              <Diff file={file} css={css()} />
            </section>
          )}
        </For>
      </div>
    ),
    root,
  );
  await watch().settled(() => hosts.every(highlighted), 1000);
  const watcher = watch();
  const start = performance.now();
  setCss("[data-line]{outline:0}");
  flush();
  // The layout the next paint needs.
  void document.body.offsetHeight;
  const update = performance.now() - start;
  const timing = await watcher.settled(() => true);
  finish({ update: Math.round(update), ...timing });
}

function excerptScenario() {
  const files = parsePatchFiles(bigPatch()).flatMap((parsed) => parsed.files);
  const r = random(3);
  const start = performance.now();
  let lines = 0;
  for (const file of files) {
    const last = file.hunks.at(-1);
    const end = last ? last.additionStart + last.additionCount : 1;
    const ranges = Array.from({ length: 5 }, () => {
      const start = r.int(1, end);
      return { start, end: start + r.int(0, 40) };
    });
    lines += excerptFile(file, ranges)?.additionLines.length ?? 0;
  }
  finish({ excerpt: Math.round(performance.now() - start), lines });
}

async function chatScenario() {
  const count = Number(params.get("count") ?? 2000);
  const state = longChat(count);
  const actions = { send() {}, steer() {}, stop() {}, answer() {}, queueEdit() {}, queueRemove() {}, queueResume() {} };
  const watcher = watch();
  const start = performance.now();
  const AgentChat = chat.AgentChat;
  render(
    () => (
      <div style={{ height: "100vh", display: "flex", "flex-direction": "column" }}>
        <AgentChat state={state} actions={actions} renderText={(text) => <Markdown content={text()} />} />
      </div>
    ),
    root,
  );
  const mounted = performance.now() - start;
  // A layout of the whole chat, as the browser does before the first paint.
  document.body.getBoundingClientRect();
  void document.body.offsetHeight;
  const laidOut = performance.now() - start;
  const timing = await watcher.settled(() => true);
  // Typing in the composer: each keystroke resizes the box, which may lay out the whole chat.
  const field = root.querySelector("textarea")!;
  const typeStart = performance.now();
  for (let i = 1; i <= 20; i += 1) {
    field.value = "x".repeat(i * 7);
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    flush();
    void document.body.offsetHeight;
  }
  const keystroke = (performance.now() - typeStart) / 20;
  finish({ items: count, articles: root.querySelectorAll("article").length, mounted: Math.round(mounted), laidOut: Math.round(laidOut), keystroke: Math.round(keystroke), ...timing });
}

/** Opens one file, as a page's first Diff: how long until its code shows colored, cold or after warmHighlighter. */
async function firstScenario() {
  const files = parsePatchFiles(bigPatch(Number(params.get("count") ?? 200))).flatMap((parsed) => parsed.files);
  const file = files.find((item) => item.name.endsWith(params.get("ext") ?? ".ts"))!;
  const engine = params.get("engine") ?? undefined;
  if (engine) (api.configureHighlighter as (options: unknown) => void)({ engine });
  if (flag("warm")) {
    const warmStart = performance.now();
    await (api.warmHighlighter as (options: unknown) => Promise<void>)({ paths: [file.name] });
    result.warm = Math.round(performance.now() - warmStart);
  }
  // `held` is when the code first shows colored, from the Diff's mount.
  const watcher = watch();
  let host!: HTMLElement;
  render(() => <section ref={(element: HTMLElement) => (host = element)}><Diff file={file} /></section>, root);
  const timing = await watcher.settled(() => highlighted(host), 300);
  finish({ file: file.name, lines: file.additionLines.length, engine: (highlight as unknown as { highlighterType?: () => string }).highlighterType?.() ?? "shiki-js", ...timing });
}

/** A reply an agent streams: a heading, paragraphs, a list, a code block, and a closing paragraph. */
const REPLY = [
  "## What I changed",
  "",
  "The cache kept entries past their limit when the window was empty, so I read the handler and the store it calls before changing anything.",
  "",
  "- `cacheLimit` now checks the window first",
  "- `storeEvent` keeps the count it read",
  "- `parseToken` drops the stale entry",
  "",
  "```ts",
  "export function cacheLimit(window: number[], limit: number): boolean {",
  "  if (window.length === 0) return false;",
  "  return window.length > limit;",
  "}",
  "```",
  "",
  "The tests pass now. Next I will run the full suite and look at the logs again, since the limit was off by one when the window was empty.",
].join("\n");

/**
 * Streams REPLY in `chunks` pieces into a Markdown inside StreamingText inside a Thread, as
 * AgentChat draws a reply, and counts what each chunk changes on the page: nodes added and removed
 * and text changed. With the first paragraph's first words selected, it says on which chunks the
 * selection was lost.
 */
async function streamScenario() {
  const chunks = Number(params.get("chunks") ?? 30);
  const [text, setText] = createSignal("");
  const { Thread, StreamingText } = chat as unknown as { Thread: (props: Record<string, unknown>) => JSX.Element; StreamingText: (props: Record<string, unknown>) => JSX.Element };
  render(
    () => (
      <div style={{ height: "100vh", display: "flex", "flex-direction": "column" }}>
        <Thread label="Conversation">
          <StreamingText streaming>
            <Markdown content={text()} />
          </StreamingText>
        </Thread>
      </div>
    ),
    root,
  );
  const size = Math.ceil(REPLY.length / chunks);
  const counts: number[] = [];
  const lost: number[] = [];
  let selected: Text | null = null;
  let changes = 0;
  const count = (records: MutationRecord[]) => {
    // A node added or removed counts with every node inside it.
    const size = (node: Node) => 1 + (node instanceof Element ? node.querySelectorAll("*").length : 0);
    for (const record of records) {
      for (const node of [...record.addedNodes, ...record.removedNodes]) changes += size(node);
      if (record.type === "characterData") changes += 1;
    }
  };
  const observer = new MutationObserver(count);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  const watcher = watch();
  for (let chunk = 1; chunk <= chunks; chunk += 1) {
    setText(REPLY.slice(0, chunk * size));
    flush();
    await new Promise((resolve) => setTimeout(resolve, 16));
    count(observer.takeRecords());
    counts.push(changes);
    changes = 0;
    const selection = document.getSelection()!;
    if (selected && (!selected.isConnected || selection.rangeCount === 0 || selection.getRangeAt(0).startContainer !== selected)) lost.push(chunk);
    // Select the first words of the first paragraph once it shows, and again after a loss.
    const paragraph = root.querySelector(".pt-markdown p")?.firstChild;
    if (paragraph instanceof Text && paragraph.length >= 9 && (!selected || lost.at(-1) === chunk)) {
      selected = paragraph;
      const range = document.createRange();
      range.setStart(paragraph, 0);
      range.setEnd(paragraph, 9);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }
  observer.disconnect();
  const timing = await watcher.settled(() => true, 300);
  const total = counts.reduce((sum, count) => sum + count, 0);
  finish({ chunks, perChunk: Math.round(total / chunks), max: Math.max(...counts), counts: counts.join(","), selectionLost: lost.join(","), ...timing });
}

/**
 * Switches one Diff from a small file to a big new file (`lines`, default 4078), as a review page
 * does when the reader picks the biggest file in its list: how long the main thread is held, and
 * when the big file's last line is on the page and colored.
 */
async function switchScenario() {
  const small = parsePatchFiles(newFilePatch(40, "ts", 9)).flatMap((parsed) => parsed.files)[0];
  const big = parsePatchFiles(newFilePatch(Number(params.get("lines") ?? 4078))).flatMap((parsed) => parsed.files)[0];
  const engine = params.get("engine") ?? undefined;
  if (flag("workers")) {
    const { default: DiffWorker } = await import("@pierre/diffs/worker/worker-portable.js?worker&inline");
    (api.configureHighlighter as (options: unknown) => void)({ engine, workers: { create: () => new DiffWorker() } });
  } else if (engine) (api.configureHighlighter as (options: unknown) => void)({ engine });
  const [file, setFile] = createSignal(small);
  let host!: HTMLElement;
  const layout = (params.get("layout") ?? "split") as "split" | "unified";
  render(
    () => (
      <div style={{ height: "100vh", overflow: "auto" }}>
        <section ref={(element: HTMLElement) => (host = element)}>
          <Diff file={file()} layout={layout} {...(flag("tokens") ? { onTokens: () => {} } : {})} />
        </section>
      </div>
    ),
    root,
  );
  await watch().settled(() => highlighted(host), 500);
  const shadow = () => host.querySelector("diffs-container")?.shadowRoot;
  const last = big.additionLines.length;
  const lastLine = () => shadow()?.querySelector(`[data-line="${last}"]`);
  const watcher = watch();
  const start = performance.now();
  setFile(big);
  flush();
  const returned = performance.now() - start;
  let firstShown: number | null = null;
  const timing = await watcher.settled(() => {
    if (firstShown === null && shadow()?.querySelector(`[data-line="1"]`) && file() === big) firstShown = Math.round(performance.now() - start);
    return !!lastLine() && highlighted(host);
  }, 1000);
  finish({ lines: last, layout, returned: Math.round(returned), firstShown, ...timing, rows: shadow()?.querySelectorAll("[data-line]").length ?? 0 });
}

const scenarios: Record<string, () => unknown> = { switch: switchScenario, stream: streamScenario, first: firstScenario, diff: diffScenario, rerender: rerenderScenario, excerpt: excerptScenario, chat: chatScenario };
void Promise.resolve(scenarios[scenario]?.()).catch((error) => finish({ error: String(error?.stack ?? error) }));
