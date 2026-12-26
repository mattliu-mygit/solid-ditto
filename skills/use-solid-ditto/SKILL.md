---
name: use-solid-ditto
description: Use when building or changing a Solid 2 page with solid-ditto (Ditto) - a Prompting Time plugin page, an agent chat (AgentChat, Composer), charts from JSON views, or core controls - when styling such a page or picking colors, or when moving a page to a new solid-ditto version.
---

# Use solid-ditto

Ditto is Solid 2 components for pages that show agents' work. It keeps no state: the page keeps
the data, Ditto draws what it is given and calls back when the user acts. The references, which
win over this skill:

- `README.md` "What each entry exports": every export, by entry.
- `docs/REFERENCE.md`: how the parts fit (Core, Chat, Viz, Plugin page, Theming).
- The TSDoc beside each export: every prop and default.
- The gallery (`npm run gallery` in a Ditto checkout: `http://localhost:5190/gallery/index.html`
  for the chat, `/gallery/core.html`, `/gallery/viz.html`; data in `gallery/*fixtures.ts`): the
  working reference for how each component is meant to look and be used.

## Install an exact version

```json
"dependencies": { "solid-ditto": "0.20.0" }
```

Pin the exact version, no `^`. Peers: `solid-js` and `@solidjs/web` 2.0.1 or later; Solid 2
publishes almost daily, so pin Solid releases at least 7 days old, and pin `@solidjs/compiler` and
`@solidjs/signals` to the same 2.0.x with `overrides` (as Ditto's own `package.json` does). Ditto
is first-party, so its exact reviewed version may skip a package manager's release-age wait: with
pnpm's `minimumReleaseAge`, list it in `pnpm-workspace.yaml`'s `minimumReleaseAgeExclude`
(`- solid-ditto@0.20.0`) with a comment saying when it turns a week old, and drop the entry then.
Third-party packages, Solid included, wait the full week.

Import the CSS once per page: `import "solid-ditto/styles.css";`.

## Entries

| Import | Use it for |
| --- | --- |
| `solid-ditto` | Core controls (`Button`, `TextField`, `Select`, `Menu`, `Tabs`, `ConfirmDialog`, `CommandPalette`, `ListRow`, `SelectableList`, `BulkProgress`, `Markdown`, `Diff`, icons) and helpers below |
| `solid-ditto/chat` | `AgentChat`, `Composer`, `AgentPicker`, `ChatHistory`, `SplitPane`, and the chat's parts |
| `solid-ditto/viz` | `ViewFigure`, `ViewBlock`, `validateView`, `AGENT_GUIDE`, `VIEW_FENCE`, `Treemap` |
| `solid-ditto/plugin-page` | Prompting Time's page protocol 2: `connectHost`, `parentLink`, `createReader`, `createFakeHost`, `CallError`, `readHostMessage` |

The root exports none of the other three; import each from its own entry.

## A Prompting Time plugin page

```ts
import { CallError, connectHost, parentLink } from "solid-ditto/plugin-page";

const host = connectHost(parentLink(), {
  open: (route) => show(route),        // the user opened an item or blocker
  changed: () => readAgain(),          // files changed in the plugin's state folder (null: anything)
  // theme: left out, the page follows Prompting Time's light or dark with applyTheme
});
host.ready();
const tasks = await host.call("tasks");
try {
  await host.call("send", ["--item", id]);   // Prompting Time confirms first when the manifest says so
} catch (error) {
  if (error instanceof CallError && error.failure.stage === "cancelled") return;  // not a failure
  throw error;
}
```

A page that reads again on each `changed` notice reads through `createReader(host).read(action,
args)`, which runs one read at a time per action and arguments and once more for asks made while
it ran, so a burst of notices costs two reads, not one each.

Never pass `--print` or `--expect` in `args`: Prompting Time adds them and refuses a call that
holds them. Links go through `host.openUrl(url)`, images and PDFs through `host.openFile(path)`,
and a Start button through `host.start()`. In tests, pass
`createFakeHost({ actions, confirmActions, preview, confirm, openOnReady, openUrls, openFiles })` in
place of `parentLink()`; it refuses what Prompting Time refuses. A page with its own link checks each host message with
`readHostMessage(data)` (null when it isn't one). Build the page as one HTML file with relative
asset paths (Vite `base: "./"`); the frame allows no fetches.

## A chat

`AgentChat` draws a chat exactly as eevee-chat's read action returns it (`ChatState`) and calls
the page's actions:

```tsx
<AgentChat state={chat()} actions={{ send, steer, stop, answer, queueEdit, queueRemove, queueResume }}
  renderText={(text) => <Markdown content={text()} />} />
```

The page reads the chat again after each change; approvals are answered by the plugin's confirmed
action. While the agent works, Enter steers, ⌘↵ queues, Esc stops. The composer is one box with
its controls inside: a side panel adds `header`, `composerToolbar` (`ComposerChip`s),
`composerToolbarEnd` (`<AgentPicker variant="compact" …>`), and the context ring's
`contextBudgets` / `contextBudget` / `onContextBudget`, with `contextDefaultBudget` when the page
knows the size Default compacts at ("Default (500k)"); pass the budgets and `onContextBudget` from
a chat's start, since with them the ring is drawn empty before the first turn reports, so a new
chat can set "Compacts at". A `ComposerChip` for a level the user can't
change there takes no `onClick` or `items` and is words with its tooltip, not a button; pass its
`label` ("Permissions: Auto"), which a screen reader reads. Where a chat is called something else,
pass `ChatHistory` its `label` and `searchLabel` ("Your requests", "Search requests"), and its
`listLabel`, `loadingLabel`, `emptyLabel`, `noMatchLabel`, and `untitledLabel`, and AgentChat
the `headingLevel` that fits the page's headings for its approval and question cards. Use the parts alone (`Thread`, `Message`,
`Steps`, `Composer`, …) only for a timeline that isn't an eevee-chat chat. A page on its own
`Composer` draws AgentChat's ring with `<ContextRing context budgets budget defaultBudget onBudget />` in
`toolbarEnd` before `<AgentPicker variant="compact" …>`; the row keeps both at 320 pixels. Lay out a page beside its
chat with `SplitPane`; below `stackBelow` it stacks, or with `narrow="tabs"` makes the page and
the pane two tabs, or with `narrow="cover"` opens the pane over the page from a button, the focus
moving for you (`paneOpen`, `onPaneOpenChange`, and `narrowControls={false}` when the page draws
its own tabs or button). A timeline of Messages whose `headerActions` hold a Copy each passes
`Thread`'s `roveHeaderActions`, so they are one Tab stop. AgentChat draws the newest 80 rows and older ones as the reader scrolls up;
a page that reads only a window of a long chat (eevee-chat's `first_seq` and `has_older`) passes
`hasOlder` and an `onLoadOlder` that reads the items before `first_seq` and puts them in front.

`AgentPicker` takes `onNewChat`, since a conversation can't move between AIs; pass one of
`onNewChat` and `onSwitchAi`. A product that routes each turn between AIs passes `onSwitchAi`
instead (the change applies from the next turn), `auto` for an "Auto" entry before the AIs, with
its `label`, `detail` (the tooltip, such as what Auto ran last turn), `efforts`, and `profiles`
under "Routes by" while Auto is chosen, and `extraEfforts` for its own efforts before the model's, such as "Auto" and
"Provider default", whose values must not be a model effort's, such as "high". An `ais` entry may
be `disabled`, with why in its `description`, and so may `auto` (`disabled`, `disabledReason`),
which keeps its row and "Routes by" from being chosen. A product that passes none of these sees no change
(docs/REFERENCE.md, AgentPicker). The models start with "Default", the AI's own model, which
calls `onChoose` with no `model`; where no model runs something else, such as Wooper's configured
ask model, pass `defaultModel={{ label, description }}` to name it, in the menu, the row's select,
the face, and the search. To name a model elsewhere as the face does, such as what Auto ran
last turn, import `readableModel` and `shortModel` from solid-ditto/chat rather than copying them:
`shortModel(option?.label ?? readableModel(model))`. A model the product can't run now stays
listed, disabled with why, through `modelUnavailable={(family) => reason}`. `title` is the compact face's tooltip in place of the whole
name, such as why the AI is the one it is; while Auto is chosen `auto.detail` wins over it.

## Diffs

`<Diff file={file} />` draws one file of `parsePatchFiles(patch)`. For a review of many files, pass
`lazy` so each file draws as it nears the view (`lazy={{ root: scroller }}` when the page knows
its scroller, which spares Diff finding it), call `warmHighlighter({ paths })` once the page
knows the files, and read the code's structure from `onTokens` rather than `highlightCode` again.
`configureHighlighter({ engine: "wasm" })` is faster where the page's policy allows
`'wasm-unsafe-eval'`, and falls back where it doesn't (docs/REFERENCE.md, Core). A file of more
than 1,500 rows draws in parts on its own; `onDraw` and `onTokens` come once its last part is
on the page.

## Charts

The page computes every number; Ditto only draws. Build a view object and pass it to
`<ViewFigure view={view} />`, or let an agent write one in a `ditto-view` fence:

```tsx
<Markdown content={reply} fences={{ [VIEW_FENCE]: (fence) =>
  <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />
```

`AGENT_GUIDE` is the view format as Markdown for an agent's prompt; `validateView(json)` checks
untrusted JSON and returns each problem with a code and path. For an app's own SVG chart, use
`scale`, `niceStep`, and `pressKeys` from `solid-ditto/viz`.

## Shared helpers (core entry)

- `createFeedback()` and `<FeedbackLine line={feedback.line()} onDismiss={feedback.clear} />`: an
  action's line. `feedback.run("Queuing 4 reruns…", async () => ({ text: "Queued 4." }))` shows the
  pending words at once, "still working" after `FEEDBACK_SLOW_MS`, then the result or the error. A
  cancelled Prompting Time confirmation reads as words, not "Failed:".
- `createNarrowFold(minRem)`: `observe` the view's element as its `ref`; draw a rail while
  `folded()`, whose button calls `open`.
- `<Button shortcut="Meta+Enter Control+Enter">`: aria-keyshortcuts and a `<kbd>` hint, "⌘↵";
  don't put a Kbd in the label. `Menu`'s `tabIndex={-1}` keeps a row's ⋯ out of the Tab order.
- `readStorage(key)` / `writeStorage(key, value | null)`: localStorage that never throws, since a
  sandboxed page may have none.
- `formatLocalTime(time)` and `formatElapsed(ms)` (`"42 s"`, `"3 min 5 s"`).
- `applyTheme(mode)`: sets `data-theme` (the plugin-page link calls it for you).
- `settingFields`, `formValue`, `changedSettings`, `searchSettingFields`: the settings form
  Prompting Time draws, for a page that draws the same form.

## Colors: Sigil tokens only

Every color comes from Sigil's `--s-*` CSS variables in `styles.css`, which switch for light and
dark. **Never write a raw color** (hex, `rgb()`, a named color) in a page's CSS or inline style:
it breaks dark mode and the contrast tests' guarantees. Use `--s-text`, `--s-text-muted`,
`--s-surface`, `--s-background`, `--s-border`, `--s-primary`, `--s-error`, `--s-warning`,
`--s-success`, and so on (`src/theme/sigil.css` lists them all). Chart colors:

- `--s-chart-series-1` … `-16` for series, always with a marker shape or number beside them.
- `--s-chart-positive`, `-negative`, `-warning`, `-neutral` for tone words beside a mark.
- Fills for tiles and bars: `--s-chart-fill-danger`, `-warning`, `-neutral`, `-success` for
  alarms; `--s-chart-fill-accent`, `-accent-muted`, `-neutral-subtle` for calm maps;
  `--s-chart-fill-text` for text on any fill.

Restyle by setting a variable on `:root` or an ancestor after `styles.css`, as `light-dark()` of
both values; a plain value replaces both, so a light color shows in dark mode too. Muted and subtle
text already keep 4.5:1 on every surface, so don't override them for contrast. In the chat, color carries at most three meanings: danger, the primary button, and
neutrals; running work brightens instead of taking a color. A state the page draws only as a background or a
shadow (a selected row's fill, a colored dot) vanishes in Windows' contrast themes: give it a
border or outline in a system color (`CanvasText`, `Highlight`) inside `@media (forced-colors:
active)`, as Ditto's own components do.

## Taking a new version

Read the `release: X.Y.Z, …` commits since your version (`git log --oneline` in solid-ditto).
A release that breaks something says "Breaking:" in its message, with what to do instead and what
each product changes; the `!` commits before it (`refactor(chat)!: …`) give the detail. Set the new
exact version, update the lockfile with the project's package manager, adjust the release-age
exemption, and run the page's tests and typecheck. The chat's types (`src/chat/agentChat.gen.ts`)
are eevee-chat's `bindings/chat-format.ts` at the eevee commit the file's header names, and a
format change ships in eevee-chat and Ditto together: a release that says it follows a new eevee
commit needs the plugin's eevee-chat at that commit or later.

## Common mistakes

- `^0.20.0` or `latest`: pin exactly.
- Importing `AgentChat` or the viz from `solid-ditto`: each has its own entry.
- Raw hex colors or a separate dark stylesheet: use `--s-*` variables.
- Treating a cancelled confirmation as an error: check `failure.stage === "cancelled"`.
- Computing statistics in Ditto: pass every number, ranges included, in the view.
- Copying a helper a product already had (feedback line, narrow fold, storage, time): use Ditto's.
