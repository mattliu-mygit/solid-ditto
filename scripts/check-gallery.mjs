// Serves the gallery, opens its chat, core, and viz pages in Chromium and WebKit, runs axe (color
// contrast included, which jsdom can't check), drives the keyboard paths, and saves screenshots.
// Usage: node scripts/check-gallery.mjs [screenshot-dir]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright";
import { createServer } from "vite";

const out = process.argv[2] ?? "/tmp";
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const server = await createServer({ server: { port: 5191, strictPort: true }, logLevel: "error" });
await server.listen();
const url = "http://localhost:5191/gallery/index.html";
const coreUrl = "http://localhost:5191/gallery/core.html";
const vizUrl = "http://localhost:5191/gallery/viz.html";
let failed = false;
const fail = (message) => {
  failed = true;
  console.log(`FAIL ${message}`);
};
/**
 * Rows whose marks reach past their plot's grid column, as "figure / row: 5px". A dot at an axis end
 * is centered on the end, so the plot must leave room for half of it before the label or the value.
 */
const markOverflows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".dt-row :is(.dt-track, .dt-dist-track)")].flatMap((track) => {
      const box = track.getBoundingClientRect();
      const style = getComputedStyle(track);
      const [left, right] = [box.left - parseFloat(style.marginLeft), box.right + parseFloat(style.marginRight)];
      const past = Math.max(0, ...[...track.querySelectorAll("path, circle, rect, line")].map((mark) => {
        const at = mark.getBoundingClientRect();
        return Math.max(left - at.left, at.right - right);
      }));
      if (past <= 0.5) return [];
      const view = track.closest(".dt-view");
      const figure = `${view?.querySelector(".dt-title")?.textContent?.trim()} (${view?.getAttribute("data-mode")})`;
      const row = track.closest(".dt-row")?.getAttribute("aria-label")?.split(":")[0];
      return [`${figure} / ${row}: ${past.toFixed(1)}px`];
    }),
  );

/**
 * How far the page grows past its content when text drawn only for screen readers sits in a host's
 * scroller with no positioned ancestor, as in a side panel: a clone of a compact view (its picker
 * labels) and each visually hidden class, below a spacer taller than the page. A hidden element laid
 * out where it would sit in the flow escapes the scroller and makes the whole page scroll.
 */
const hiddenTextEscapes = (page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const before = root.scrollHeight;
    const scroller = document.createElement("div");
    scroller.style.cssText = "block-size: 100px; overflow: auto";
    const spacer = document.createElement("div");
    spacer.style.blockSize = `${before + 1000}px`;
    const view = document.querySelector('.dt-view[data-mode="compact"]:has(.dt-sr-only)')?.cloneNode(true);
    const spans = ["sc-visually-hidden", "pt-visually-hidden"].map((name) => Object.assign(document.createElement("span"), { className: name, textContent: name }));
    scroller.append(spacer, ...(view ? [view] : []), ...spans);
    document.body.prepend(scroller);
    const grew = root.scrollHeight - before - 100;
    const unstyled = [...scroller.querySelectorAll(".dt-sr-only, .sc-visually-hidden, .pt-visually-hidden")].filter((el) => getComputedStyle(el).position !== "absolute").length;
    scroller.remove();
    return { grew, view: Boolean(view), unstyled };
  });

/**
 * axe's rules that need the whole page, which the other runs leave out by taking one theme's part
 * of it: every part inside a landmark ("region"), as an open menu's list and SplitPane's border
 * must be; a widget's name starts with its visible text ("label-content-name-mismatch",
 * experimental, so named here); and the keyboard reaches each part that scrolls, as a Diff's columns
 * of code ("scrollable-region-focusable"). Pierre's shadow DOM included.
 */
async function wholePageViolations(page) {
  return page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: "rule", values: ["region", "label-content-name-mismatch", "scrollable-region-focusable", "aria-command-name"] } });
    return result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
  });
}

/**
 * What forced colors (Windows' contrast themes) would hide: they draw no backgrounds or shadows, so a
 * status dot, a selected row's bar, a highlighted menu item, or a Diff's added line drawn only that
 * way vanishes. Each check flips one state on the page (hides a dot, takes a row's aria-current
 * away, makes an added line a context line) and fails when the pixels where it shows don't change.
 * Playwright's emulation sets the media query in both engines, but only Chrome draws in forced
 * colors; WebKit draws the page's own colors, so there the checks show only that Ditto's rules for
 * the mode keep each state visible. Chrome sometimes leaves part of a page drawn in its own colors
 * after the emulation starts, so each page emulates after it loads, and Chrome first checks that a
 * red square on the page draws nothing.
 */
async function checkForcedColors(browser, name) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const missing = [];
  const frame = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  /** Whether running flip (then flipping back) changes the pixels in what's box, in viewport pixels. */
  const shows = async (what, box, flip) => {
    const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.max(1, Math.ceil(box.width)), height: Math.max(1, Math.ceil(box.height)) };
    // The pixels once two frames in a row draw the same, so a list still opening or a caret's blink
    // isn't taken for the state's change.
    const settled = async () => {
      let last = await page.screenshot({ clip });
      for (let tries = 0; tries < 10; tries += 1) {
        await frame();
        const next = await page.screenshot({ clip });
        if (next.equals(last)) return next;
        last = next;
      }
      return last;
    };
    const before = await settled();
    await flip(true);
    const after = await settled();
    await flip(false);
    await frame();
    if (before.equals(after)) missing.push(what);
  };
  /** The box of the element sel finds, inside the shadow roots of the hosts shadow finds with shadow, scrolled into view unless still. */
  const boxOf = (sel, shadow = null, still = false) =>
    page.evaluate(([sel, shadow, still]) => {
      const roots = shadow ? [...document.querySelectorAll(shadow)].map((host) => host.shadowRoot) : [document];
      const el = roots.map((root) => root.querySelector(sel)).find(Boolean);
      if (!still) el.scrollIntoView({ block: "center" });
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }, [sel, shadow, still]);
  /** Sets attr on the element sel finds (maybe in a shadow root) to on's value, then back to off's; null removes it. */
  const attrFlip = (sel, attr, [on, off], shadow = null) => {
    let el;
    return (flipped) =>
      page.evaluate(([sel, attr, value, shadow, first]) => {
        const roots = shadow ? [...document.querySelectorAll(shadow)].map((host) => host.shadowRoot) : [document];
        // The same element both times, though the attribute sel matched it by is gone.
        if (first) window.__flipped = roots.map((root) => root.querySelector(sel)).find(Boolean);
        if (value === null) window.__flipped.removeAttribute(attr);
        else window.__flipped.setAttribute(attr, value);
      }, [sel, attr, flipped ? on : off, shadow, flipped]);
  };
  const load = async (url, ready) => {
    await page.emulateMedia({ forcedColors: "none" });
    await page.goto(url);
    await ready();
    await page.emulateMedia({ forcedColors: "active" });
    await frame();
    if (name !== "chromium") return true;
    // A red square draws nothing in forced colors; if it draws, Chrome isn't drawing in them.
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<div id="forced-probe" style="position:fixed;inset:0 auto auto 0;inline-size:16px;block-size:16px;background:rgb(255,0,0)"></div>'));
    const probe = await page.screenshot({ clip: { x: 0, y: 0, width: 16, height: 16 } });
    await page.evaluate(() => document.getElementById("forced-probe").remove());
    await frame();
    const blank = await page.screenshot({ clip: { x: 0, y: 0, width: 16, height: 16 } });
    if (!probe.equals(blank)) fail(`${name} forced colors: Chrome drew ${url} in the page's own colors`);
    return probe.equals(blank);
  };

  if (await load(`${coreUrl}?theme=light`, () => page.getByRole("heading", { name: "Diff", exact: true }).waitFor())) {
    // A status dot of each status, filled, and running work as a ring, unlike them.
    const dots = [];
    for (const status of ["error", "attention", "success", "running"]) {
      const sel = `section[aria-labelledby="status-heading"] .pt-status-dot[data-status="${status}"]`;
      const box = await boxOf(sel);
      await shows(`the ${status} StatusDot`, box, (on) => page.evaluate(([sel, on]) => (document.querySelector(sel).style.visibility = on ? "hidden" : ""), [sel, on]));
      dots.push(await page.screenshot({ clip: box }));
    }
    if (dots[3].equals(dots[1])) missing.push("running's StatusDot, unlike attention's");
    // The selected ListRow's bar, and a current SelectableList row's.
    const row = await boxOf('.pt-list-row[aria-current="true"]');
    await shows("the selected ListRow's bar", { ...row, width: 4 }, attrFlip('.pt-list-row[aria-current="true"]', "aria-current", ["false", "true"]));
    const item = await boxOf(".pt-selectable-row");
    await shows("a current SelectableList row's bar", { ...item, width: 4 }, attrFlip(".pt-selectable-row", "aria-current", ["true", null]));
    // A Diff's added and deleted lines, unified, against the same line as context, and each other.
    await page.getByRole("button", { name: "Unified" }).click();
    await page.waitForFunction(() => document.querySelector("diffs-container")?.shadowRoot?.querySelector("[data-unified] [data-line-type=change-addition][data-line]"));
    const signs = [];
    for (const type of ["change-addition", "change-deletion"]) {
      const sel = `[data-line-type=${type}][data-line]`;
      const line = await boxOf(sel, "diffs-container");
      const sign = { ...line, width: 12 };
      await shows(`a Diff's ${type} line`, sign, attrFlip(sel, "data-line-type", ["context", type], "diffs-container"));
      signs.push(await page.screenshot({ clip: sign }));
    }
    if (signs[0].equals(signs[1])) missing.push("a Diff's added line, unlike a deleted one");
    await page.getByRole("button", { name: "Split" }).click();
    // A mark's line numbers: line 11 of the decorated Diff's mark, against unmarked line 13.
    const decorated = 'section[aria-labelledby="decorated-heading"] diffs-container';
    await page.waitForFunction((host) => document.querySelector(host)?.shadowRoot?.querySelector("[data-additions] [data-column-number='13']"), decorated);
    const plain = await boxOf("[data-additions] [data-column-number='13']", decorated);
    const marked = await boxOf("[data-additions] [data-column-number='11']", decorated, true);
    const strip = (box) => page.screenshot({ clip: { x: Math.floor(box.x), y: Math.floor(box.y), width: 3, height: Math.floor(box.height) } });
    if ((await strip(marked)).equals(await strip(plain))) missing.push("a Diff mark's line numbers");
    // A highlighted menu item.
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Skip PR" }).hover();
    await page.waitForFunction(() => document.querySelector(".pt-menu-item[data-highlighted]"));
    await shows("a highlighted menu item", await boxOf(".pt-menu-item[data-highlighted]"), attrFlip(".pt-menu-item[data-highlighted]", "data-highlighted", [null, ""]));
    await page.keyboard.press("Escape");
  }

  if (await load(url, () => page.getByRole("log").first().waitFor())) {
    // The streaming cursor, the line between a SplitPane's panes, and ChatHistory's active chat.
    await shows("StreamingText's cursor", await boxOf("[data-sc-cursor]"), attrFlip("[data-sc-cursor]", "data-sc-cursor", [null, ""]));
    const handle = await boxOf(".sc-split-handle");
    await shows("SplitPane's line", { ...handle, x: handle.x - 1, width: 3 }, (on) => page.evaluate((on) => (document.querySelector(".sc-split-handle").style.visibility = on ? "hidden" : ""), on));
    await page.getByRole("button", { name: "Chat history" }).first().click();
    await page.getByRole("dialog", { name: "Chat history" }).first().waitFor();
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(() => document.querySelector('.sc-history-item[aria-selected="true"]'));
    await frame();
    await shows("ChatHistory's active chat", await boxOf('.sc-history-item[aria-selected="true"]', null, true), attrFlip('.sc-history-item[aria-selected="true"]', "aria-selected", ["false", "true"]));
    await page.keyboard.press("Escape");
    // The context popover's bar: the part used, against none.
    await page.locator(".sc-context-ring").first().scrollIntoViewIfNeeded();
    await page.locator(".sc-context-ring").first().click();
    await page.locator(".sc-context-popover:not([hidden]) .sc-context-bar").waitFor();
    await frame();
    await shows("the context bar's part used", await boxOf(".sc-context-popover:not([hidden]) .sc-context-bar", null, true), (on) => page.evaluate((on) => {
      const used = document.querySelector(".sc-context-popover:not([hidden]) .sc-context-bar-used");
      if (on) (used.dataset.size = used.style.inlineSize), (used.style.inlineSize = "0%");
      else used.style.inlineSize = used.dataset.size;
    }, on));
    await page.keyboard.press("Escape");
  }

  if (await load(vizUrl, () => page.locator(".dt-heat-cell").first().waitFor())) {
    // A heatmap cell's color, which is its value, and a picked row's bar.
    // The cell of the strongest color; one at the median has none.
    await page.evaluate(() => {
      const strength = (td) => Number(/(\d+)%/.exec(td.style.backgroundColor)?.[1] ?? 0);
      [...document.querySelectorAll(".dt-heat td[style]")].reduce((best, td) => (strength(td) > strength(best) ? td : best)).setAttribute("data-colored", "");
    });
    await shows("a heatmap cell's color", await boxOf(".dt-heat td[data-colored]"), (on) => page.evaluate((on) => {
      const td = document.querySelector(".dt-heat td[data-colored]");
      if (on) (td.dataset.fill = td.style.backgroundColor), (td.style.backgroundColor = "transparent");
      else td.style.backgroundColor = td.dataset.fill;
    }, on));
    // A treemap tile's tone, which is its verdict, and the legend's swatch for it.
    await shows("a treemap tile's tone", await boxOf('.dt-tile[data-tone="danger"]'), attrFlip('.dt-tile[data-tone="danger"]', "data-tone", ["neutral", "danger"]));
    await shows("a treemap legend's swatch", await boxOf('.dt-treemap-swatch[data-tone="danger"]'), (on) => page.evaluate((on) => (document.querySelector('.dt-treemap-swatch[data-tone="danger"]').style.visibility = on ? "hidden" : ""), on));
    const picked = await boxOf('.dt-row[aria-pressed="false"]');
    await shows("a picked chart row's bar", { ...picked, width: 4 }, attrFlip('.dt-row[aria-pressed="false"]', "aria-pressed", ["true", "false"]));
  }

  if (missing.length) fail(`${name} forced colors: nothing shows of ${missing.join("; ")}`);
  else console.log(`ok ${name} forced colors: status dots, selected rows' bars, a Diff's signs and mark, a highlighted menu item and chat, the streaming cursor, SplitPane's line, the context bar, a chart's colors and picked row, and a treemap's tones and legend show${name === "chromium" ? "" : " (WebKit draws the page's own colors)"}`);
  await page.close();
}

