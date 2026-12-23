<h1 align="center">Ditto</h1>

<p align="center">
  <b>Solid 2 components for apps that show agents' work.</b><br>
  Core controls, an agent chat with steer and queue, and charts that agents describe in JSON.<br>
  <a href="https://www.npmjs.com/package/solid-ditto">npm</a> ·
  <a href="docs/REFERENCE.md">Reference</a> ·
  <a href="docs/DESIGN.md">Design</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/solid-ditto"><img alt="npm" src="https://img.shields.io/npm/v/solid-ditto?color=111&label=solid-ditto"></a>
  <img alt="Solid 2" src="https://img.shields.io/badge/Solid-2-111?logo=solid&logoColor=7FA4D8">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-111?logo=typescript&logoColor=3178C6">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-8a8f98"></a>
</p>

<p align="center">
  <img src="docs/images/ditto-hero.png" alt="Four Ditto pieces: a chat where Codex asks to run pnpm test with a message queued, a leaderboard of judges with 95% ranges, a diff with a draft review comment, and a cost-against-quality chart with a Pareto frontier.">
</p>

Ditto (`solid-ditto` on npm) draws what an agent is doing: its conversation and live steps, the
permission prompts it raises, the diffs it proposes, and the results of the experiments it runs.
It keeps no state. Your app keeps the data and talks to its own backend; the components draw what
you pass and call you back when the user acts.
[Prompting Time](https://github.com/mattliu-mygit/prompting-time),
[Whooper](https://github.com/mattliu-mygit/whooper), and
[Golem](https://github.com/mattliu-mygit/Golem) are built with it.

## What's inside

- 🧱 **Core controls** (`solid-ditto`). Buttons, fields, selects, menus, tabs, dialogs, a command
  palette, copy buttons, Markdown with highlighted code, and diffs with comment threads. Menus and
  dialogs get their focus and keys from Zag.js state machines.
- 💬 **Chat** (`solid-ditto/chat`). `ChatView` puts the conversation, a working line, the queue,
  and the composer together. While the agent works, Enter steers (sends into the current turn),
  ⌘↵ queues (sends after it), and Esc stops. Steps fold, approvals are cards, and the thread follows
  the end until the reader scrolls up.
- 📊 **Charts agents describe** (`solid-ditto/viz`). An app or an agent writes a small JSON
  "view" (a ranking, intervals, a ladder, a heatmap, series, a scatter, a table, a distribution, a
  bump chart, outcome bars, items to read, a section that folds a question to its answer, or a
  whole experiment), and Ditto checks it and draws it the same way everywhere. A
  `ditto-view` code fence in an agent's Markdown reply becomes a chart, with "Drawing chart…" in
  its place while the reply streams.
  `AGENT_GUIDE` is the format as one page of Markdown, for an agent's prompt.
- 🔌 **Prompting Time plugin pages** (`solid-ditto/plugin-page`). The page's side of Prompting
  Time's page protocol 2 in plain TypeScript: the message types and checks, a client that calls the
  plugin's actions and matches each answer to its call, and a fake host for the page's tests.
- 📐 **Made for side panels.** In a chat message, or in any place narrower than 560 pixels, a
  chart draws compact: the first 5 rows and "and N more", shortened labels, fewer ticks, and one
  row of controls. "Maximize" shows everything, in your own panel or a dialog.
- 🔢 **The app computes, Ditto draws.** The charts take every number from you, including ranges
  and rank ranges ("1–4" when a row isn't clearly first), so an experiment reads the same in every
  app. Several metrics share one picker and a Best first / Worst first order.
- ♿ **Keyboard and screen readers first.** Every input is a plain element, nothing opens on hover,
  every control has a visible label or an accessible name, chart marks are buttons with their whole
  meaning in their names, and every view has "Show as table". Tests run axe and keyboard paths in
  Chrome and WebKit.
- 🎨 **Themed with CSS variables**, light and dark: Sigil's `--s-*` for the core, `--sc-*` for the
  chat and charts, `--dt-*` for the charts' palette, which keeps 4.5:1 contrast. No Tailwind and no
  shadow DOM of its own. Katagami fonts ship in the package, so pages work offline.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-chat-view-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-chat-view-light.png">
        <img src="docs/images/ditto-chat-view-light.png" alt="ChatView: Codex asks to run pnpm test with Deny and Allow, its answer streams, a message waits in the queue, and the composer offers Stop, Queue, and Steer.">
      </picture>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-viz-leaderboard-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-viz-leaderboard-light.png">
        <img src="docs/images/ditto-viz-leaderboard-light.png" alt="A ranking view: judges by rung pairs ordered right, each with a 95% range and a rank range, with a Metric select and a Best first button.">
      </picture>
    </td>
  </tr>
  <tr>
    <td><b>Chat.</b> An approval, a streaming answer, the queue, and steer or queue while Codex works.</td>
    <td><b>Ranking.</b> Ranges, rank ranges, and a metric picker the reader re-sorts by.</td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-core-diff-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-core-diff-light.png">
        <img src="docs/images/ditto-core-diff-light.png" alt="Diff: a split diff of a Go test file with a draft review comment in a thread under a changed line.">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-core-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-core-light.png">
        <img src="docs/images/ditto-core-light.png" alt="The core gallery: type sizes, buttons, form fields with a range error, tabs, a menu, and Markdown, beside a sidebar list.">
      </picture>
    </td>
  </tr>
  <tr>
    <td><b>Diff.</b> <code>@pierre/diffs</code> with comment threads drawn from Solid.</td>
    <td><b>Core.</b> Sigil's default preset with Katagami type, in light and dark.</td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-viz-ladder-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-viz-ladder-light.png">
        <img src="docs/images/ditto-viz-ladder-light.png" alt="A ladder view: each judge's mean score across five rungs in their known order, with a member out of order marked.">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-viz-agreement-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-viz-agreement-light.png">
        <img src="docs/images/ditto-viz-agreement-light.png" alt="A heatmap in matrix mode: weighted kappa for each pair of judges, lower triangle only.">
      </picture>
    </td>
  </tr>
  <tr>
    <td><b>Ladder.</b> Scores across a known order, and who breaks it.</td>
    <td><b>Matrix.</b> How often each pair of judges agree.</td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-viz-frontier-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-viz-frontier-light.png">
        <img src="docs/images/ditto-viz-frontier-light.png" alt="A scatter view: quality against cost per item on a log axis, with the Pareto frontier drawn as a step line and the beaten points lighter.">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/ditto-viz-bump-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/ditto-viz-bump-light.png">
        <img src="docs/images/ditto-viz-bump-light.png" alt="A bump chart: each judge's rank under two metrics, with the lines that change places in full color.">
      </picture>
    </td>
  </tr>
  <tr>
    <td><b>Frontier.</b> Quality against cost, and which points nothing beats.</td>
    <td><b>Bump.</b> How ranks change from one metric to another.</td>
  </tr>
</table>

## Install

```sh
npm install solid-ditto
```

Solid 2 (`solid-js` and `@solidjs/web` 2.0.1 or later) are peer dependencies.

```tsx
import "solid-ditto/styles.css";
// To draw the chat with the core's theme, as Prompting Time does:
import "solid-ditto/themes/prompting-time.css";
import { Button, Markdown } from "solid-ditto";
import { ChatView } from "solid-ditto/chat";
import { ViewBlock, ViewFigure, validateView } from "solid-ditto/viz";

// A whole chat: you keep the items and the draft; the handlers you pass turn features on.
<ChatView
  items={items()} itemKey={(item) => item.id}
  renderItem={(item) => <Markdown content={item().text} />}
  value={draft()} onInput={setDraft} onSubmit={send}
  running={running()} onSteer={steer} onQueue={enqueue} onStop={running() ? stop : undefined}
/>

// A chart your app built, such as an experiment's result:
<ViewFigure view={view} />

// Charts an agent wrote in its reply ("Drawing chart…" until a streaming block checks):
<Markdown content={reply} fences={{ "ditto-view": (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />
```

Each entry is a compiled ES module (`dist/index.js`, `dist/chat.js`, `dist/viz.js`,
`dist/plugin-page.js`) with its types;
Solid stays external, so the page has one copy. The core's runtime dependencies (`@pierre/diffs`,
Zag.js, `unified` and remark) are npm dependencies at exact versions, not bundled. The type of
`tokens` comes from `@sigil-ui/tokens`; install `@sigil-ui/tokens@3.0.0` as a dev dependency to have
it typed.

## What each entry exports

| Import | What |
| --- | --- |
| `solid-ditto` | core controls and shared helpers: `Button`, `IconButton`, `Checkbox`, `TextField`, `NumberField`, `Textarea`, `Select`, `StatusDot`, `ListRow`, `SelectableList`, `BulkProgress`, `Tabs`, `Menu`, `ConfirmDialog`, `CommandPalette`, `CopyButton`, `Markdown`, `Diff`, the icons, `Kbd`, `formatElapsed`, `excerptFile`, `highlightCode`, `parsePatchFiles`, the settings-form helpers, settings search (`searchSettingFields`, `SettingsSearch`, `SettingsSearchNotes`, `Highlight`), `applyTheme`, `tokens` |
| `solid-ditto/chat` | `AgentChat` and its types (`ChatState`, `ChatItem`, `ChatStatus`, `ChatProposal`, `ChatReply`, `AgentChatActions`), `ChatView`, `Thread`, `Message`, `StreamingText`, `Steps`, `Step`, `StatusLine`, `Composer`, `Queue`, `ApprovalCard`, `Quote`, `EmptyState`, `Suggestions`, `ErrorNotice`, `CodeBlock` |
| `solid-ditto/viz` | `ViewFigure`, `ViewBlock`, `Treemap`, `validateView`, `parseViewBlocks`, `AGENT_GUIDE`, `VIEW_FENCE`, `VIEW_KINDS`, `MAX_VIEW_BYTES`, and the view types |
| `solid-ditto/plugin-page` | `connectHost`, `parentLink`, `createFakeHost`, `CallError`, `readHostMessage`, `readPageMessage`, `callArgsRefusal`, `PROTOCOL_VERSION`, the call limits, `ANSWER_TIMEOUT_MS`, and the message types |
| `solid-ditto/styles.css` | all the CSS: the Katagami fonts, Sigil's `--s-*` variables and element defaults, the core controls' styles, the chat's `--sc-*` tokens and styles, and the charts' `--dt-*` colors and styles |
| `solid-ditto/themes/prompting-time.css` | the chat drawn with the core's `--s-*` variables, as Prompting Time draws it |

The root doesn't export the chat, the charts, or the plugin page protocol. The chat imports
`CopyButton`, `Kbd`, and the time helpers from the core; the charts use the core's dialog and the
chat's `--sc-*` tokens; the plugin page protocol uses only `applyTheme`, and no CSS.

Every component, prop, key binding, view kind, and theme token is in
**[docs/REFERENCE.md](docs/REFERENCE.md)**: [Core](docs/REFERENCE.md#core),
[Chat](docs/REFERENCE.md#chat), [Viz](docs/REFERENCE.md#viz),
[Plugin page](docs/REFERENCE.md#plugin-page), [Theming](docs/REFERENCE.md#theming), and
[Migrating from solid-chat-ui and @prompting-time/ui](docs/REFERENCE.md#migrating-from-solid-chat-ui-and-prompting-timeui).
The design and its reasons are in [docs/DESIGN.md](docs/DESIGN.md) and
[docs/viz-design.md](docs/viz-design.md).

## Develop

```sh
npm install
npm test                          # vitest: behavior, keys, ARIA, axe, theme contrast, theme files
npm run typecheck
npm run gallery                   # chat: http://localhost:5190/gallery/index.html, core: /gallery/core.html, viz: /gallery/viz.html
npm run check:gallery             # axe with color contrast, keyboard paths, in Chrome and WebKit
npm run build                     # dist/index.js, dist/chat.js, dist/viz.js, dist/plugin-page.js, dist/types
```

After changing `theme.ts`, run `npx vitest run src/theme.test.ts -u` to rewrite `src/theme/sigil.css`
and `src/theme/tokens.ts`. Solid 2 and its packages publish almost daily; pin releases at least 7
days old, including Solid's own dependencies, which `overrides` in `package.json` pins.

## License

[MIT](LICENSE). The Katagami fonts carry their own license in `fonts/`.
