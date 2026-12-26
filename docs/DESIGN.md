# Ditto design

Ditto (`solid-ditto`) holds Solid 2 components for apps that show agents' work: the core controls
that were `@prompting-time/ui` (root import, documented in [REFERENCE.md](REFERENCE.md)'s Core section), the chat
that was `solid-chat-ui` (`solid-ditto/chat`), which the rest of this document describes, and
charts and experiments (`solid-ditto/viz`, designed in [viz-design.md](viz-design.md)).

The chat: plain Solid 2 components for an agent chat: the conversation list, messages, the live steps an agent
takes, the composer, the queue of messages waiting to send, and permission prompts. Each app keeps
its own state and talks to its own backend. The library draws what the app hands it and calls the
app back when the user acts.

Written 2026-12-07, before the code, from an inventory of the two first consumers: Wooper's Ask
panel (`page/src/review/Ask.tsx` at `0eb1fbd`) and Prompting Time's conversation view
(`src/features/timeline/*`, `src/features/inspector/ApprovalCard.tsx`).

## Decided by the user

- Two consumers: Prompting Time's conversations (Devin, Codex, Claude) and Wooper's Ask.
- Its own repository. It does not depend on `@prompting-time/ui`; it is themed through CSS variables.
- Components only. No chat state, no runtime, no HTTP or stream connector.
- Learn from assistant-ui, Vercel AI Elements, `@kitn.ai/ui`, and light-chat, and do not repeat what
  the kitn prototype lost (see "Lessons from the kitn prototype").
- 2026-12-08: a `ChatView` composite, and steering and queueing in `Composer`, for Prompting
  Time, Wooper's Ask, and a third consumer, Monopole's hill-climb chat. Built here, borrowing
  ideas rather than code:
  - [Codex CLI](https://github.com/openai/codex/issues/10690): while the agent works, Enter steers
    (sends now, into the current turn) and Tab queues (sends after the turn), with a hint under the
    box, "Enter steers · Tab queues". Codex's Esc that interrupts and sends a pending steer is left
    out.
  - [assistant-ui's ExternalStoreRuntime](https://www.assistant-ui.com/docs/runtimes/custom/external-store):
    the app owns the messages, and features turn on by which callbacks it passes.
  - [UISet's chat kit](https://uiset.dev/docs/kits/chat): a composer with `onQueue` queues what is
    typed while the agent runs instead of refusing it; the queue has Remove and Send now.
  - Still components only: `ChatView` holds no messages and no runtime.
- 2026-12-09: "How do other harnesses do it? Let's emulate them." The keys while the agent works
  follow the comparison in [keyboard-research.md](keyboard-research.md): Esc in the box stops, the
  other of steer and queue moves from Tab to a modified Enter, and Tab moves the focus again.
- 2026-12-09: combine `solid-chat-ui` and `@prompting-time/ui` into one library, Ditto, published on
  npm as `solid-ditto`, with sub-paths for core (the root), chat, viz, and experiment. Viz and
  experiment come next, per [viz-design.md](viz-design.md). This replaces "It does not depend on
  `@prompting-time/ui`" above: the chat now uses the core's `CopyButton`, and the two keep their
  own CSS variables (`--s-*` for the core, `--sc-*` for the chat).
- 2026-12-10: build `solid-ditto/viz` as [viz-design.md](viz-design.md)'s "Decided 2026-12-10"
  records: seven fixed view kinds plus an `experiment` composite, no chart grammar; the app (Golem)
  computes metrics and agents may attach views; views travel in chat as fenced `ditto-view` blocks
  (`parseViewBlocks`, `ViewBlock`, `validateView`, `AGENT_GUIDE`); a 16-color palette with marker
  shapes and numbers, and green, red, orange, and gray tone words, scoped to viz (`--dt-*`), so the
  three meanings of color below still hold for the core and the chat; large views are never cut
  silently ("Show all", scrolling boxes the reader can make taller, "Open larger"), and only views
  over 1 MB are refused. Every view has a title and a one-sentence summary above the chart, "Show as
  table", details on click or Enter (never hover), and SVG drawn by hand, ported from Golem's
  charts. Ditto's `Markdown` gains a `fences` prop so an app can draw a fence language its own way.
- 2026-12-10: build the six additions [viz-research.md](viz-research.md) ranks highest, as
  `solid-ditto` 0.3.0: several `metrics` per view with a metric picker and a best first / worst
  first button (ranking, intervals, ladder, and one picker for a whole experiment); a `dist` kind;
  scatter's Pareto frontier, log axes, and lines through a group's points; a `bump` kind; heatmap
  `mode: "matrix"`; and `facet` on rows and points with one highlight across facets and across an
  experiment's views. The view format moves to `ditto_view: 2`, and `validateView` still reads 1 as
  2. The library stays free of statistics: the app passes each value's range, count, rank range, and
  tone per metric, and the library only sorts, ranks, finds the frontier among the points it is
  given, and works out the quartiles and densities a box or raincloud draws.
- 2026-12-10: charts must read well in a side panel 360 to 520 pixels wide, as `solid-ditto` 0.4.0.
  Drawn small they compress their details; "Maximize" (formerly "Open larger") shows everything.
  `ViewFigure` draws compact with `mode="compact"`, and a `full` figure draws compact while it is
  narrower than 560 pixels (a ResizeObserver on the figure; the dialog "Maximize" opens always
  draws full). Compact: the first 5 rows and "and N more", shortened labels, no range columns,
  fewer ticks, no secondary captions, controls on one row. From the viz-variants study of Golem's
  judge study, the user picked, and the gallery's study now draws only these:
  - agreement: compact, each judge against the rest with a "Disagrees most with" column; full,
    that list above the matrix colored around its median with turned column names, a caption
    line, and a key in words (an experiment: the list is its leaderboard, the matrix its view);
  - time against quality: ranges and group lines only for the picked point, names on frontier and
    highlighted points, the log axis fitted to the data; "Show as table" ranks by quality with the
    time beside;
  - leaderboard: the axis fitted to the data, with "Axis starts at 0.75, not 0";
  - ladder: the leader (or the picked judge) in color with its name at its line's end, the others
    gray;
  - distributions: one row per judge, its scores side by side, colored by rung.
  The losing variants left the gallery, and the format options only they used, heatmap
  `numbers: "none"` and scatter `intervals: "none"`, left the library before release.
- 2026-12-11: from [ux-principles.md](ux-principles.md), `solid-ditto` 0.5.0 quiets a panel of
  charts: "Table" and "Maximize" sit in one quiet row at the title's end instead of a button under
  each chart; the chart box and the experiment lose their borders, so a chart in an app's card is
  one box deep; the hint on picking a mark shows only while the keyboard is in the view; rows
  without groups draw gray marks; and a row with a `count` ("4 of 6") shows it in place of its
  value.
- 2026-12-23, `solid-ditto` 0.11.0: one theme. The chat and the charts read Sigil's `--s-*`
  variables, as the core does, and the charts' palette moves into Sigil's `--s-chart-*` group; this
  replaces the chat's `--sc-*` tokens and the charts' `--dt-*` ones above, which every app pointed
  back at Sigil anyway. Exports no app uses are gone, `ChatView` takes its conversation as
  children, and `solid-ditto/plugin-page` serves Prompting Time's host as well as the page.
- 2026-12-23: a side panel's chat like Cursor's, Windsurf's, VS Code Copilot's, and Claude
  Desktop's: one rounded composer box with a toolbar row inside it and an icon send button that
  turns into Stop while a turn runs; a compact AgentPicker, one button opening a menu, for that
  toolbar; and a chat history behind a clock button in the chat's header, beside New chat. The old
  layout's separate text buttons stayed beside it until `solid-ditto` 0.16.0.
- 2026-12-23, `solid-ditto` 0.16.0: the composer box is the Composer's only layout. Its `layout`
  prop, the row of text buttons, and `keyHint`, which only that row showed, are gone.
- 2026-12-24, `solid-ditto` 0.18.1: quiet text reads on every fill it sits on. Muted text was 4.2:1
  (light) and 4.1:1 (dark) on a hovered button or a highlighted menu item, and Sigil's light subtle
  text, which pages write counts and metadata in, 2.4:1 on white. Muted text is now 4.5:1 or more
  on the background, every surface, and both button fills in both modes, and subtle text on the
  background and every surface, each still lighter than the text above it. Sigil's light green and
  orange were 3.8:1 and 3.2:1 on white and its red 4.3:1 on the sunken surface, yet forms, failed
  steps, and a Diff's line numbers write text in them; light mode's are now `#00754c`, `#9f4600`,
  and `#b91c1c` (the chat's and the charts' red), Sigil's hues, each 4.5:1 or more as text on the
  background, every surface, its tint, and a Diff's lines and line numbers, and 3:1 or more as a
  dot on a button's fills and a highlighted row. A hovered or selected `ListRow` took the elevated
  surface, the page's own white in light mode, so only the bold title showed it; it now takes the
  hovered button's fill there (1.27:1 on white; dark mode keeps the elevated surface), and the
  selected row also gets a bar at its start, as a current `SelectableList` row does, in both modes.
- 2026-12-24, `solid-ditto` 0.19.0: what a background or a shadow says shows in forced colors
  (Windows' contrast themes), and no status is told by color alone where Ditto draws it. Status
  dots, selected and picked rows' bars, highlighted menu items and chats, a Diff's changed and
  marked lines, the streaming cursor, and SplitPane's line take borders, outlines, or `+` and `-`
  in system colors there; a heatmap's cells and an outcome bar's parts keep their colors.
  ChatHistory's running and waiting chats, told apart by a gray or orange dot, say "Running" or
  "Waiting for you" too. `prefers-contrast: more` changes nothing.
  AgentPicker also serves a product that routes each turn between AIs, as Prompting Time does; a
  product that passes none of these props sees no change:
  - `auto` lists an "Auto" entry before the AIs. While it is chosen, the face is its `label`
    ("Auto · Best fit") with `detail` as the tooltip, no AI is checked, the models, the search, and
    Fast go, and Effort lists `auto.efforts`. In the compact menu, `auto.profiles` are then a "Routes
    by" group after Auto, calling `auto.onProfile`.
  - `extraEfforts` are the product's own efforts, listed first in Effort, such as "Auto" and
    "Provider default"; a model or Fast change keeps one. Their values must not be a model effort's.
  - An `ais` entry may be `disabled`, with its `description`, such as why the AI can't run, under
    its name in the compact menu and as its option's tooltip in the row.
  - `onSwitchAi(ai)`, when given, replaces `onNewChat`: choosing an AI switches it, and the picker
    says the change applies from the next turn. `onNewChat` is optional now; pass one of the two.
  - New: `AgentPickerAuto`, `auto`'s type, from solid-ditto/chat.
  - The gallery draws a routing picker, row and compact, and check:gallery opens its menu in Chrome
    and WebKit, inside the window, on Auto and on Devin's whole list.
- 2026-12-25, `solid-ditto` 0.19.1: AgentPicker can go back to the AI's own model. Once a listed
  model was chosen, the compact menu had no way back to none, and the row's Model select showed
  "Default model" only while no listed model was chosen. Both now list "Default" first among the
  models ("The AI's own default model" under it in the compact menu, under Model before the
  makers' groups), checked while the choice has no model; choosing it calls `onChoose` with no
  `model`, keeping `context_budget` and an extra effort and dropping a model's own effort. Every
  product with the picker sees the row. `title` is the compact face's tooltip in place of the whole
  name, such as why a pinned AI is the one it is, and the row's group title; the order is
  `auto.detail` while Auto is chosen, else `title`, else the whole name.
- 2026-12-25, `solid-ditto` 0.19.2: a long chip no longer pushes the composer's ring and picker
  over it and Send. `toolbarEnd` took the room the toolbar left (flex-basis 0, no minimum), so a
  chip as long as Wooper's "Full, in the review's sandbox" at 320 pixels left it none, and the
  ContextRing and the compact picker spilled out of it onto the chip and Send (the idle side pane
  did too at 220 pixels). `toolbarEnd` is now a grid whose narrowest is its controls' narrowest,
  the ring's 24 pixels and the compact picker's 4rem, so past that the toolbar gives way: it wraps
  and the chip's words end in "…". check:gallery draws a side pane with that chip and checks the
  row at 320 and 240 pixels in Chrome and WebKit. `auto.disabled`, with `disabledReason`, shows
  Auto and its "Routes by" profiles disabled and calls neither `onChoose` nor `onProfile`, as a
  disabled AI in `ais`, for a product that can't switch now, such as Prompting Time while a turn's
  interruption is pending. `defaultModel` (`{ label?, description? }`) says what a choice with no
  model runs, where that isn't the AI's own default: its `label` names the Default row, the row's
  Default option, and the compact face while no model is chosen, and is what a search matches from
  its start; `description` replaces "The AI's own default model". New: `ContextRing` and
  `ContextRingProps` from solid-ditto/chat, the ring AgentChat draws, with its props `context`,
  `budgets`, `budget`, and `onBudget`, for a page on its own `Composer`; it goes in `toolbarEnd`
  before the compact picker, and the grid above keeps both there. check:gallery draws such a
  Composer with the long chip and checks its row at 320 and 240 pixels. The plugin pages' and
  Prompting Time's frontend audit found these, fixed in the same release:
  - The user's message bubble was the page's own white in light mode, so only its indent showed
    it. It is now on the sunken gray there (1.14:1 on white, its text and time 4.5:1 or more on
    it); dark mode keeps the elevated surface. In forced colors it gets a border.
  - The ContextRing, an arc at 9%, looked like a loading spinner. It is now a gauge, a circle with
    a wedge that fills clockwise from 12 o'clock. Its popover's bar has a key naming each part and
    its tokens ("Used 46k", "Left before it compacts 454k", "Rest of the window 500k"), and
    `defaultBudget` (AgentChat's `contextDefaultBudget`) names Default's size, "Default (500k)",
    when the product knows it; Ditto doesn't, since a product may set its own.
  - A `ComposerChip` with neither `onClick` nor `items` was a button that did nothing, named only
    by its word. It is now the same words with the tooltip, no button, and a screen reader reads
    its `label`, such as "Permissions: Auto", in their place.
  - AgentChat's status button said "1 request waiting", which in a product whose tasks are requests
    reads as a queued task. It now names what waits: "1 approval waiting", "2 questions waiting",
    or "1 approval and 1 question waiting". `ChatHistory`'s `searchLabel` names its search box
    (default "Search chats").
  - A `.pt-input`'s built-in width (20 characters, wider in WebKit) set the least width of a column
    holding it, so a sidebar with a search field couldn't narrow past 383 pixels in WebKit. It now
    has `inline-size: 100%`, which adds nothing to the column's least width; a `.pt-input` outside
    a flex row now fills its container rather than its built-in width.
  - An svg in a `Button`, such as a back arrow, drew at 0×0; it now takes the icon size
    IconButton's does.
  - `ListRow`'s title and meta line, and a treemap tile, cut to their width, have their whole
    text as a tooltip.
  - In forced colors, a treemap's tiles drew alike and its legend's swatches and the context bar
    vanished. The tiles and swatches keep their colors there, as a heatmap's cells do, each swatch
    outlined, and the bar is drawn in the text and gray system colors.
  - A step's MCP tool, such as `mcp__golem__experiment_new`, reads "golem · experiment new", the
    name kept in its tooltip.
  - The approval card's heading level was already `headingLevel` (ApprovalCard's and AgentChat's).
  - A new chat had no ring until a turn reported its usage, so nowhere to set "Compacts at"
    before the first turn. While `context` is null, a ContextRing given `budgets` and `onBudget`
    (AgentChat's `contextBudgets` and `onContextBudget`) is now drawn empty, named "Context: no
    turn has reported yet", and its popover says so and offers "Compacts at"; the first turn's
    usage fills the same ring. Without them a null context still draws nothing.
  - An approval's title with a long path and no space to break at, such as "GET
    repos/acme/app/pulls/12/comments", overflowed its card in a 320-pixel column (Golem measured
    230 pixels of contents in a 196-pixel card). The approval's title, source, scope, and status,
    and a question and its options, now wrap anywhere, as the detail already did; check:gallery
    draws such an approval at 320 pixels.
  - `readableModel` and `shortModel`, which the compact AgentPicker's face names a model with, are
    exported from solid-ditto/chat, so a page names a model as the face does.
  check:gallery checks a Button's icon size, a column with a text field narrowing in Chrome and
  WebKit, and the treemap's tones, its swatches, and the context bar in forced colors. What each
  product changes: Wooper names its ask model there, since a choice with no model runs Wooper's
  configured ask model, not the CLI's default, and passes its read-only level chip's `label`
  ("Permissions: Auto"); Prompting Time draws the ring in its Composer's `toolbarEnd` before its
  picker, and names what Auto ran last turn with `readableModel` and `shortModel` rather than its
  own copies; Rotom passes `searchLabel` ("Search requests") and AgentChat's `headingLevel`; a
  product gets the empty ring in a new chat by passing `contextBudgets` and `onContextBudget` (or
  ContextRing's `budgets` and `onBudget`), and may pass `contextDefaultBudget`; the others see the
  fixes with no change.
- 2026-12-25, `solid-ditto` 0.20.0: the items the December frontend audit deferred, each
  reproduced or measured first. A streaming `Markdown` draws again only the blocks that changed:
  a block that parses as before is the object drawn before, and a list, quote, or table keeps its
  element and matches its children by position (30-chunk reply: 25 nodes a chunk to 3, and a
  selection in a finished paragraph survives). `Diff` draws a file of a patch of more than 1,500
  rows in parts through Pierre's render range, Shiki tokenizing a slice at a time from the last
  slice's grammar state (WebKit, 4,078 lines: first rows 216 to 33 ms, longest task 290 to about
  170 ms; the rest is WebKit laying out the whole file again, which virtualized rows would take,
  at the cost of the browser's find). `SplitPane`'s `narrow` ("tabs", "cover") folds the pane
  below `stackBelow`, so Golem's rail, Trubbish's Ask tab, and Wooper's covering panels can
  become one primitive. `AgentPicker`'s `modelUnavailable`, `Menu`'s `tabIndex`, `Thread`'s
  `roveHeaderActions`, `Button`'s `shortcut`, and `ChatHistory`'s words take the places where
  Prompting Time and the plugins reached into Ditto's DOM or hard-coded words.
  The products' re-audit then found five more, each reproduced first. `CommandPalette` gave the
  focus back while Zag's focus trap still held it, so the trap pulled it into the closing palette
  and it fell to the page's body; it now waits for the trap to let go. An open `Menu`'s list is
  drawn in the landmark or dialog its button is in, fixed to the window, and `SplitPane`'s border
  sits in a small region named as it is, rather than a landmark around the pane, which would hold
  the pane's own `aside`: both were outside the page's landmarks (axe's "region"). Chart marks,
  treemap tiles, and `ListRow` have names that start with their visible text (WCAG 2.5.3), with
  spaces between the drawn parts so the text reads as the name does. `Diff`'s scrolling columns of
  code take the focus with a name ("score.go, new lines"), and Pierre's icon-only expand buttons
  get one. A treemap group's cut label and a bump chart's cut name have the whole text as a
  tooltip. `check:gallery` now runs these axe rules on whole pages, a menu open and inside Diff's
  shadow DOM too.

## Follow the frontier agents

When a chat behavior is in question, do what the newest agent products agree on, and when they
split, follow the majority and the newer change. The keyboard comparison, with every harness and its
sources, is [keyboard-research.md](keyboard-research.md). Checked 2026-12-08:

| Behavior | Codex | Claude Code | Cursor (Grok Build) | This library |
| --- | --- | --- | --- | --- |
| Enter while the agent works | steers: added to the running turn after its next tool call | queues | steers since 3.25 (at the next tool call) | steers (`onSteer`) |
| Queue while it works | Tab | Enter | Tab | ⌘↵ (`onQueue`); Tab moves the focus |
| Stop while it works | Esc | Esc | ⌘⇧⌫ | Esc in the box, or Stop |
| Stop with messages queued | puts them back in the composer, unsent | sends them next | keeps them unsent; a follow-up can go first | holds the queue: "Queue paused", Resume or Send now |
| Send a queued message now | Esc interrupts and sends pending steers | Ctrl+Enter | Send now, or Enter twice | Send now on the row |

Sources: [Codex steer](https://github.com/openai/codex/issues/10690), [Codex interrupt restore](https://github.com/openai/codex/blob/31519549/codex-rs/tui/src/chatwidget/input_restore.rs),
[Claude Code interactive mode](https://code.claude.com/docs/en/interactive-mode),
[Cursor queue](https://forum.cursor.com/t/it-is-unclear-how-to-revive-current-request-if-i-already-have-queued-chats/155801),
[Cursor queue vs steer](https://www.cuestash.com/guides/queue-messages-in-cursor-agent).
Steering inside a running turn needs the agent's support (Codex's `turn/steer`, ACP version 2's
prompts during active work); over ACP version 1 an app can only stop the turn and send next.

## Inventory

### What both apps draw (the library's job)

| Piece | Wooper Ask today | Prompting Time today |
| --- | --- | --- |
| Scrolling conversation | `.ask-panel-body`, scrolls, never follows new text | `.timeline-scroll`: follows the end while you are at it, stops when you scroll up, "Jump to latest" |
| Your message | `p.ask-question`, bold | `article.timeline-message.user`, filled box at the right |
| Agent's message | `div.ask-answer-text` with `Markdown`, "AI: Claude" line | `article.timeline-message.assistant`, author line, icon Copy |
| Notices and failures in the list | — | `article.timeline-activity` (progress, lifecycle, notice, failure) |
| Text still being written | `div.ask-partial` with `Markdown` | the message is replaced as it streams |
| Steps the agent took | `ol.ask-steps`, one muted line per tool call | `ToolOperation`: title, Running/Succeeded/Failed, seconds, exit code, Show details; `ActivityGroup` folds finished ones: "3 completed operations" |
| Working line | `AskingLine`: "Asking…", "still working" after 10 s, Stop with `Esc` beside it | "Loading activity…", "Compacting…" |
| Error with Retry | "Failed: …" / "Interrupted: …" in red, Retry | `p.inline-error`, "Retry detail" |
| Composer | `<form>`: textarea, ⌘↵ sends, button says Ask or Queue, ↑ in an empty box edits the last queued message | auto-growing `Textarea`, Enter sends, Shift+Enter newline, ⌘↵ also sends, IME-safe; Interrupt beside Send; reasons it can't send; extra selects, Preview, help |
| Queue | `AskQueueList`: "Queued · 2", two-line rows that open on click, Send now / Edit / Remove, ⌘↵ saves an edit, Esc cancels, "Queue paused: why · Resume · Clear" | — |
| Quote of what the question is about | `figure.ask-context` "Selected in src/x.go:18" + blockquote | — |
| Empty conversation | hint paragraph | "No activity yet." |
| Suggested questions | Explain this code's "Ask a follow-up" buttons | — |
| Permission prompt | — | `ApprovalCard`: provider, operation, scope, details, Deny/Allow or Answer, a status line that takes the focus |

### What stays in each app

- **Wooper:** `createAsk` (panel state, selection quote, queued question from Explain), the
  selection bar and Comment box, `saveDraft` and `codeAnchor` (draft comments on `path:line`), the
  store's queue driver (`followUp`, `sendQueuedNow`, pause rules), ask statuses and Retry/Stop
  calls, the rail, the resize handle and `askWidth.ts`, the Ask / PR tabs, the other-conversations
  list, the panel-wide Esc (stop, else fold), the `Markdown` renderer from `@prompting-time/ui`.
- **Prompting Time:** paging, refresh, approval paging and reconciliation, scroll-anchor restore when
  older pages load, saved reading positions, grouping rules, lazy detail loading, provider routing,
  thinking and context-budget selects, Preview, the interruption dialog, `Markdown` and `CopyButton`
  from `@prompting-time/ui`, question fields inside approvals.

## Lessons from the kitn prototype

Each one is a requirement here:

1. Code blocks keep Copy, Go highlighting, and the page's code theme: the library renders no
   markdown and no code highlighting. Apps pass their renderer as children (`StreamingText`,
   `Message`). The core `Markdown` draws code blocks with Copy and the shared Shiki theme.
2. ⌘↵ to send: `Composer`'s `sendKey` is `"enter"` or `"mod-enter"`.
3. Live steps: `Steps` without a `summary` is always open. Folding is opt-in.
4. Queue and Stop together: while a turn runs and the box holds text, `Composer` shows the button
   that queues or steers beside Stop; neither disables the other.
5. Newlines: the library never parses text. Plain text is drawn with `white-space: pre-wrap`.
6. Labels never cut off: action buttons size to their label and wrap to the next line; no
   icon-only round buttons but the Composer's send and Stop, and `CopyButton iconOnly` when the
   app asks.
7. Typing detection in the host: no shadow DOM. Every input is a plain element, so
   `event.target` is the textarea.
8. One Solid: `solid-js` and `@solidjs/web` are peer dependencies; nothing is bundled.

## Components

Most components spread unknown props (`data-*`, `id`, `aria-*`) onto their root element and take
`class`; [REFERENCE.md](REFERENCE.md) lists the exceptions (Thread, Composer). Labels are props with English
defaults, except the Queue's own buttons. Class names start with `sc-`. `CopyButton`, `Kbd`, and
the time helpers are in the core (`src/`), which the chat imports; `CopyButton` and the time helpers,
`formatElapsed` and `formatLocalTime`, are exported, and `Kbd` is not.

### `Thread`

The scrolling conversation. Follows the end while the reader is at the end; scrolling up stops
following and shows "Jump to latest"; reaching the end again resumes.

```tsx
<Thread label="Conversation" autoFollow initialFollowing ref={(t) => (thread = t)}
        onFollowingChange={(on) => …} jumpLabel="Jump to latest">
  …messages…
</Thread>
// ThreadHandle: { element, following(), follow(), scrollToEnd(), scrollTo(top) }
```

- The scroller is `role="log"` (`live={false}` makes it a plain labeled region), focusable, labeled.
- `autoFollow` (default on) keeps the end in view when the content grows (a `ResizeObserver` on the
  content). An app that scrolls itself, as Prompting Time does when older pages load, turns it off
  and uses the handle.
- Jump to latest moves the focus to the scroller, so the focus doesn't fall to the page when the
  button disappears.

### `Message`

```tsx
<Message role="user" | "assistant" | "system" author="Codex · Auth refactor" meta="AI: Claude"
         time={iso} label="You message" context={<Quote …/>} headerActions={<CopyButton …/>}
         actions={<button>Add as draft comment on config.go:18</button>}>
  <Markdown content={answer} />
</Message>
```

An `<article>` named by `label` (default "Your message" / "Assistant message" / "Notice"). The
user's message sits at the end in a filled box (85% wide at most); the agent's is unboxed. `actions`
is a wrapping row of full-width labels.

### `StreamingText`

```tsx
<StreamingText streaming><Markdown content={partial} /></StreamingText>
<StreamingText text={partial} />   // plain text, newlines kept
```

`aria-busy` while streaming, so screen readers wait for the text to settle. A static cursor (no
blinking) sits after the last rendered text: a `MutationObserver` on the body finds the element that
ends the text after every redraw, whatever the app's renderer drew. Children rather than a
`render(text)` function, so the app's renderer is created once and only its `content` changes (a
render function called per chunk would rebuild the Markdown tree and re-highlight code each time).

### `Steps` and `Step`

```tsx
<Steps label="What the agent did so far">            // always open
  <Step title="Reading diff.patch" />
</Steps>
<Steps label="Completed operations" summary="3 completed operations" note="Codex · Auth"
       open={open()} onToggle={toggle} toggleLabel="Show 3 completed operations">
  <li>…</li>
</Steps>
<Step as="div" title="pnpm test" mono status="Running" tone="running" startedAt={iso}
      meta="Exit 1" open={o()} onToggle={…} detailLabel="details">…detail…</Step>
```

- `tone`: `running` (brighter text, live elapsed seconds when `startedAt` is set), `done`, `failed`
  (the danger color plus the status word), `neutral`.
- A fold's button says what's inside and how many; `aria-expanded` and `aria-controls` on it.
- The details toggle reads "Show details" / "Hide details".

### `StatusLine`

```tsx
<StatusLine label="Asking…" since={startedAt} slowAfter={10_000} elapsed>
  <button>Stop <Kbd>Esc</Kbd></button>
</StatusLine>
```

`role="status"` on the words only, so the buttons beside them aren't read with every update. After
`slowAfter` ms since `since`: "Asking… still working". `elapsed` adds a ticking "· 12 s" that is
hidden from screen readers (it would be announced every second otherwise).

### `Composer`

```tsx
<Composer value={draft()} onInput={setDraft} onSubmit={send}
          label="Message composer" fieldLabel="Message" placeholder="Ask about this PR"
          sendKey="mod-enter" submitLabel="Ask" submitDisabled={!draft().trim()}
          running={running()} onQueue={queue} onStop={running() ? stop : undefined} stopLabel="Interrupt Codex"
          disabled={submitting()} busy={submitting()} disabledReason="Codex can't be steered now."
          top={<Quote …/>} notice={<p role="alert">…</p>} toolbar={<ComposerChip …/>}
          toolbarEnd={<AgentPicker variant="compact" …/>} footer={…}
          fieldHidden={preview()} onKeyDown={(e) => { /* ↑ to edit the last queued */ }}
          textareaRef={(el) => (box = el)} />
```

- The text box and a row under it share one rounded box: `toolbar` on the left, `toolbarEnd` on the
  right, then one icon send button whose hidden name is `submitLabel`, `steerLabel`, or
  `queueLabel`, by what it does. `toolbarEnd`'s words end in "…" first, down to its controls'
  narrowest (a grid of them, the compact picker 4rem); then the toolbar wraps and its chips' words
  end in "…", so no control covers another or Send.
- The textarea grows with the text from `rows` lines (default 1) to 30% of the window's height,
  then scrolls.
- `sendKey="enter"`: Enter sends, ⌘/Ctrl+Enter also sends. `"mod-enter"`: only ⌘/Ctrl+Enter.
  Shift+Enter (with or without ⌘) is always a newline; nothing sends while an IME is composing, and a
  held key doesn't send twice.
- `onKeyDown` runs first; if it calls `preventDefault()`, the composer does nothing with the key.
- While `running` with `onStop`, the send button is Stop; once the box holds text, the button that
  steers or queues comes back beside it. The app decides the labels and when each is enabled. Esc
  in the box presses Stop while it shows and is on (`escapeStops`, default on), calls
  `preventDefault()`, and keeps the draft. A click on Stop or on the send button puts the focus in
  the box, since each goes away as the turn ends or starts.
- Steering and queueing (2026-12-08, keys changed 2026-12-09), capability-based: `running` plus the
  handlers the app passes decide what the send key and the primary button do. With `onSteer` and
  `onQueue`, the send key steers and the send key with one more modifier queues (⌘/Ctrl+Enter for
  `sendKey="enter"`, ⌘/Ctrl+Shift+Enter for `"mod-enter"`); `sendWhileRunning="queue"` swaps them.
  With only `onQueue`, the send key and the send button queue; with only `onSteer`, they steer;
  with neither, or when not running, everything sends as before. The send button always does what
  the send key does; the other of steer and queue is only its key. Tab always moves the focus. Queueing needs
  only text, so `submitDisabled` ("Codex can't be steered now") leaves Queue on. `runningHint` sits
  under the box while running with text and describes the box.

### `ChatView`

AgentChat draws through ChatView. Ditto stopped exporting it in 0.15.0, since every product's chat
is an AgentChat; the gallery still draws it alone, for its keys.

```tsx
<ChatView status={{ label: "Codex is working…", attention: { text: "1 approval and 1 question waiting", onJump } }}
          queue={{ items, onSendNow, onRemove, editing, onEdit, onSaveEdit, onCancelEdit }}
          thread={{ label: "Conversation", autoFollow, ref }}
          value={draft()} onInput={setDraft} onSubmit={send} running onSteer={…} onQueue={…} onStop={…}>
  <For each={items()} keyed={(item) => item.id}>{(item) => …}</For>
</ChatView>
```

- Thread, the app's conversation, then under the scroller a working line (with an optional
  attention button), the Queue while it has items, and the Composer. The parts under the scroller
  stay in view while the reader scrolls up, as in Monopole.
- The conversation is children, drawn by the app with a keyed `For`, so a refresh with new copies
  keeps each element, and the app's own item type needs no generic on ChatView. `queue` and
  `thread` are the Queue's and the Thread's props, passed through whole.
- The composer's props are flat on ChatView rather than one `composer` object: an object literal is
  rebuilt on every keystroke, and with it every element inside it, such as an alert notice.
- No state of its own; the Composer and Queue keep only the transient UI state they kept before.

### `Queue`

```tsx
<Queue items={[{ id: 1, text: "Why 18?" }]} paused={{ reason: "wooper ask refused" }}
       onResume={…} onClear={…} onSendNow={(id) => …} onRemove={(id) => …}
       editing={editingId()} onEdit={(id) => …} onSaveEdit={(id, text) => …} onCancelEdit={…}
       footer={<FeedbackLine …/>} />
```

"Queued · 2"; each row is cut to two lines until a click opens it (`aria-expanded`). The editor
takes the focus with the caret at the end; ⌘↵ saves, Esc cancels and calls `preventDefault()` so a
panel-level Esc doesn't also stop the running answer.

### `ApprovalCard`

```tsx
<ApprovalCard title="Run pnpm test" source="Codex" scope="Workspace"
              details={[{ term: "Requesting conversation", value: "Auth refactor" }]}
              actions={<>…Deny… …Allow…</>} status={status()} statusRef={(el) => …}
              data-approval-id={id}>
  …operation detail, questions…
</ApprovalCard>
```

Layout only: heading, metadata list, body, a wrapping actions row, and a focusable status line the
app moves the focus to after responding. The response logic stays in the app.

### `Quote`, `EmptyState`, `Suggestions`, `ErrorNotice`

```tsx
<Quote source="Selected in internal/cacheconfig/config.go:18">{text}</Quote>
<EmptyState title="No activity yet.">Ask anything about this pull request…</EmptyState>
<Suggestions label="Ask a follow-up" items={questions} onPick={(q) => ask(q)} render={(q) => <Inline text={q} />} />
<ErrorNotice title="Failed:" onRetry={retry}>wooper ask gave no answer.</ErrorNotice>
```

- `ErrorNotice`: `role="alert"` on the words, Retry after them (not inside the alert).

## Theming

`chat/chat.css`, which `styles.css` imports after the core's CSS, reads Sigil's `--s-*` variables,
as the core does, so the chat follows the page's one theme and its light and dark switch
(REFERENCE.md's Theming section).

Color has three meanings at most: danger (failed, beside the word "Failed"), accent (the primary
button), and neutrals. Running work brightens the text instead of taking a color. The theme keeps
text and danger at 4.5:1 or more on the background and the surface, muted text on the background,
every surface, and a button's fills, hovered or not, subtle text on the background and every
surface, and the status colors as text on the background, every surface, their tints, and a Diff's
lines, and as dots at 3:1 on a button's fills and a highlighted ListRow (`src/theme.test.ts`).

## Behavior rules (from the designing-ux skill)

- Nothing opens on hover; folds and queue rows open on click or Enter.
- No animation on keyboard or frequent actions. The only motion is a 150 ms fade on Jump to
  latest, off under Reduce motion. The streaming cursor doesn't blink.
- One name per concept, labels in plain words; every control has a visible label or `aria-label`.

## Packaging

- Four ESM entries, `solid-ditto` (`dist/index.js`), `solid-ditto/chat` (`dist/chat.js`),
  `solid-ditto/viz` (`dist/viz.js`), and `solid-ditto/plugin-page` (`dist/plugin-page.js`, plain
  TypeScript importing only `applyTheme`), with shared code in `dist/chunks`, `dist/types`, and `styles.css` as a file. Vite
  library mode compiles the JSX. No `solid` export condition: with one, an app's
  `@solidjs/vite-plugin` keeps the package out of Vite's dependency pre-bundling, and in the dev
  server micromark's development build then imports the CommonJS `debug` package raw and the page
  fails to load (tried 2026-12-09 with Vite 8.2.2 and the plugin 3.0.1).
- Peer dependencies `solid-js` and `@solidjs/web` `^2.0.1`; developed against exactly 2.0.1, with
  `@solidjs/compiler` and `@solidjs/signals` pinned to 2.0.1 as the apps do.
- The chat has no runtime dependencies; the viz uses only the core's Zag.js dialog. The core depends on `@pierre/diffs`, Zag.js, `unified`, and
  remark at exact versions; they and Solid stay external to the build.

## Not in scope now

A headless chat state model, connectors, attachments upload, message editing and branching,
virtualized lists (both apps bound their lists: Prompting Time keeps at most five pages of 80; an
Ask conversation is a few questions). Add virtualization when a consumer renders more than about
500 rows at once.