for (const [name, engine] of [["chromium", chromium], ["webkit", webkit]]) {
  // Chromium through the installed Google Chrome, so the check needs no browser download.
  const browser = await engine.launch(name === "chromium" ? { channel: "chrome" } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  // WebKit reports a ResizeObserver callback that resized again as an error; it isn't one.
  page.on("pageerror", (error) => error.message.startsWith("ResizeObserver loop") || errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto(url);
  await page.getByRole("log").first().waitFor();
  await page.addScriptTag({ content: axeSource });
  // One theme at a time: the gallery draws the same components twice, which would read as duplicate landmarks.
  const violations = await page.evaluate(async () => {
    const found = [];
    for (const mode of ["light", "dark"]) {
      const result = await window.axe.run({ include: [[`[data-theme="${mode}"]`]] }, { rules: { region: { enabled: false } } });
      found.push(...result.violations.map((v) => `${mode} ${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`));
    }
    return found;
  });
  if (violations.length) fail(`${name} axe: ${violations.join("; ")}`);
  else console.log(`ok ${name} axe: no violations, color contrast included`);
  const indexWhole = await wholePageViolations(page);
  if (indexWhole.length) fail(`${name} axe on the whole page: ${indexWhole.join("; ")}`);
  else console.log(`ok ${name} axe on the whole page: landmarks, names that start with their text, and scrolling parts the keyboard reaches`);

  // Keyboard: ⌘↵ queues from the light theme's composer, ↑ in the empty box edits the last queued
  // message, Esc cancels the edit without leaving the editor's text behind.
  const light = page.getByRole("group", { name: "light theme" });
  const box = light.getByRole("textbox", { name: "Question" });
  await box.fill("Is 18 documented anywhere?");
  await box.press(name === "webkit" ? "Meta+Enter" : "Control+Enter");
  const queued = light.getByRole("button", { name: "Is 18 documented anywhere?" });
  if (!(await queued.isVisible())) fail(`${name}: ⌘↵ didn't queue the question`);
  await box.press("ArrowUp");
  const editor = light.getByRole("textbox", { name: "Queued message" });
  await editor.waitFor();
  // The editor takes the focus in the frame after it is drawn.
  const focused = await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Queued message", null, { timeout: 2000 }).then(() => true, () => false);
  if (!focused) fail(`${name}: the queue editor didn't take the focus`);
  await editor.press("Escape");
  if (await editor.count()) fail(`${name}: Esc didn't close the queue editor`);
  // The fold of completed operations closes on Enter and says so.
  const fold = light.getByRole("button", { name: /3 completed operations/ });
  await fold.focus();
  await page.keyboard.press("Enter");
  if ((await fold.getAttribute("aria-expanded")) !== "false") fail(`${name}: Enter didn't fold the steps`);
  await page.keyboard.press("Enter");
  // ChatView while Codex works: ⌘↵ queues the message and keeps the focus in the box; Tab leaves the
  // box with text for Steer, then Stop; Enter steers the message into the conversation; Esc stops
  // and keeps the draft.
  const mod = name === "webkit" ? "Meta" : "Control";
  // WebKit on macOS skips buttons on Tab unless Option is held, as Safari does by default.
  const tab = name === "webkit" ? "Alt+Tab" : "Tab";
  const focusedName = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent?.trim());
  const codex = light.getByRole("textbox", { name: "Message to Codex" });
  await codex.fill("Check the timeout too");
  await codex.press(`${mod}+Enter`);
  if (!(await light.getByRole("button", { name: "Check the timeout too" }).isVisible())) fail(`${name}: ⌘↵ didn't queue the message to Codex`);
  if ((await focusedName()) !== "Message to Codex") fail(`${name}: queueing moved the focus out of the box`);
  await codex.fill("Skip the flaky test");
  await codex.press(tab);
  if ((await focusedName()) !== "Steer") fail(`${name}: Tab from the box with text didn't reach Steer (focus on ${await focusedName()})`);
  await page.keyboard.press(tab);
  if ((await focusedName()) !== "Stop") fail(`${name}: Tab from Steer didn't reach Stop (focus on ${await focusedName()})`);
  await page.keyboard.press(`Shift+${tab}`);
  await page.keyboard.press(`Shift+${tab}`);
  if ((await focusedName()) !== "Message to Codex") fail(`${name}: Shift+Tab from Stop and Steer didn't come back to the box`);
  await codex.press("Enter");
  if (!(await light.getByRole("article", { name: "Your message" }).filter({ hasText: "Skip the flaky test" }).isVisible())) fail(`${name}: Enter didn't steer the message into the conversation`);
  const working = light.getByText("Codex is waiting for you");
  if (!(await working.isVisible())) fail(`${name}: Codex wasn't working before Esc`);
  await codex.fill("Wait, one more thing");
  await codex.press("Escape");
  if (await working.count()) fail(`${name}: Esc in the box didn't stop Codex`);
  if ((await codex.inputValue()) !== "Wait, one more thing") fail(`${name}: Esc cleared the draft`);
  // Send again to start a turn, then stop it from the keyboard through the button: the focus comes back to the box.
  await codex.press("Enter");
  await working.waitFor();
  await codex.focus();
  await page.keyboard.press(tab);
  if ((await focusedName()) !== "Stop") fail(`${name}: Tab from the empty box didn't reach Stop`);
  await page.keyboard.press("Enter");
  if (await working.count()) fail(`${name}: Enter on Stop didn't stop Codex`);
  if ((await focusedName()) !== "Message to Codex") fail(`${name}: after Stop the focus didn't come back to the box (focus on ${await focusedName()})`);
  // AgentChat: Esc in a running chat's box calls stop(); "1 approval and 1 question waiting" moves the focus to the
  // first request's first option, and Enter on it calls answer().
  const agentEntry = (chatName) => light.locator("section.g-section", { has: page.locator(`[data-agent-chat="${chatName}"]`) });
  const runningChat = agentEntry("Running chat");
  await runningChat.getByRole("textbox", { name: "Message", exact: true }).press("Escape");
  if ((await runningChat.locator(".g-note").textContent()) !== "Called stop()") fail(`${name}: Esc in AgentChat's box didn't call stop()`);
  const needsYou = agentEntry("Chat that needs you");
  await needsYou.getByRole("button", { name: "1 approval and 1 question waiting" }).click();
  if ((await focusedName()) !== "Deny") fail(`${name}: AgentChat's "1 approval and 1 question waiting" didn't move the focus to the first one (focus on ${await focusedName()})`);
  await page.keyboard.press("Enter");
  if ((await needsYou.locator(".g-note").textContent()) !== 'Called answer("p1", {"option":"reject"})') fail(`${name}: Enter on an AgentChat approval's option didn't call answer()`);
  // Tab reaches "Deny with guidance…" after the options; Enter opens its box, which takes the focus;
  // "Deny and send" waits for text, then Enter on it calls answer() with the guidance.
  for (let i = 0; i < 3; i++) await page.keyboard.press(tab);
  if ((await focusedName()) !== "Deny with guidance…") fail(`${name}: Tab after an AgentChat approval's options didn't reach "Deny with guidance…" (focus on ${await focusedName()})`);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.closest("label")?.textContent === "What should the agent do instead?", null, { timeout: 2000 }).catch(() => fail(`${name}: AgentChat's guidance box didn't take the focus`));
  const guideSend = needsYou.getByRole("button", { name: "Deny and send" });
  if (!(await guideSend.isDisabled())) fail(`${name}: AgentChat's "Deny and send" is on while the guidance is empty`);
  await page.keyboard.type("Skip caches you can't read");
  await page.keyboard.press(tab);
  await page.keyboard.press("Enter");
  if ((await needsYou.locator(".g-note").textContent()) !== 'Called answer("p1", {"option":"reject","guidance":"Skip caches you can\'t read"})') fail(`${name}: Enter on "Deny and send" didn't call answer() with the guidance`);
  // The open guidance box in both themes passes axe, once the fade-ins it set off (the thread's jump
  // button, as the taller card scrolled the end out of view) have finished.
  await page.getByRole("group", { name: "dark theme" }).locator('[data-agent-chat="Chat that needs you"]').getByRole("button", { name: "Deny with guidance…" }).click();
  // A spinner, such as AgentPicker's while it loads, runs forever, so only animations that end are awaited.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getTiming().iterations !== Infinity).map((animation) => animation.finished)));
  const guideViolations = await page.evaluate(async () => {
    const found = [];
    for (const mode of ["light", "dark"]) {
      const result = await window.axe.run({ include: [[`[data-theme="${mode}"] [data-agent-chat="Chat that needs you"]`]] }, { rules: { region: { enabled: false } } });
      found.push(...result.violations.map((v) => `${mode} ${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`));
    }
    return found;
  });
  if (guideViolations.length) fail(`${name} axe, AgentChat's guidance box open: ${guideViolations.join("; ")}`);
  // A long AgentChat draws its newest 80 rows; scrolled to the top, it draws older rows, the page's
  // older items once every row it holds is drawn, and the row the reader sees stays where it was.
  const longLog = light.locator('[data-agent-chat="Long chat"]').getByRole("log");
  await longLog.scrollIntoViewIfNeeded();
  const longRows = () => longLog.locator("article").count();
  const firstRows = await longRows();
  const olderMoves = [];
  const counts = [firstRows];
  for (let step = 0; step < 8 && counts.at(-1) < 400; step += 1) {
    // Scroll to the top, and note the first row in view before the older rows draw.
    const before = await longLog.evaluate((box) => {
      box.scrollTop = 0;
      const top = box.getBoundingClientRect().top;
      const row = [...box.querySelectorAll("article")].find((article) => article.getBoundingClientRect().bottom > top);
      return { text: row.textContent, offset: row.getBoundingClientRect().top - top };
    });
    // The page reads older items after 300 ms.
    await page.waitForTimeout(700);
    const after = await longLog.evaluate((box, text) => {
      const row = [...box.querySelectorAll("article")].find((article) => article.textContent === text);
      return row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    }, before.text);
    if (Math.abs(after - before.offset) > 2) olderMoves.push(`"${before.text.slice(0, 30)}" moved ${Math.round(after - before.offset)}px`);
    counts.push(await longRows());
  }
  if (firstRows !== 80 || counts.at(-1) !== 400) fail(`${name}: the long AgentChat drew ${counts.join(", ")} rows as it scrolled up, not 80 first and all 400 at the end`);
  else if (olderMoves.length) fail(`${name}: drawing a long AgentChat's older rows moved what the reader sees: ${olderMoves.join("; ")}`);
  else console.log(`ok ${name}: the long AgentChat drew ${counts.join(", ")} rows as it scrolled up, keeping the reader's place`);
  // SplitPane: ArrowLeft widens the chat by 16 pixels, End makes it its widest, and a double-click
  // puts back its default; at 560 pixels the chat stacks and the border is gone.
  const splitBorder = light.getByRole("separator", { name: "Resize the chat" });
  if ((await splitBorder.count()) !== 1) fail(`${name}: the stacked SplitPane still draws its border, or the wide one doesn't`);
  await splitBorder.focus();
  const splitSize = () => splitBorder.getAttribute("aria-valuenow");
  const before = Number(await splitSize());
  await page.keyboard.press("ArrowLeft");
  if (Number(await splitSize()) !== before + 16) fail(`${name}: ArrowLeft on SplitPane's border didn't widen the chat by 16 pixels (${before} to ${await splitSize()})`);
  await page.keyboard.press("End");
  if ((await splitSize()) !== (await splitBorder.getAttribute("aria-valuemax"))) fail(`${name}: End on SplitPane's border didn't make the chat its widest`);
  await splitBorder.dblclick();
  if ((await splitSize()) !== "280") fail(`${name}: a double-click on SplitPane's border didn't put back its default width (${await splitSize()})`);
  // Scrolled halfway through the long page beside it, the chat and its border stay at the top of the
  // view, as tall as it, with the composer in view.
  const stuck = await splitBorder.evaluate((border) => {
    const split = border.closest(".sc-split");
    const pane = split.querySelector(".sc-split-pane");
    split.querySelector(".sc-split-main").scrollIntoView();
    window.scrollBy(0, (split.getBoundingClientRect().height - innerHeight) / 2);
    const [p, b, s] = [pane, border, split].map((el) => el.getBoundingClientRect());
    const composer = pane.querySelector(".sc-composer").getBoundingClientRect();
    return { paneTop: p.top, paneHeight: p.height, borderTop: b.top, borderHeight: b.height, splitTop: s.top, composerBottom: composer.bottom, view: innerHeight };
  });
  if (stuck.splitTop > -100 || Math.abs(stuck.paneTop) > 1 || Math.abs(stuck.borderTop) > 1 || Math.abs(stuck.paneHeight - stuck.view) > 1 || Math.abs(stuck.borderHeight - stuck.view) > 1 || stuck.composerBottom > stuck.view + 1)
    fail(`${name}: scrolled, SplitPane's chat and border don't stay at the top of the view, as tall as it, with the composer in view (${JSON.stringify(stuck)})`);
  // Thread's roveHeaderActions: the messages' Copy buttons are one Tab stop, the newest's, and ↑
  // moves to the one before.
  const rovers = await light.getByRole("log", { name: "Conversation", exact: true }).first().locator(".sc-message-header-actions button").evaluateAll((buttons) => buttons.map((button) => button.tabIndex));
  await light.getByRole("button", { name: "Copy your follow-up" }).focus();
  await page.keyboard.press("ArrowUp");
  const roved = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  if (rovers.join() !== "-1,-1,0" || roved !== "Copy message") fail(`${name}: Thread's header actions aren't one Tab stop that ↑ moves along (${rovers.join()}, ↑ reached ${roved})`);
  else console.log(`ok ${name}: Thread's header actions are one Tab stop that ↑ moves along`);
  // SplitPane's narrow modes at 560 pixels: as tabs, the Chat tab shows the chat in the page's
  // place and ← goes back to Disk with the focus on its tab; as a covering panel, Chat opens the
  // chat over the page with the focus in its box, and Esc closes it and gives the focus back.
  const tabsSplit = light.locator(".sc-split[data-narrow='tabs']");
  await tabsSplit.getByRole("tab", { name: "Chat" }).click();
  const tabbed = await tabsSplit.evaluate((split) => ({ pane: split.querySelector(".sc-split-pane").getBoundingClientRect().height, main: split.querySelector(".sc-split-main").getBoundingClientRect().height }));
  await page.keyboard.press("ArrowLeft");
  const tabFocus = await page.evaluate(() => document.activeElement?.textContent);
  const tabbedBack = await tabsSplit.evaluate((split) => split.querySelector(".sc-split-pane").getBoundingClientRect().height);
  if (!(tabbed.pane > 100 && tabbed.main === 0 && tabFocus === "Disk" && tabbedBack === 0)) fail(`${name}: SplitPane's narrow tabs didn't switch between Disk and Chat with a click and ← (${JSON.stringify({ ...tabbed, tabFocus, tabbedBack })})`);
  else console.log(`ok ${name}: SplitPane's narrow tabs switch with a click and ←`);
  const coverSplit = light.locator(".sc-split[data-narrow='cover']");
  const openChat = coverSplit.getByRole("button", { name: "Chat", exact: true });
  await openChat.click();
  const covered = await coverSplit.evaluate((split) => {
    const [pane, main] = [split.querySelector(".sc-split-pane"), split.querySelector(".sc-split-main")].map((element) => element.getBoundingClientRect());
    const center = document.elementFromPoint(main.left + main.width / 2, Math.max(main.top, 0) + 40);
    return { overMain: Math.abs(pane.left - main.left) < 1 && Math.abs(pane.width - main.width) < 1, onTop: !!center?.closest(".sc-split-pane"), focusInPane: split.querySelector(".sc-split-pane").contains(document.activeElement), inert: split.querySelector(".sc-split-main").inert };
  });
  await page.keyboard.press("Escape");
  const closedFocus = await openChat.evaluate((button) => document.activeElement === button);
  if (!(covered.overMain && covered.onTop && covered.focusInPane && covered.inert && closedFocus)) fail(`${name}: SplitPane's covering pane didn't open over the page with the focus in it, or Esc didn't give the focus back (${JSON.stringify({ ...covered, closedFocus })})`);
  else console.log(`ok ${name}: SplitPane's covering pane opens over the page and Esc gives the focus back`);
  // The side-panel chat, in each theme: the chips on the left, and the compact picker's model text
  // right beside the send button, fit the composer's row at 320 pixels; the permission chip's menu
  // says what Auto and Ask do and switches between them; the context ring's popover breaks the
  // context down and chooses a size it compacts at; the picker's menu opens upward, its end on the
  // text's, with the focus in its search, and chooses; the history searches, opens with Enter, and closes with Esc; the running
  // chat's send button is Stop, with Steer beside it once the box holds text. Each open menu passes
  // axe and is saved as a screenshot of the pane with it.
  const paneShot = async (pane, popup, file) => {
    const boxes = [await pane.boundingBox(), ...(popup ? [await popup.boundingBox()] : [])].filter(Boolean);
    const [x, y] = [Math.min(...boxes.map((b) => b.x)) - 8, Math.min(...boxes.map((b) => b.y)) - 8];
    const clip = { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x + 8, height: Math.max(...boxes.map((b) => b.y + b.height)) - y + 8 };
    await page.screenshot({ path: `${out}/${file}`, clip });
  };
  const paneAxe = (selector) =>
    page.evaluate(async (selector) => {
      const result = await window.axe.run({ include: [[selector]] }, { rules: { region: { enabled: false } } });
      return result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
    }, selector);
  for (const mode of ["light", "dark"]) {
    const theme = page.getByRole("group", { name: `${mode} theme` });
    const idle = theme.locator('[data-side-pane="idle"]');
    const note = theme.locator("section.g-section", { has: page.locator(`[data-side-pane="idle"]`) }).locator(".g-note");
    await idle.scrollIntoViewIfNeeded();
    const row = await idle.locator(".sc-composer-bar").evaluate((bar) => {
      const box = (selector) => bar.querySelector(selector).getBoundingClientRect();
      return {
        height: bar.getBoundingClientRect().height,
        cut: [...bar.querySelectorAll("button")].some((b) => b.getBoundingClientRect().right > bar.getBoundingClientRect().right + 1),
        chipsLeft: box(".sc-composer-toolbar").left - bar.getBoundingClientRect().left,
        modelToSend: box(".sc-composer-send").left - box(".sc-agent-picker-compact button").right,
      };
    });
    if (row.height > 40 || row.cut || row.chipsLeft > 1 || row.modelToSend > 12)
      fail(`${name} ${mode}: the chips, the picker's text right beside the send button, and the send button don't fit one row of the 320-pixel composer (${JSON.stringify(row)})`);
    // The context ring's button sits just left of the model text, muted at 60%.
    const ring = await idle.locator(".sc-composer-bar").evaluate((bar) => {
      const ring = bar.querySelector(".sc-context-ring");
      const model = bar.querySelector(".sc-agent-picker-compact button");
      if (!ring || !model) return { missing: true };
      const [r, m] = [ring.getBoundingClientRect(), model.getBoundingClientRect()];
      return { name: ring.getAttribute("aria-label"), level: ring.getAttribute("data-level"), width: r.width, gap: m.left - r.right };
    });
    if (ring.name !== "Context: 300k of 500k tokens before it compacts" || ring.level !== null || ring.width !== 24 || ring.gap < 0 || ring.gap > 12)
      fail(`${name} ${mode}: the idle side-panel chat's context ring isn't a muted 24-pixel button just left of the model text (${JSON.stringify(ring)})`);
    await paneShot(idle, null, `ditto-side-pane-${name}-${mode}-idle.png`);
    // The permission chip: a menu of Auto and Ask, each with what it does, Auto checked; Ask switches it.
    const permission = idle.getByRole("button", { name: "Permissions: Auto" });
    await permission.click();
    const permissionMenu = idle.locator(".sc-composer-chip-menu .pt-menu");
    const ask = permissionMenu.getByRole("menuitemradio", { name: /^Ask/ });
    await ask.waitFor();
    if ((await permissionMenu.getByRole("menuitemradio", { name: /^Auto/ }).getAttribute("aria-checked")) !== "true" || !(await ask.textContent())?.includes("Asks before anything but reads"))
      fail(`${name} ${mode}: the permission chip's menu doesn't check Auto and say what Ask does`);
    // Highlighted, Ask draws its muted description on the hover fill, which axe checks too.
    await ask.hover();
    if ((await ask.getAttribute("data-highlighted")) === null) fail(`${name} ${mode}: hovering Ask in the permission chip's menu doesn't highlight it`);
    const chipViolations = await paneAxe(`[data-theme="${mode}"] [data-side-pane="idle"]`);
    if (chipViolations.length) fail(`${name} ${mode} axe, the permission menu open: ${chipViolations.join("; ")}`);
    await paneShot(idle, permissionMenu, `ditto-side-pane-${name}-${mode}-chip.png`);
    await ask.click();
    await note.filter({ hasText: "Called permission ask" }).waitFor({ timeout: 2000 }).catch(() => fail(`${name} ${mode}: choosing Ask in the permission chip's menu didn't call onSelect`));
    if ((await idle.getByRole("button", { name: "Permissions: Ask" }).textContent()) !== "Ask") fail(`${name} ${mode}: the permission chip doesn't show Ask once chosen`);
    // The context ring's popover: the line in words, the bar, the turns, and Compacts at, whose 200k it chooses.
    await idle.getByRole("button", { name: /^Context: / }).click();
    const contextPopover = idle.getByRole("dialog", { name: "Context" });
    await contextPopover.waitFor();
    const contextText = await contextPopover.textContent();
    if (!contextText.includes("300k of 500k before it compacts · window 1M") || !contextText.includes("Last turn: 278k read from cache · 18k new · 4k written to cache · 2k output"))
      fail(`${name} ${mode}: the context popover doesn't say the context and the last turn's tokens (${contextText})`);
    if ((await contextPopover.getByRole("radio").count()) !== 6) fail(`${name} ${mode}: the context popover doesn't offer Default and Devin's 5 sizes under Compacts at`);
    const contextViolations = await paneAxe(`[data-theme="${mode}"] [data-side-pane="idle"]`);
    if (contextViolations.length) fail(`${name} ${mode} axe, the context popover open: ${contextViolations.join("; ")}`);
    await paneShot(idle, contextPopover, `ditto-side-pane-${name}-${mode}-context.png`);
    const key = await contextPopover.locator(".sc-context-legend li").allTextContents();
    if (key.join("; ") !== "Used 300k; Left before it compacts 200k; Rest of the window 500k" || !contextText.includes("Default (500k)"))
      fail(`${name} ${mode}: the context bar's key or Default's size isn't there (${key.join("; ")})`);
    await contextPopover.locator(".sc-context-segment").filter({ hasText: /^200k$/ }).click();
    await note.filter({ hasText: '"context_budget":200000' }).waitFor({ timeout: 2000 }).catch(() => fail(`${name} ${mode}: choosing 200k in the context popover didn't set the choice's context_budget`));
    await page.keyboard.press("Escape");
    await contextPopover.waitFor({ state: "hidden", timeout: 2000 }).catch(() => fail(`${name} ${mode}: Esc didn't close the context popover`));
    const trigger = idle.getByRole("button", { name: "Agent: Claude Opus 5.5 Medium Fast" });
    if ((await trigger.textContent()) !== "Opus 5.5 Medium Fast") fail(`${name} ${mode}: the compact picker's text isn't the short model name (${await trigger.textContent()})`);
    await trigger.click();
    const menu = page.locator(`[data-theme="${mode}"] .sc-agent-menu`).first();
    await page.getByRole("menuitemradio", { name: "SWE-2" }).first().waitFor();
    // The positioner starts off the window and moves once Floating UI has measured.
    const triggerBox = await trigger.boundingBox();
    let menuBox = await menu.boundingBox();
    for (let tries = 0; tries < 40 && menuBox.y < 0; tries++) {
      await page.waitForTimeout(25);
      menuBox = await menu.boundingBox();
    }
    // Its end on the text's, unless that would put its start past the window's.
    const endOnText = Math.abs(menuBox.x + menuBox.width - (triggerBox.x + triggerBox.width)) <= 1 || (menuBox.x >= 0 && menuBox.x + menuBox.width > triggerBox.x + triggerBox.width);
    if (menuBox.y + menuBox.height > triggerBox.y + 1 || !endOnText)
      fail(`${name} ${mode}: the picker's menu doesn't open upward with its end on the text's, or as near as the window allows (${JSON.stringify({ menuBox, triggerBox })})`);
    if ((await menu.getByRole("group", { name: "Compacts at" }).count()) !== 0) fail(`${name} ${mode}: the picker's menu still offers Compacts at, which the context popover has`);
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Search models", null, { timeout: 2000 }).catch(() => fail(`${name} ${mode}: the picker's search box didn't take the focus`));
    const menuViolations = await paneAxe(`[data-theme="${mode}"] [data-side-pane="idle"]`);
    if (menuViolations.length) fail(`${name} ${mode} axe, the compact picker open: ${menuViolations.join("; ")}`);
    await paneShot(idle, menu, `ditto-side-pane-${name}-${mode}-picker.png`);
    await menu.getByRole("menuitemradio", { name: "SWE-2" }).click();
    await note.filter({ hasText: '"model":"swe-2-medium"' }).waitFor({ timeout: 2000 }).catch(() => fail(`${name} ${mode}: choosing SWE-2 in the compact picker didn't call onChoose`));
    await page.keyboard.press("Escape");
    if ((await focusedName()) !== "Agent: SWE-2 Medium") fail(`${name} ${mode}: Esc in the compact picker didn't give the focus back to its button (focus on ${await focusedName()})`);
    // The history: open, search, Enter; then open again for axe and the screenshot, and Esc.
    const history = idle.getByRole("button", { name: "Chat history" });
    await history.click();
    const search = idle.getByRole("combobox", { name: "Search chats" });
    await search.waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Search chats", null, { timeout: 2000 }).catch(() => fail(`${name} ${mode}: the history's search box didn't take the focus`));
    await page.keyboard.type("cargo");
    await page.keyboard.press("Enter");
    if ((await note.textContent()) !== 'Called onOpen("h2")') fail(`${name} ${mode}: Enter on the history's search didn't open the matching chat (${await note.textContent()})`);
    if ((await focusedName()) !== "Chat history") fail(`${name} ${mode}: opening a chat didn't give the focus back to the history button`);
    await history.click();
    await search.waitFor();
    const historyViolations = await paneAxe(`[data-theme="${mode}"] [data-side-pane="idle"]`);
    if (historyViolations.length) fail(`${name} ${mode} axe, the history open: ${historyViolations.join("; ")}`);
    await paneShot(idle, idle.locator(".sc-history"), `ditto-side-pane-${name}-${mode}-history.png`);
    await page.keyboard.press("Escape");
    if (await idle.locator(".sc-history").count()) fail(`${name} ${mode}: Esc didn't close the history`);
    // The running chat: Stop alone, then Steer and Stop with text.
    const running = theme.locator('[data-side-pane="running"]');
    await running.scrollIntoViewIfNeeded();
    const buttons = () => running.locator(".sc-composer-send button").evaluateAll((all) => all.map((b) => b.textContent));
    if ((await running.locator(".sc-context-ring").getAttribute("data-level")) !== "warning") fail(`${name} ${mode}: the running side-panel chat's context ring, at 92%, isn't in the warning color`);
    if ((await buttons()).join() !== "Stop") fail(`${name} ${mode}: the running side-panel chat's send button isn't Stop (${await buttons()})`);
    await running.getByRole("textbox", { name: "Message", exact: true }).fill("Skip ~/Library");
    if ((await buttons()).join() !== "Steer,Stop") fail(`${name} ${mode}: with text, the running chat doesn't show Steer beside Stop (${await buttons()})`);
    await paneShot(running, null, `ditto-side-pane-${name}-${mode}-running.png`);
    // A new chat's ring, before any turn reports: empty, and its popover offers Compacts at already.
    const fresh = theme.locator('[data-side-pane="new"]');
    await fresh.scrollIntoViewIfNeeded();
    await fresh.getByRole("button", { name: "Context: no turn has reported yet" }).click();
    const freshPopover = fresh.getByRole("dialog", { name: "Context" });
    await freshPopover.waitFor();
    const freshText = await freshPopover.textContent();
    if (!freshText.includes("No turn has reported its context yet.") || !freshText.includes("Default (500k)") || (await freshPopover.getByRole("radio").count()) !== 6)
      fail(`${name} ${mode}: the new chat's empty ring doesn't say no turn has reported and offer Default (500k) and Devin's 5 sizes (${freshText})`);
    const freshViolations = await paneAxe(`[data-theme="${mode}"] [data-side-pane="new"]`);
    if (freshViolations.length) fail(`${name} ${mode} axe, the new chat's context popover open: ${freshViolations.join("; ")}`);
    await paneShot(fresh, freshPopover, `ditto-side-pane-${name}-${mode}-new-context.png`);
    await page.keyboard.press("Escape");
    await freshPopover.waitFor({ state: "hidden", timeout: 2000 }).catch(() => fail(`${name} ${mode}: Esc didn't close the new chat's context popover`));
    // An approval whose title is a long path wraps inside the 320-pixel column: the card stays in the
    // conversation, and its contents are no wider than the card.
    const approvalPane = theme.locator('[data-side-pane="approval"]');
    await approvalPane.scrollIntoViewIfNeeded();
    const card = await approvalPane.evaluate((el) => {
      const article = el.querySelector(".sc-approval");
      const box = article.getBoundingClientRect();
      const column = el.querySelector(".sc-thread, [role='log']").getBoundingClientRect();
      return { card: Math.round(box.width), contents: article.scrollWidth, past: Math.round(box.right - column.right) };
    });
    if (card.contents > card.card + 0.5 || card.past > 0.5) fail(`${name} ${mode}: at 320 pixels the approval with a long path doesn't fit its column (${JSON.stringify(card)})`);
    await paneShot(approvalPane, null, `ditto-side-pane-${name}-${mode}-approval.png`);
    // The composer's row at 320 and 240 pixels, idle and with a long permission chip, in AgentChat and
    // in a page's own Composer with the exported ContextRing before the picker in toolbarEnd: the
    // chips, the context ring, the picker's button, and Send stay inside the row and off each other,
    // the long chip's words ending in "…" rather than pushing the ring and the picker over it and Send.
    for (const pane of ["idle", "new", "long-chip", "composer-ring"]) {
      const side = theme.locator(`[data-side-pane="${pane}"]`);
      await side.scrollIntoViewIfNeeded();
      for (const width of [320, 240]) {
        const fit = await side.evaluate((el, width) => {
          el.style.inlineSize = `${width}px`;
          const bar = el.querySelector(".sc-composer-bar");
          const row = bar.getBoundingClientRect();
          const controls = [...bar.querySelectorAll(".sc-composer-toolbar .sc-composer-chip, .sc-context-ring, .sc-agent-picker-compact button, .sc-composer-send button")];
          const boxes = controls.map((c) => [c.getAttribute("aria-label") ?? c.textContent, c.getBoundingClientRect()]);
          const problems = [];
          for (const [label, b] of boxes) {
            if (b.left < row.left - 0.5 || b.right > row.right + 0.5) problems.push(`${label} leaves the row`);
            if (b.width < 20) problems.push(`${label} is ${b.width.toFixed(0)} pixels wide`);
          }
          for (const [i, [a, p]] of boxes.entries())
            for (const [b, q] of boxes.slice(i + 1))
              if (p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5) problems.push(`${a} covers ${b}`);
          const chip = bar.querySelector(".sc-composer-chip-menu .sc-composer-chip-text");
          const model = bar.querySelector(".sc-agent-picker-compact button").getBoundingClientRect();
          const result = { problems, ring: !!bar.querySelector(".sc-composer-toolbar-end .sc-context-ring"), chipCut: chip.scrollWidth > chip.clientWidth, modelWidth: model.width, modelToSend: bar.querySelector(".sc-composer-send").getBoundingClientRect().left - model.right };
          el.style.inlineSize = "";
          return result;
        }, width);
        if (fit.problems.length || fit.modelWidth < 48 || fit.modelToSend > 12 || (!["idle", "new"].includes(pane) && !fit.chipCut) || !fit.ring)
          fail(`${name} ${mode}: the ${pane} composer's row at ${width} pixels doesn't keep the context ring, its controls inside it and off each other, the picker's words beside Send, and a long chip's words cut short (${JSON.stringify(fit)})`);
      }
    }
    await paneShot(theme.locator('[data-side-pane="long-chip"]'), null, `ditto-side-pane-${name}-${mode}-long-chip.png`);
    await paneShot(theme.locator('[data-side-pane="composer-ring"]'), null, `ditto-side-pane-${name}-${mode}-composer-ring.png`);
  }
  // The routing picker, in each theme, its button at the window's bottom as a composer's is: the
  // row lists Auto first, chosen, with Codex disabled and why as its title, and the product's
  // efforts before Auto's. The compact menu opens upward inside the window with Route, Routes by,
  // and the AIs, which say a new one applies from the next turn, and no search or models while
  // Auto is chosen; Codex can't be chosen and says why. Balanced calls onProfile; Devin calls
  // onSwitchAi and closes the menu, which opens again inside the window with Devin's whole list,
  // no profiles, and the product's Auto still checked. Each open menu passes axe and is saved.
  for (const mode of ["light", "dark"]) {
    const theme = page.getByRole("group", { name: `${mode} theme` });
    const pane = theme.locator("[data-routing-picker]");
    const note = theme.locator("section.g-section", { has: page.locator("[data-routing-picker]") }).locator(".g-note");
    const where = `${name} ${mode} routing picker`;
    const row = await pane.locator('select[aria-label="AI"]').evaluate((select) => ({
      value: select.value,
      options: [...select.options].map((o) => `${o.textContent}${o.disabled ? ` (disabled: ${o.title})` : ""}`),
      models: select.closest("[role=group]").querySelectorAll('select[aria-label="Model"]').length,
      efforts: [...select.closest("[role=group]").querySelectorAll('select[aria-label="Effort"] option')].map((o) => o.textContent),
    }));
    if (row.value !== "auto" || row.options.join() !== "Auto,Claude Code,Codex (disabled: Not signed in: run codex login),Devin" || row.models !== 0 || row.efforts.join() !== "Auto,Provider default,Low,Medium,High")
      fail(`${where}: the row doesn't choose Auto first, disable Codex with why, hide the models, and list the product's efforts before Auto's (${JSON.stringify(row)})`);
    const trigger = pane.getByRole("button", { name: "Agent: Auto · Best fit" });
    if ((await trigger.getAttribute("title")) !== "Last turn: Auto ran Claude Code at High effort") fail(`${where}: the compact button's tooltip isn't auto.detail (${await trigger.getAttribute("title")})`);
    const menu = pane.locator(".sc-agent-menu");
    const openMenu = async (label) => {
      await pane.getByRole("button", { name: label }).evaluate((button) => button.scrollIntoView({ block: "end" }));
      await page.waitForTimeout(50);
      await pane.getByRole("button", { name: label }).click();
      await menu.getByRole("menuitemradio", { name: "Devin" }).waitFor();
      // Placed once Floating UI has measured, and the chosen row scrolled to then.
      await page.waitForTimeout(200);
      return menu.evaluate((panel) => {
        const box = (el) => el.getBoundingClientRect();
        const button = box(panel.closest(".sc-agent-picker-compact").querySelector("button"));
        const list = panel.querySelector(".sc-agent-menu-list");
        return {
          top: box(panel).top,
          bottom: box(panel).bottom,
          left: box(panel).left,
          right: box(panel).right,
          overButton: box(panel).bottom <= button.top + 1,
          inside: box(panel).top >= 8 - 0.5 && box(panel).left >= 0 && box(panel).right <= innerWidth && box(panel).bottom <= innerHeight,
          footerWhole: box(list.querySelector(".sc-agent-menu-footer")).bottom <= box(list).bottom + 0.5,
          search: panel.querySelectorAll(".sc-agent-menu-search").length,
          groups: [...panel.querySelectorAll(".sc-agent-menu-group > .sc-agent-menu-label")].map((label) => label.textContent),
          lines: [...panel.querySelectorAll(".sc-agent-menu-line")].map((line) => [...line.querySelectorAll("[role^=menuitem]")].map((item) => `${item.textContent}${item.getAttribute("aria-checked") === "true" ? "*" : ""}`).join(" ")),
        };
      });
    };
    let fit = await openMenu("Agent: Auto · Best fit");
    if (!fit.inside || !fit.overButton || !fit.footerWhole) fail(`${where}: the menu isn't over its button inside the window with Effort and Refresh whole at its bottom (${JSON.stringify(fit)})`);
    if (fit.search !== 0 || fit.groups.join() !== "Route,Routes by,AI · applies from the next turn" || fit.lines.join() !== "Auto* Provider default Low Medium High")
      fail(`${where}: with Auto chosen the menu isn't Route, Routes by, and the AIs, without the search or the models, over the product's efforts and Auto's (${JSON.stringify(fit)})`);
    const codex = menu.getByRole("menuitemradio", { name: "Codex" });
    const codexWhy = await codex.evaluate((item) => ({ disabled: item.getAttribute("aria-disabled"), why: document.getElementById(item.getAttribute("aria-describedby") ?? "")?.textContent }));
    if (codexWhy.disabled !== "true" || codexWhy.why !== "Not signed in: run codex login") fail(`${where}: Codex isn't disabled with why as its description (${JSON.stringify(codexWhy)})`);
    const autoViolations = await paneAxe(`[data-theme="${mode}"] [data-routing-picker]`);
    if (autoViolations.length) fail(`${where} axe, the menu open on Auto: ${autoViolations.join("; ")}`);
    await paneShot(pane, menu, `ditto-routing-picker-${name}-${mode}-auto.png`);
    await menu.getByRole("menuitemradio", { name: "Balanced", exact: true }).click();
    await note.filter({ hasText: 'Called auto.onProfile("balanced")' }).waitFor({ timeout: 2000 }).catch(() => fail(`${where}: Balanced didn't call auto.onProfile`));
    await menu.getByRole("menuitemradio", { name: "Devin" }).click();
    await note.filter({ hasText: 'Called onSwitchAi("devin")' }).waitFor({ timeout: 2000 }).catch(() => fail(`${where}: Devin didn't call onSwitchAi`));
    await menu.waitFor({ state: "hidden", timeout: 2000 }).catch(() => fail(`${where}: choosing Devin didn't close the menu`));
    fit = await openMenu("Agent: Default model · Auto");
    if (!fit.inside || !fit.overButton || !fit.footerWhole) fail(`${where}: on Devin the menu isn't over its button inside the window with Effort and Refresh whole at its bottom (${JSON.stringify(fit)})`);
    if (fit.search !== 1 || !fit.groups.includes("Cognition") || fit.groups.includes("Routes by") || fit.lines[0]?.split(" ")[0] !== "Auto*")
      fail(`${where}: on Devin the menu doesn't search Devin's models, without Auto's profiles, with the product's Auto still checked (${JSON.stringify(fit)})`);
    const devinViolations = await paneAxe(`[data-theme="${mode}"] [data-routing-picker]`);
    if (devinViolations.length) fail(`${where} axe, the menu open on Devin: ${devinViolations.join("; ")}`);
    await paneShot(pane, menu, `ditto-routing-picker-${name}-${mode}-devin.png`);
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden", timeout: 2000 }).catch(() => fail(`${where}: Esc didn't close the menu`));
    console.log(`ok ${where}: Auto first with Routes by and the product's efforts, Codex disabled with why, onProfile and onSwitchAi, the menu inside the window`);
  }
  // Action labels keep their whole text.
  const action = light.getByRole("button", { name: "Add as draft comment on config.go:18" });
  const cut = await action.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  if (cut) fail(`${name}: the draft action's label is cut off`);
  if (errors.length) fail(`${name} page errors: ${errors.join("; ")}`);
  else console.log(`ok ${name}: keyboard paths, labels whole, no page errors`);
  await page.screenshot({ path: `${out}/ditto-chat-gallery-${name}.png`, fullPage: true });

  // The side-panel chat alone in a 1020×620 window, 610 pixels wide and the window's height, as
  // Trubbish draws it, with Devin's whole model list. In each theme: the compact picker's menu opens
  // upward and stays in the window, its search at the top, Default under Model, then its models
  // under their makers' names, scrolling with the chosen one in view and the Effort line whole at its bottom; a search keeps
  // one maker, ↓ goes into the list, and Esc empties the search; the context popover and the
  // permission menu fit the window; and the history's panel fits under its button. Each passes
  // axe; the dark ones are saved.
  await page.setViewportSize({ width: 1020, height: 620 });
  for (const mode of ["light", "dark"]) {
    errors.length = 0;
    await page.goto(`${url}?pane=${mode}`);
    await page.addScriptTag({ content: axeSource });
    const trigger = page.getByRole("button", { name: "Agent: Claude Opus 5.5 Medium Fast" });
    await trigger.click();
    const menu = page.locator(".sc-agent-menu");
    await page.getByRole("menuitemradio", { name: "SWE-2" }).waitFor();
    // Placed once Floating UI has measured, and the chosen model scrolled to then.
    await page.waitForTimeout(200);
    const fit = await menu.evaluate((panel) => {
      const box = (el) => el.getBoundingClientRect();
      const list = panel.querySelector(".sc-agent-menu-list");
      const footer = list.querySelector(".sc-agent-menu-footer");
      const chosen = list.querySelector('.sc-agent-menu-models [aria-checked="true"]');
      const lines = [...list.querySelectorAll(".sc-agent-menu-line")];
      const trigger = panel.closest(".sc-agent-picker-compact").querySelector("button");
      return {
        top: box(panel).top,
        bottom: box(panel).bottom,
        overTrigger: box(panel).bottom <= box(trigger).top,
        searchOnTop: box(panel.querySelector(".sc-agent-menu-search")).bottom <= box(list).top + 0.5,
        makers: [...list.querySelectorAll(".sc-agent-menu-models > .sc-agent-menu-label")].map((label) => label.textContent),
        scrolls: list.scrollHeight > list.clientHeight + 1,
        chosen: chosen?.textContent,
        chosenInView: !!chosen && box(chosen).top >= box(list).top && box(chosen).bottom <= box(footer).top,
        lines: lines.map((line) => `${line.querySelector(".sc-agent-menu-label").textContent}: ${line.querySelectorAll("[role^=menuitem]").length}`),
        linesWhole: box(footer).bottom <= box(list).bottom + 0.5 && lines.every((line) => box(line).height < 40),
      };
    });
    if (fit.top < 8 - 0.5 || fit.bottom > 620 || !fit.overTrigger || !fit.searchOnTop) fail(`${name} pane ${mode}: the picker's menu isn't over its button, 8 pixels inside the 620-pixel window, with its search at the top (${JSON.stringify(fit)})`);
    if (fit.makers.join() !== "Model,Anthropic,OpenAI,Google,Cognition,xAI,Other") fail(`${name} pane ${mode}: Devin's models aren't under their makers' names after Default under Model (${fit.makers})`);
    if (!fit.scrolls || fit.chosen !== "Claude Opus 5.5" || !fit.chosenInView) fail(`${name} pane ${mode}: the menu of Devin's models doesn't scroll with the chosen one in view (${JSON.stringify(fit)})`);
    if (fit.lines.join() !== "Effort: 6" || !fit.linesWhole) fail(`${name} pane ${mode}: Effort (5 efforts and Fast) isn't one whole line at the menu's bottom (${JSON.stringify(fit)})`);
    const paneViolations = await paneAxe(`[data-theme="${mode}"]`);
    if (paneViolations.length) fail(`${name} pane ${mode} axe, the compact picker open: ${paneViolations.join("; ")}`);
    if (mode === "dark") await page.screenshot({ path: `${out}/ditto-pane-${name}-dark-picker-620.png` });
    // "gemini" keeps Google's models alone; ↓ goes to the first, Esc empties the search, and Esc again closes.
    await page.keyboard.type("gemini");
    const searched = await menu.evaluate((panel) => [...panel.querySelectorAll(".sc-agent-menu-group > .sc-agent-menu-label")].map((label) => label.textContent));
    if (searched.join() !== "Google") fail(`${name} pane ${mode}: searching "gemini" didn't keep Google's group alone (${searched})`);
    await page.keyboard.press("ArrowDown");
    const highlighted = await menu.evaluate((panel) => panel.querySelector("[data-highlighted]")?.textContent);
    if (highlighted !== "Gemini 3.8 Flash") fail(`${name} pane ${mode}: ↓ from the search didn't reach the first Gemini (on ${highlighted})`);
    await page.keyboard.press("Escape");
    if ((await page.getByRole("searchbox", { name: "Search models" }).inputValue()) !== "" || !(await menu.isVisible())) fail(`${name} pane ${mode}: the first Esc didn't empty the search and keep the menu open`);
    await page.keyboard.press("Escape");
    if (await menu.isVisible()) fail(`${name} pane ${mode}: the second Esc didn't close the picker's menu`);
    // The context popover and the permission menu, inside the window.
    await page.getByRole("button", { name: /^Context: / }).click();
    const contextPopover = page.getByRole("dialog", { name: "Context" });
    await contextPopover.waitFor();
    await page.waitForTimeout(100);
    const contextBox = await contextPopover.boundingBox();
    if (contextBox.y < 8 - 0.5 || contextBox.x + contextBox.width > 1020 - 8 + 0.5) fail(`${name} pane ${mode}: the context popover reaches past the window (${JSON.stringify(contextBox)})`);
    const contextViolations = await paneAxe(`[data-theme="${mode}"]`);
    if (contextViolations.length) fail(`${name} pane ${mode} axe, the context popover open: ${contextViolations.join("; ")}`);
    if (mode === "dark") await page.screenshot({ path: `${out}/ditto-pane-${name}-dark-context-620.png` });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Permissions: Auto" }).click();
    await page.getByRole("menuitemradio", { name: /^Ask/ }).waitFor();
    await page.waitForTimeout(100);
    const chipViolations = await paneAxe(`[data-theme="${mode}"]`);
    if (chipViolations.length) fail(`${name} pane ${mode} axe, the permission menu open: ${chipViolations.join("; ")}`);
    if (mode === "dark") await page.screenshot({ path: `${out}/ditto-pane-${name}-dark-chip-620.png` });
    await page.keyboard.press("Escape");
    // The history: under its button, inside the window, its list scrolling.
    await page.getByRole("button", { name: "Chat history" }).click();
    const history = page.locator(".sc-history");
    await page.getByRole("combobox", { name: "Search chats" }).waitFor();
    const panel = await history.boundingBox();
    if (panel.y < 0 || panel.y + panel.height > 620 - 8 + 0.5) fail(`${name} pane ${mode}: the history's panel reaches past the window (${JSON.stringify(panel)})`);
    await page.keyboard.press("Escape");
    if (errors.length) fail(`${name} pane ${mode} page errors: ${errors.join("; ")}`);
    else console.log(`ok ${name} pane ${mode}: at 1020×620 the picker's menu, the context popover, the permission menu, and the history fit the window; Devin's models scroll under their makers over Effort; the search filters and Esc empties it`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // The core page, once per theme, set on the root element as a page sets it.
  for (const mode of ["light", "dark"]) {
    errors.length = 0;
    await page.goto(`${coreUrl}?theme=${mode}`);
    await page.getByRole("heading", { name: "Diff", exact: true }).waitFor();
    await page.addScriptTag({ content: axeSource });
    // Diff's shadow DOM is checked next, without color contrast: Pierre's line numbers are under
    // 4.5:1 on some lines, which the check further down measures.
    const coreViolations = await page.evaluate(async () => {
      const result = await window.axe.run({ exclude: [["diffs-container"]] }, { rules: { region: { enabled: false } } });
      return result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
    });
    if (coreViolations.length) fail(`${name} core ${mode} axe: ${coreViolations.join("; ")}`);
    else console.log(`ok ${name} core ${mode} axe: no violations, color contrast included`);
    // Pierre's shadow DOM, its line numbers' contrast left to the check below, which measures them
    // on their own lines; then the whole page, and again with a menu open, whose list is drawn in
    // the landmark its button is in.
    const diffViolations = await page.evaluate(async () => {
      const result = await window.axe.run({ include: [["diffs-container"]] }, { rules: { region: { enabled: false }, "color-contrast": { enabled: false } } });
      return result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
    });
    if (diffViolations.length) fail(`${name} core ${mode} axe in Diff's shadow DOM: ${diffViolations.join("; ")}`);
    const coreWhole = await wholePageViolations(page);
    if (coreWhole.length) fail(`${name} core ${mode} axe on the whole page: ${coreWhole.join("; ")}`);
    await page.getByRole("button", { name: "More actions" }).first().click();
    await page.getByRole("menu").first().waitFor();
    const menuWhole = await wholePageViolations(page);
    if (menuWhole.length) fail(`${name} core ${mode} axe on the whole page with a menu open: ${menuWhole.join("; ")}`);
    await page.keyboard.press("Escape");
    if (!diffViolations.length && !coreWhole.length && !menuWhole.length) console.log(`ok ${name} core ${mode} axe in Diff's shadow DOM and on the whole page, a menu open too`);
    // A hovered ListRow beside the selected one: axe's color contrast on the sidebar and on the
    // status words, on the background and each surface. Then what axe leaves out: graphics at 3:1
    // (status dots on what they sit on, the selected row's bar on its fill), the rows' fills on the
    // page, and the status-colored line numbers of a Diff's added and deleted lines, in Pierre's
    // shadow DOM, at 4.5:1.
    const hovered = page.getByRole("button", { name: /^Score threshold cleanup/ });
    await hovered.hover();
    const stateViolations = await page.evaluate(async () => {
      const result = await window.axe.run({ include: [[".gallery-sidebar"], ['section[aria-labelledby="status-heading"]']] }, { runOnly: ["color-contrast"] });
      return result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
    });
    if (stateViolations.length) fail(`${name} core ${mode} axe, a ListRow hovered and one selected, and the status words: ${stateViolations.join("; ")}`);
    const states = await page.evaluate(() => {
      // A color as sRGB, by drawing it: the browser parses oklch(), lab(), and color-mix() for us.
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = (css) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = "rgb(1, 2, 3)";
        context.fillStyle = css;
        if (context.fillStyle === "#010203") throw new Error(`the canvas can't draw ${css}`);
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v / 255);
      };
      const opacity = (css) => (css === "transparent" ? 0 : Number(/\/\s*([\d.]+)\s*\)$|rgba\([^)]*,\s*([\d.]+)\)$/.exec(css)?.slice(1).find(Boolean) ?? 1));
      const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      const ratio = (a, b) => {
        const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100;
      };
      // What an element is drawn on: its own and its ancestors' fills, across shadow roots, laid over
      // each other up to the first opaque one.
      const under = (element) => {
        const layers = [];
        for (let node = element; node; node = node.parentElement ?? node.getRootNode().host) {
          const fill = getComputedStyle(node).backgroundColor;
          if (opacity(fill) > 0) layers.push([rgb(fill), opacity(fill)]);
          if (opacity(fill) >= 1) break;
        }
        return layers.reverse().reduce((base, [color, alpha]) => base.map((v, i) => color[i] * alpha + v * (1 - alpha)), [1, 1, 1]);
      };
      const low = [];
      const check = (what, value, least) => value < least && low.push(`${what} ${value}:1, under ${least}:1`);
      for (const dot of document.querySelectorAll(".pt-status-dot")) {
        const fill = getComputedStyle(dot).backgroundColor;
        if (opacity(fill) === 0) continue;
        const where = dot.closest(".pt-list-row")?.querySelector(".pt-list-row-title")?.textContent ?? dot.closest("[data-surface]")?.dataset.surface ?? "the status list";
        check(`the ${dot.dataset.status} dot on ${where}`, ratio(rgb(fill), under(dot.parentElement)), 3);
      }
      const hovered = [...document.querySelectorAll(".pt-list-row")].find((row) => row.matches(":hover"));
      const selected = document.querySelector('.pt-list-row[aria-current="true"]');
      if (!hovered || !selected) return { low: [`no ${hovered ? "selected" : "hovered"} ListRow`] };
      for (const [state, row] of [["hovered", hovered], ["selected", selected]]) check(`a ${state} ListRow's fill on the page`, ratio(under(row), under(row.parentElement)), 1.2);
      const bar = /(?:rgb|oklch|lab|oklab|color)\([^)]*\)/.exec(getComputedStyle(selected).boxShadow)?.[0];
      if (!bar) low.push("the selected ListRow has no bar");
      else check("the selected ListRow's bar on its fill", ratio(rgb(bar), under(selected)), 3);
      const diff = document.querySelector("diffs-container").shadowRoot;
      for (const type of ["change-addition", "change-deletion"]) {
        const cell = diff.querySelector(`[data-column-number][data-line-type="${type}"]`);
        check(`a Diff's ${type} line number`, ratio(rgb(getComputedStyle(cell).color), under(cell)), 4.5);
      }
      return { low };
    });
    if (states.low.length) fail(`${name} core ${mode}: ${states.low.join("; ")}`);
    else if (!stateViolations.length) console.log(`ok ${name} core ${mode}: a hovered and a selected ListRow show on the page and pass axe; status words pass axe on every surface; status dots, the selected row's bar, and a Diff's added and deleted line numbers keep their contrast`);
    // The sidebar is as tall as the page; its rows are at the top.
    const sidebar = await page.locator(".gallery-sidebar").boundingBox();
    await page.screenshot({ path: `${out}/ditto-core-sidebar-${name}-${mode}.png`, clip: { ...sidebar, height: Math.min(sidebar.height, 420) } });
    await page.locator('section[aria-labelledby="status-heading"]').screenshot({ path: `${out}/ditto-core-status-${name}-${mode}.png` });
    await page.mouse.move(0, 0);
  }
  // Tabs move with the arrow keys; a menu opens on click and Esc gives the focus back to its
  // button; the command palette picks with the arrow keys and Enter.
  const runs = page.getByRole("tab", { name: "Runs" });
  await runs.focus();
  await page.keyboard.press("ArrowRight");
  if ((await page.getByRole("tab", { name: "Logs" }).getAttribute("aria-selected")) !== "true") fail(`${name} core: ArrowRight didn't select the next tab`);
  const more = page.getByRole("button", { name: "More actions" });
  await more.click();
  await page.getByRole("menuitem", { name: "Skip PR" }).waitFor();
  await page.keyboard.press("Escape");
  const menuGone = await page.getByRole("menu").waitFor({ state: "hidden", timeout: 2000 }).then(() => true, () => false);
  if (!menuGone) fail(`${name} core: Esc didn't close the menu`);
  else if ((await focusedName()) !== "More actions") fail(`${name} core: after Esc the focus didn't come back to the menu button (focus on ${await focusedName()})`);
  await page.getByRole("button", { name: /Open command palette/ }).click();
  const search = page.getByRole("combobox", { name: "Go to" });
  await search.waitFor();
  await search.pressSequentially("score");
  await search.press("Enter");
  const pickedText = await page.getByText("Palette pick: chat1").waitFor({ timeout: 2000 }).then(() => true, () => false);
  if (!pickedText) fail(`${name} core: Enter in the command palette didn't pick the matching item`);
  // Esc, or a click outside the palette, gives the focus back to the button that opened it, and it
  // stays there once the palette's focus trap lets go, rather than falling to the page's body.
  const opener = page.getByRole("button", { name: /Open command palette/ });
  for (const how of ["Escape", "a click outside"]) {
    await opener.focus();
    await page.keyboard.press("Enter");
    await search.waitFor();
    await page.waitForTimeout(150);
    if (how === "Escape") await page.keyboard.press("Escape");
    else await page.mouse.click(4, 4);
    await search.waitFor({ state: "hidden" });
    await page.waitForTimeout(300);
    const back = await opener.evaluate((button) => document.activeElement === button);
    if (!back) fail(`${name} core: after ${how} the command palette left the focus on ${await focusedName()}, not the button that opened it`);
  }
  // SelectableList: Space unchecks a row; Shift+Space two rows down checks all three; a row a filter hides
  // stays selected and is counted as not shown. BulkProgress: Dismiss takes the summary away.
  const rows = page.getByRole("list", { name: "Items to clean" });
  const count = page.locator(".pt-selectable-summary");
  await rows.getByRole("checkbox", { name: /^repos\/widgets\/target/ }).press("Space");
  await rows.getByRole("checkbox", { name: /^\.npm\/_cacache/ }).press("Shift+Space");
  if ((await count.textContent()) !== "4 selected · 180.2 GiB · 1 not shown") fail(`${name} core: Space and Shift+Space on the list's rows didn't select them (${await count.textContent()})`);
  await page.getByRole("combobox", { name: "Show" }).selectOption("Check first");
  if ((await count.textContent()) !== "4 selected · 180.2 GiB · 3 not shown") fail(`${name} core: switching the filter changed the selection (${await count.textContent()})`);
  const allShown = page.getByRole("checkbox", { name: "Select all shown" });
  if (!(await allShown.evaluate((el) => el.indeterminate))) fail(`${name} core: the header checkbox isn't half-checked with some shown rows selected`);
  await page.getByRole("button", { name: "Dismiss" }).press("Enter");
  if (await page.getByText("2 deleted · 1 failed").count()) fail(`${name} core: Dismiss didn't take the summary away`);
  // Markdown leaves no space below its last block, whatever kind it is or holds, so a short message
  // gets no extra space at its bottom; the blocks above keep 12px between them (8px under a heading).
  // The body is drawn as its own formatting context while measuring, so a margin that would collapse
  // through its bottom shows as space between the body's last line and its edge.
  const note = page.getByRole("textbox", { name: "Review note" });
  const markdown = page.locator(".pt-markdown").first();
  const spaceBelow = () =>
    markdown.evaluate((body) => {
      body.style.display = "flow-root";
      const space = body.getBoundingClientRect().bottom - body.lastElementChild.getBoundingClientRect().bottom;
      body.style.display = "";
      return space;
    });
  const endings = {
    "a code block": "Set `CACHE_TTL`:\n\n```go\nconst defaultTTL = 18 * time.Minute\n```",
    "a paragraph": "The cache keeps entries for 18 minutes.",
    "a heading": "Notes\n\n## Cache",
    "a quote": "> The cache keeps entries.\n>\n> For 18 minutes.",
    "a list": "- one\n- two",
    "a loose list": "- one\n\n- two",
    "a nested list": "- one\n  - two",
    "a table": "| Key | Minutes |\n| --- | --- |\n| ttl | 18 |",
  };
  const spaced = [];
  for (const [ending, text] of Object.entries(endings)) {
    await note.fill(text);
    const space = await spaceBelow();
    if (space > 0.5) spaced.push(`${ending}: ${space}px`);
  }
  if (spaced.length) fail(`${name} core: Markdown leaves space below a body that ends in ${spaced.join("; ")}`);
  const markdownMargins = () =>
    markdown.evaluate((body) =>
      [...body.children].map((block) => `${block.localName}${block.className ? `.${block.className}` : ""} ${getComputedStyle(block).marginBlockStart} ${getComputedStyle(block).marginBlockEnd}`).join(", "),
    );
  await note.fill("# Cache\n\nThe cache keeps entries for 18 minutes.\n\n- one\n- two\n\n> A quote.\n>\n> Two paragraphs.\n\n| Key | Minutes |\n| --- | --- |\n| ttl | 18 |\n\n```go\nconst defaultTTL = 18 * time.Minute\n```\n\nSet `CACHE_TTL` to change it.");
  const longMargins = await markdownMargins();
  const longExpected = "h1 0px 8px, p 0px 12px, ul 0px 12px, blockquote 0px 12px, div.pt-markdown-table 0px 12px, div.pt-code-block 0px 12px, p 0px 0px";
  if (longMargins !== longExpected) fail(`${name} core: a long Markdown body's margins are ${longMargins}, not ${longExpected}`);
  const quoteMargins = await markdown.locator("blockquote > p").evaluateAll((ps) => ps.map((p) => getComputedStyle(p).marginBlockEnd).join(", "));
  if (quoteMargins !== "12px, 12px") fail(`${name} core: a quote's paragraphs in a body's middle have bottom margins ${quoteMargins}, not 12px, 12px`);
  if (!spaced.length && longMargins === longExpected && quoteMargins === "12px, 12px") console.log(`ok ${name} core: no space below Markdown's last block, every kind; the blocks above keep theirs`);
  // The Diff draws again from Split to Unified and back while a draft's editor has the focus, as when
  // the app hands it new comments: the code stays scrolled sideways, and the editor keeps the focus
  // and caret. The click is the script's, so the focus stays in the editor as it would for new comments.
  // A column with less room than the last draw's scroll scrolls as far as it goes.
  await page.setViewportSize({ width: 900, height: 900 });
  const diffSection = page.locator('section[aria-labelledby="diff-heading"]');
  const code = () =>
    diffSection.locator("diffs-container").evaluate((host) => [...host.shadowRoot.querySelectorAll("code")].map((column) => ({ left: column.scrollLeft, room: column.scrollWidth - column.clientWidth })));
  await diffSection.locator("diffs-container").evaluate((host) => host.shadowRoot.querySelectorAll("code").forEach((column) => (column.scrollLeft = 40)));
  const draft = diffSection.getByRole("region", { name: /^Draft comment on line/ }).first();
  await draft.getByRole("button", { name: "Edit" }).click();
  const draftEditor = draft.getByRole("textbox", { name: "Comment" });
  await draftEditor.press("End");
  await page.keyboard.type("ab");
  await page.keyboard.press("ArrowLeft");
  const typed = await draftEditor.inputValue();
  const scrolledBefore = await code();
  const redraws = [];
  let scrolled = 40;
  for (const layout of ["Unified", "Split"]) {
    await diffSection.getByRole("button", { name: layout, exact: true }).evaluate((button) => button.click());
    await page.waitForTimeout(300);
    const columns = await code();
    const focus = await page.evaluate(() => ({ label: document.activeElement?.getAttribute("aria-label"), start: document.activeElement?.selectionStart }));
    if (columns.some((column) => Math.abs(column.left - Math.min(scrolled, column.room)) > 1))
      redraws.push(`${layout}: code scrolled to ${columns.map((column) => `${column.left} of ${column.room}`).join(", ")}, not ${scrolled} or as far as it goes`);
    scrolled = Math.max(...columns.map((column) => column.left));
    if (focus.label !== "Comment" || focus.start !== typed.length - 1) redraws.push(`${layout}: the focus is on ${focus.label ?? "the page"} at ${focus.start}, not the editor at ${typed.length - 1}`);
  }
  await page.keyboard.type("Z");
  if ((await draftEditor.inputValue()) !== `${typed.slice(0, -1)}Z${typed.slice(-1)}`) redraws.push(`typing after the draws gave "${await draftEditor.inputValue()}"`);
  if (!scrolledBefore.some((column) => column.room >= 40)) fail(`${name} core: no line of the Diff runs 40 pixels past its column at 900 pixels wide`);
  else if (redraws.length) fail(`${name} core: drawing the Diff again lost ${redraws.join("; ")}`);
  else console.log(`ok ${name} core: the Diff keeps its sideways scroll and a draft's focus and caret when it draws again`);
  await page.setViewportSize({ width: 1440, height: 900 });
  // Lazy Diffs: files far below the scroller's view wait, empty, and each file drawn above the view,
  // as the reader scrolls up from the end, leaves what the reader sees in place: by the browser's
  // scroll anchoring, and by Diff's own scroll where there is none, as in older WebKit, which
  // `overflow-anchor: none` stands in for.
  for (const anchoring of [true, false]) {
    if (!anchoring) await page.reload();
    const lazy = page.getByRole("region", { name: "Changed files" });
    await lazy.scrollIntoViewIfNeeded();
    if (!anchoring) await lazy.evaluate((box) => (box.style.overflowAnchor = "none"));
    await page.waitForTimeout(300);
    const lazyDrawn = () => lazy.evaluate((box) => box.querySelectorAll("diffs-container").length);
    const atFirst = await lazyDrawn();
    const lazyMoves = [];
    const how = anchoring ? "" : " with no scroll anchoring";
    if (atFirst === 0 || atFirst >= 24) fail(`${name} core: Lazy Diffs${how} drew ${atFirst} of 24 files at first, not some`);
    await lazy.evaluate((box) => (box.scrollTop = box.scrollHeight));
    await page.waitForTimeout(500);
    for (let step = 0; step < 200; step += 1) {
      // The first file in view, by its heading, and how far its top is from the view's top.
      const before = await lazy.evaluate((box) => {
        const top = box.getBoundingClientRect().top;
        const file = [...box.querySelectorAll("article")].find((article) => article.getBoundingClientRect().bottom > top);
        return { text: file.querySelector("h3").textContent, offset: file.getBoundingClientRect().top - top, scrollTop: box.scrollTop };
      });
      if (before.scrollTop === 0) break;
      await lazy.evaluate((box) => (box.scrollTop -= 200));
      await page.waitForTimeout(100);
      const after = await lazy.evaluate((box, text) => {
        const file = [...box.querySelectorAll("article")].find((article) => article.querySelector("h3").textContent === text);
        return file.getBoundingClientRect().top - box.getBoundingClientRect().top;
      }, before.text);
      const moved = Math.min(200, before.scrollTop);
      if (Math.abs(after - before.offset - moved) > 2) lazyMoves.push(`${before.text} moved ${Math.round(after - before.offset)}px for a ${moved}px scroll`);
    }
    if ((await lazyDrawn()) !== 24) fail(`${name} core: Lazy Diffs${how} drew ${await lazyDrawn()} of 24 files after scrolling through every one`);
    else if (lazyMoves.length) fail(`${name} core: drawing a lazy Diff above the view${how} moved what the reader sees: ${lazyMoves.slice(0, 4).join("; ")}`);
    else console.log(`ok ${name} core: Lazy Diffs${how} drew ${atFirst} of 24 files at first, the rest as the list scrolled up from the end, without moving what the reader sees`);
  }
  // An icon in a Button draws at the icon size, and a text field in a flex row lets the column
  // holding it narrow past the field's built-in width (WebKit's is larger), as a sidebar's search does.
  const sizes = await page.evaluate(() => {
    const icon = [...document.querySelectorAll(".pt-button")].find((button) => button.textContent.includes("Back to the list")).querySelector("svg").getBoundingClientRect();
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.inlineSize = "var(--s-control-icon-size)";
    const iconSize = probe.getBoundingClientRect().width;
    probe.remove();
    const host = document.createElement("div");
    host.style.cssText = "display: flex; inline-size: 1000px";
    host.innerHTML = '<div style="flex: 0 0 120px; display: flex; flex-direction: column"><div style="display: flex"><input class="pt-input" type="search" aria-label="Search"></div></div><div style="flex: 1"></div>';
    document.body.append(host);
    const column = host.firstElementChild.getBoundingClientRect().width;
    const field = host.querySelector(".pt-input").getBoundingClientRect().width;
    host.remove();
    return { icon: [icon.width, icon.height], iconSize, column, field };
  });
  if (sizes.icon[0] !== sizes.iconSize || sizes.icon[1] !== sizes.iconSize) fail(`${name} core: an icon in a Button isn't ${sizes.iconSize} pixels square (${sizes.icon.join("×")})`);
  else if (sizes.column !== 120 || sizes.field !== 120) fail(`${name} core: a 120-pixel column with a .pt-input in a flex row is ${sizes.column} pixels wide, its field ${sizes.field}`);
  else console.log(`ok ${name} core: an icon in a Button is ${sizes.iconSize} pixels square, and a 120-pixel column keeps its width with a text field in it`);
  if (errors.length) fail(`${name} core page errors: ${errors.join("; ")}`);
  else console.log(`ok ${name} core: keyboard paths, no page errors`);
  await page.screenshot({ path: `${out}/ditto-core-gallery-${name}-dark.png`, fullPage: true });

  // The viz page draws every view kind in a light and a dark theme, each a subtree with its own data-theme.
  errors.length = 0;
  await page.goto(vizUrl);
  await page.getByRole("figure", { name: "Judges by rung pairs ordered right", exact: true }).first().waitFor();
  await page.addScriptTag({ content: axeSource });
  const vizViolations = await page.evaluate(async () => {
    const found = [];
    for (const mode of ["light", "dark"]) {
      const result = await window.axe.run({ include: [[`[data-theme="${mode}"]`]] }, { rules: { region: { enabled: false } } });
      found.push(...result.violations.map((v) => `${mode} ${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`));
    }
    return found;
  });
  if (vizViolations.length) fail(`${name} viz axe: ${vizViolations.join("; ")}`);
  else console.log(`ok ${name} viz axe: no violations, color contrast included`);
  const vizWhole = await wholePageViolations(page);
  if (vizWhole.length) fail(`${name} viz axe on the whole page: ${vizWhole.join("; ")}`);
  else console.log(`ok ${name} viz axe on the whole page: landmarks, and names that start with their text`);
  const vizLight = page.getByRole("group", { name: "light theme" });
  const leaders = vizLight.getByRole("figure", { name: "Judges by rung pairs ordered right", exact: true });
  // Enter on a row writes its values under the chart.
  const first = leaders.getByRole("button", { name: /^1 swe-2-medium .*: Rank 1,/ });
  await first.focus();
  await page.keyboard.press("Enter");
  const details = leaders.locator(".dt-details");
  if ((await first.getAttribute("aria-pressed")) !== "true" || !(await details.textContent())?.includes("swe-2-medium: 0.91 rung pairs in order")) fail(`${name} viz: Enter on a ranking row didn't show its details (${await details.textContent()})`);
  // Show all: the heatmap shows its first 12 judges, then all 20.
  // The first one: the experiment drawn in full holds another.
  const heat = vizLight.getByRole("figure", { name: "Mean closeness, judge by rung", exact: true }).first();
  const heatRows = heat.getByRole("table").locator("tbody tr");
  if ((await heatRows.count()) !== 12) fail(`${name} viz: the heatmap didn't start with its first 12 rows`);
  await heat.getByRole("button", { name: "Show all 20 rows" }).click();
  if ((await heatRows.count()) !== 20) fail(`${name} viz: Show all didn't show the heatmap's 20 rows`);
  // Show as table swaps the chart for its table and back.
  await leaders.getByRole("button", { name: "Show as table" }).click();
  if (!(await leaders.getByRole("table", { name: "Judges by rung pairs ordered right, as a table" }).isVisible())) fail(`${name} viz: Show as table didn't show the table`);
  await leaders.getByRole("button", { name: "Show as chart" }).click();
  if (!(await first.isVisible())) fail(`${name} viz: Show as chart didn't bring the chart back`);
  // The metric picker from the keyboard: typing a letter on the focused select picks the metric
  // that starts with it, the rows re-rank, and the live region says so.
  const judges = vizLight.getByRole("figure", { name: "Judges on the quality ladder, by a metric you pick", exact: true });
  const metricSelect = judges.getByRole("combobox", { name: "Metric" });
  await metricSelect.focus();
  await page.keyboard.press("h");
  const firstRow = () => judges.getByRole("button", { name: /: (Rank |Unranked)/ }).first().getAttribute("aria-label");
  if ((await metricSelect.inputValue()) !== "separation") fail(`${name} viz: typing on the metric picker didn't pick "How clearly it separates rungs"`);
  else if (!(await firstRow())?.includes("claude-opus-4-8-medium")) fail(`${name} viz: the ranking didn't follow the picked metric (first: ${await firstRow()})`);
  else if (!(await judges.getByText("Sorted by How clearly it separates rungs, best first.").isVisible())) fail(`${name} viz: the live region didn't say what the list is sorted by`);
  // The order button from the keyboard: Enter turns the list worst first; rank 1 stays the best.
  const orderButton = judges.getByRole("button", { name: "Order Best first" });
  await orderButton.focus();
  await page.keyboard.press("Enter");
  if (!(await judges.getByRole("button", { name: "Order Worst first" }).isVisible())) fail(`${name} viz: Enter on the order button didn't turn it worst first`);
  else if (!(await firstRow())?.includes("qwen-4-coder")) fail(`${name} viz: worst first didn't put the worst judge first (first: ${await firstRow()})`);
  else if ((await focusedName()) !== "Worst first") fail(`${name} viz: the order button lost the focus (focus on ${await focusedName()})`);
  // One highlight across facets: Enter on partial in one judge's panel highlights partial in all four.
  const strips = vizLight.getByRole("figure", { name: "Every score each judge gave, rung by rung", exact: true });
  const partials = strips.getByRole("button", { name: /^partial / });
  await partials.first().focus();
  await page.keyboard.press("Enter");
  const pressed = await partials.evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-pressed")));
  if (pressed.length !== 4 || pressed.some((p) => p !== "true")) fail(`${name} viz: the highlight didn't reach every facet (${pressed.join(", ")})`);
  // One highlight across an experiment's views: Enter on the leaderboard's swe-2-medium highlights it in the ladder and the bump chart.
  const full = vizLight.getByRole("article", { name: "Which judge orders the quality ladder best, in full" });
  await full.getByRole("figure", { name: "Leaderboard" }).getByRole("button", { name: /^\S+ swe-2-medium .*: Rank / }).focus();
  await page.keyboard.press("Enter");
  for (const child of ["Mean closeness per rung, per judge", "Each judge's rank under the two metrics"]) {
    const item = full.getByRole("figure", { name: child, exact: true }).getByRole("button", { name: /^1\.? swe-2-medium[ :]/ });
    if ((await item.getAttribute("aria-pressed")) !== "true") fail(`${name} viz: the highlight didn't reach "${child}"`);
  }
  // The experiment's one picker drives its children: the ladder's members follow it.
  await full.getByRole("combobox", { name: "Metric" }).focus();
  await page.keyboard.press("h");
  const ladderFirst = await full.getByRole("figure", { name: "Mean closeness per rung, per judge", exact: true }).getByRole("list", { name: "Members" }).getByRole("button").first().getAttribute("aria-label");
  if (!/^20 claude-opus-4-8-medium .*: rank 1/.test(ladderFirst ?? "")) fail(`${name} viz: the experiment's picker didn't re-sort the ladder (first: ${ladderFirst})`);
  // The agreement matrix: the arrow keys stay in the lower triangle, and Enter writes the pair's extra values.
  const matrix = vizLight.getByRole("figure", { name: "How often the judges agree, pair by pair", exact: true }).first();
  await matrix.locator(".dt-heat [tabindex='0']").focus();
  for (const key of ["ArrowDown", "ArrowRight", "ArrowRight", "ArrowRight"]) await page.keyboard.press(key);
  if ((await focusedName()) !== "claude-sonnet-5-5-medium × claude-opus-4-8-medium: 0.82 weighted kappa") fail(`${name} viz: the matrix's arrow keys left the lower triangle (focus on ${await focusedName()})`);
  await page.keyboard.press("Enter");
  if (!(await matrix.locator(".dt-details").textContent())?.includes("exact agreement 0.85")) fail(`${name} viz: Enter on a matrix cell didn't write its extra values`);
  // The treemap is one Tab stop; ArrowRight moves to the nearest tile to the right and Enter picks it.
  const diskMap = vizLight.getByRole("group", { name: "Disk map" });
  await diskMap.locator(".dt-tile[tabindex='0']").focus();
  if (!(await focusedName())?.startsWith("widgets/target 150 GiB")) fail(`${name} viz: the treemap's Tab stop isn't its largest tile (focus on ${await focusedName()})`);
  await page.keyboard.press("ArrowRight");
  const tileName = await focusedName();
  await page.keyboard.press("Enter");
  const tilePicked = vizLight.locator("[data-treemap=light] .dt-tile[aria-current='true']");
  if (!tileName || tileName.startsWith("widgets/target") || (await tilePicked.getAttribute("aria-label")) !== tileName) fail(`${name} viz: ArrowRight and Enter on the treemap didn't pick the next tile (focus on ${tileName})`);
  // chartHeight: the series is 120 pixels tall and draws in pixels at its width, so its 11px text isn't scaled down.
  const short = await vizLight.locator("[data-chart-height] svg.dt-svg").evaluate((svg) => ({ box: svg.getBoundingClientRect().toJSON(), view: svg.viewBox.baseVal.width }));
  if (Math.round(short.box.height) !== 120 || Math.abs(short.box.width - short.view) > 1) fail(`${name} viz: the chartHeight series is ${short.box.width}×${short.box.height}, drawn ${short.view} wide`);
  // A section folds to its answer on Enter and opens again; Enter on an outcome row writes its counts.
  const sectionFold = vizLight.getByRole("button", { name: /^Do the judges agree with each other\?/ }).first();
  await sectionFold.focus();
  await page.keyboard.press("Enter");
  if ((await sectionFold.getAttribute("aria-expanded")) !== "false") fail(`${name} viz: Enter didn't fold the section`);
  await page.keyboard.press("Enter");
  if ((await sectionFold.getAttribute("aria-expanded")) !== "true") fail(`${name} viz: Enter didn't open the section again`);
  const outcomeFigure = vizLight.getByRole("figure", { name: "Each judge's pairs, by outcome", exact: true }).first();
  await outcomeFigure.getByRole("button", { name: /^claude-sonnet-5-medium 297 right order/ }).focus();
  await page.keyboard.press("Enter");
  if (!(await outcomeFigure.locator(".dt-details").textContent())?.includes("9 wrong order, of 360 pairs")) fail(`${name} viz: Enter on an outcome row didn't write its counts`);
  // Marks at the axis ends stay in the plot's column, full and compact, best first and worst first,
  // and with the row at the end highlighted, which draws its dot larger.
  const overflowsBefore = await markOverflows(page);
  for (const figure of await vizLight.getByRole("figure", { name: "Rung pairs ahead, at the axis ends", exact: true }).all()) {
    await figure.getByRole("button", { name: "Order Best first" }).click();
    await figure.getByRole("button", { name: /^1 claude-opus-4-8-high / }).click();
  }
  const overflows = [...new Set([...overflowsBefore, ...(await markOverflows(page))])];
  if (overflows.length) fail(`${name} viz: marks reach past the plot into the label or value column: ${overflows.slice(0, 8).join("; ")}${overflows.length > 8 ? ` and ${overflows.length - 8} more` : ""}`);
  else console.log(`ok ${name} viz: marks at the axis ends stay in the plot, both orders, full and compact`);
  if (errors.length) fail(`${name} viz page errors: ${errors.join("; ")}`);
  else console.log(`ok ${name} viz: keyboard paths, no page errors`);
  await page.screenshot({ path: `${out}/ditto-viz-gallery-${name}.png`, fullPage: true });

  // The study drawn compact, as in a side panel: the first 5 rows and "and N more"; Maximize opens a
  // dialog that draws every row; Esc closes it and the focus goes back to Maximize.
  await page.goto(`${vizUrl}?study&mode=compact`);
  const steps = page.getByRole("group", { name: "light theme" }).getByRole("figure", { name: "Steps ranked by the metric you pick", exact: true });
  await steps.waitFor();
  await page.addScriptTag({ content: axeSource });
  const compactViolations = await page.evaluate(async () => {
    const found = [];
    for (const mode of ["light", "dark"]) {
      const result = await window.axe.run({ include: [[`[data-theme="${mode}"]`]] }, { rules: { region: { enabled: false } } });
      found.push(...result.violations.map((v) => `${mode} ${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`));
    }
    return found;
  });
  if (compactViolations.length) fail(`${name} viz compact axe: ${compactViolations.join("; ")}`);
  const compactOverflows = await markOverflows(page);
  if (compactOverflows.length) fail(`${name} viz compact: marks reach past the plot into the label or value column: ${compactOverflows.slice(0, 8).join("; ")}`);
  const escapes = await hiddenTextEscapes(page);
  if (!escapes.view || escapes.unstyled) fail(`${name} viz compact: the hidden-text check found no compact view or an unstyled hidden class`);
  else if (escapes.grew > 1) fail(`${name} viz compact: text hidden for screen readers in a scroller made the page ${escapes.grew}px taller`);
  if ((await steps.getByRole("button", { name: /: (Rank |Unranked)/ }).count()) !== 5 || !(await steps.getByText("And 15 more; Maximize shows every one.").isVisible())) fail(`${name} viz: the compact leaderboard didn't show its first 5 rows and say how many more`);
  const maximize = steps.getByRole("button", { name: "Maximize" });
  await maximize.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Steps ranked by the metric you pick", exact: true });
  const opened = await dialog.waitFor({ timeout: 2000 }).then(() => true, () => false);
  if (!opened) fail(`${name} viz: Maximize didn't open the dialog`);
  else {
    if ((await dialog.getByRole("button", { name: /: (Rank |Unranked)/ }).count()) !== 20) fail(`${name} viz: the dialog doesn't draw every row`);
    await page.waitForFunction(() => document.activeElement?.closest("[role=dialog]"), null, { timeout: 2000 }).catch(() => fail(`${name} viz: the dialog didn't take the focus`));
    await page.keyboard.press("Escape");
    const closed = await dialog.waitFor({ state: "hidden", timeout: 2000 }).then(() => true, () => false);
    if (!closed) fail(`${name} viz: Esc didn't close the dialog`);
    const back = await page.waitForFunction((el) => el === document.activeElement, await maximize.elementHandle(), { timeout: 2000 }).then(() => true, () => false);
    if (!back) fail(`${name} viz: after Esc the focus didn't go back to Maximize (focus on ${await focusedName()})`);
  }
  // A full figure in a narrow window draws compact on its own.
  await page.setViewportSize({ width: 400, height: 900 });
  await page.goto(`${vizUrl}?study&theme=light`);
  const narrow = page.getByRole("figure", { name: "Steps ranked by the metric you pick", exact: true });
  await narrow.waitFor();
  const narrowMode = await page.waitForFunction(() => document.querySelector('[data-study="Leaderboard"] .dt-view')?.getAttribute("data-mode") === "compact", null, { timeout: 2000 }).then(() => true, () => false);
  if (!narrowMode) fail(`${name} viz: a full figure 400 pixels wide didn't draw compact`);
  if (errors.length) fail(`${name} viz compact page errors: ${errors.join("; ")}`);
  else console.log(`ok ${name} viz compact: first rows, Maximize and Esc, narrow figures compact, axe clean`);
  await checkForcedColors(browser, name);
  await browser.close();
}
await server.close();
process.exit(failed ? 1 : 0);
