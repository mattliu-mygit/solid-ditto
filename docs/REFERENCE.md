# Ditto reference

What the TSDoc on each export can't say: how the parts fit together, the theme, the keys, and where
each format is written down. Every prop, its default, and its type are in the TSDoc beside the code,
which an editor shows on hover. The [README](../README.md) has the overview, install, and the list
of what each entry exports; [DESIGN.md](DESIGN.md) and [viz-design.md](viz-design.md) have the
reasons.

- [Core](#core)
- [Chat](#chat)
- [Viz](#viz)
- [Plugin page](#plugin-page)
- [Theming](#theming)

## Core

Solid 2 components that read Sigil's `--s-*` variables. Class names start with `pt-`.

- **A button's shortcut.** `Button`'s `shortcut`, in aria-keyshortcuts' words ("Meta+Enter
  Control+Enter"), sets `aria-keyshortcuts` and draws the platform's keys after the label as a
  `<kbd>` screen readers skip ("⌘↵" on Apple's, "Ctrl+Enter" elsewhere; `shortcutHint` gives its
  own words). `IconButton` puts them in its tooltip, "Search (⌘K)". The page still listens for the
  keys; `shortcutText(shortcut)` writes them for other places, such as a menu item.
- **A row with a menu.** `Menu`'s `tabIndex={-1}` takes its trigger out of the Tab order, for a
  list of rows that is one Tab stop and opens a row's menu with Shift+F10 or the context-menu key;
  a click still opens it.
  An open menu's list is drawn in the landmark or dialog its button is in (else at the end of the
  body), fixed to the window, so it stays inside the page's landmarks and a dialog's focus trap.
- **Dialogs and menus** get their focus and keyboard behavior from Zag.js state machines, run
  through Zag's framework-free `VanillaMachine` (`src/zag.ts`), because Zag's Solid adapter targets
  Solid 1. `Tabs` follows WAI-ARIA's tabs pattern: you own the selection and draw the selected
  panel.
- **`Diff`** wraps `@pierre/diffs`, which draws in a shadow DOM, and draws comment threads from its
  own Solid tree, one keyed portal per thread. When it draws a file again, for new lines, comments,
  or layout, the code stays scrolled sideways and a thread's text box keeps the focus and caret. It
  draws a file from its old and new contents, or one file of a unified diff parsed with
  `parsePatchFiles`, whose types (`FileDiffMetadata`, `DiffLineAnnotation`) Ditto
  exports, so an app's types match the `@pierre/diffs` Ditto pins. `css` adds rules inside the
  shadow DOM; select lines with `diffLineSelector`, the only selector Pierre's markup promises.
  A change of styles alone (marks, `target`, `separators`, `folds`, `css`) swaps the styles inside
  the shadow DOM without drawing the lines again.
  Each column of code scrolls sideways on its own, so it takes the focus, named such as
  "score.go, new lines", for the arrow keys to scroll it.
- **Big reviews with `Diff`.** A page that shows many files at once passes `lazy`: each file draws
  once it comes within 1500 pixels of its scroller's view (`lazy={{ margin }}` to change it),
  standing empty until then as tall as the file will likely be, and stays drawn. The scroller is
  the nearest ancestor that scrolls, which Diff finds for the files mounted together once their
  mount is done, reading each ancestor's style once; a page that knows it passes
  `lazy={{ root: scroller }}` (null for the window), and Diff reads no style. A `target` draws
  a file at once, and so does turning `lazy` off. When a file that came near from above the view
  draws taller or shorter than it stood, what the reader sees stays put: the browser's scroll
  anchoring keeps it, once Diff has had WebKit lay out the file's lines first (without that,
  WebKit misplaces the reader by hundreds of pixels), and where there is no anchoring Diff scrolls
  by the difference itself. A file not yet drawn
  has no lines on the page, so a find of the page's own searches the files' lines itself and turns
  `lazy` off for a match (`onDraw` says when the lines are there). A page that reads the code's
  structure, such as where functions start, passes `onTokens` instead of calling `highlightCode`
  again: Diff hands it each drawn line's tokens with their scopes (`DiffTokens`), from the same
  pass that colors the file. Such a Diff highlights on the main thread.
- **A file of thousands of lines.** A file of a patch of more than 1,500 rows in its layout
  draws in parts: its first 400 rows (through the `target`'s line, if one is set) at once, then
  500 more a task, standing as tall as the whole file meanwhile, so switching to a 4,000-line file
  holds the page for about 35 ms before its first rows show rather than a quarter of a second or
  more. Shiki tokenizes the file a slice at a time as each part draws, continuing the grammar's
  state, so the colors are those of one pass. `onDraw` and `onTokens` come once the last part is
  on the page, so a find of the page's own that waits for `onDraw` sees every line; one that reads
  the page's text as it changes, as a MutationObserver does, sees the parts arrive. Drawn again
  while its parts still come, as for a new thread, it draws the rows it had and goes on; drawn
  again once whole, it draws whole. Each later part makes the browser lay out the whole file
  again, so the last parts' tasks cost about what laying out the file once does (about 0.1 s for
  4,000 lines in WebKit). Whole files (`oldFile` and `newFile`) draw at once, as before.
- **Loading the highlighter.** The first Diff or code block waits for Shiki to load and to compile
  the grammar's regexes: in WebKit, a TypeScript file's first colors take about 1.7 seconds.
  `configureHighlighter`, called once before the first Diff draws, chooses how Ditto highlights:
  `engine: "wasm"` runs the regexes in Oniguruma compiled to WebAssembly, which brings that first
  file to about 0.2 seconds; it needs `'wasm-unsafe-eval'` in the page's Content Security Policy
  and falls back to the JavaScript engine where the policy refuses it. `workers: { create }`
  highlights Diff's files in Web Workers off the main thread; it needs the policy to allow the
  worker (a `blob:` worker with `worker-src blob:`) and falls back to the main thread where it
  doesn't. `warmHighlighter({ languages, paths })` loads Shiki and the grammars of Shiki's
  language names or of the files' paths while the page is idle, such as just after it connects;
  with the JavaScript engine the first file then still takes about 0.6 to 0.9 seconds in WebKit,
  most of it compiling the regexes the file needs.
- **`Markdown`** treats its text as untrusted: it can't run code, embed pages, or load images. It
  highlights code with the same Shiki highlighter and theme as `Diff`, which `highlightCode` also
  uses. `fences` draws a fence's language your way, as the charts do with `ditto-view` (see Viz).
  While a reply streams, each new `content` draws again only the blocks that changed, usually the
  last: a finished paragraph, heading, or code block keeps its elements, and a list, quote, or
  table keeps its element and its finished items or rows. So a selection in a finished block
  survives the next chunk, and a `role="log"` around it sees only the end change.
- **Settings forms.** `settingFields`, `formValue`, `changedSettings`, and the rest are the form
  Prompting Time's Settings tab draws for a plugin, without its controls, so a plugin page can draw
  the same form from the plugin's settings JSON Schema. Searching chooses only which fields to draw:
  keep hidden fields' edits in your draft, so `changedSettings` still sends them, and pass how many
  of them the search hides to `SettingsSearchNotes`.

  ```tsx
  const result = () => searchSettingFields(fields, query());
  // The settings with an edit in the draft that the search leaves out.
  const hidden = () => {
    const shown = new Set(leafFields(result().fields).map(fieldKey));
    return leafFields(fields).filter((field) => !shown.has(fieldKey(field)) && Object.keys(changedSettings([field], saved(), draft())).length > 0).length;
  };
  <SettingsSearch value={query()} onInput={setQuery} count={result().count} total={result().total} />
  <SettingsSearchNotes query={query()} count={result().count} hiddenEdits={hidden()} onClear={() => setQuery("")} />
  <TextField label={<Highlight text={field.title} words={result().words} />} value={value()} />
  ```

- **Saying what an action did.** `createFeedback()` keeps one action's line: `run(pending, work)`
  shows the pending words the moment the button is pressed, adds "still working" after
  `FEEDBACK_SLOW_MS`, and shows the `{ text, follow, failed }` that `work` returns, or why it threw.
  A Prompting Time confirmation the user cancelled reads as words, not a failure. Draw it with
  `<FeedbackLine line={feedback.line()} onDismiss={feedback.clear} />`; `line` also takes a line
  your app keeps, and `held` turns its follow-up, such as Undo, off.

- **A side column that folds.** `createNarrowFold(minRem)` says when the view whose element you
  pass to `observe` is narrower than `minRem`, such as a plugin's page in Prompting Time's pane in a
  small window. Draw the column's rail while `folded()`, its button calling `open`; `opened()` is
  whether the user unfolded it while narrow, which ends when they `close` it or the view widens.
  `SplitPane` stacks its pane at a width of its own instead, with no rail.

- **Bulk actions.** `SelectableList` keeps no selection: you pass a `Set` of ids and get a new one
  on each change. It never drops an id, so rows your filter hides stay selected and count as "not
  shown"; remove an id yourself once its item is gone. `BulkProgress` is the live row of the action
  that follows, and draws only the progress you pass.

  ```tsx
  const [selected, setSelected] = createSignal(new Set<string>());
  <SelectableList label="Items to clean" items={shown()} itemId={(item) => item.id}
    selected={selected()} onSelectedChange={setSelected} total={gib(selectedSize())}
    actionLabel={`Clean ${selected().size} items`} onAction={confirmClean} toolbar={<Select label="Show" … />}>
    {(item) => <><code>{item.path}</code> {gib(item.size)}</>}
  </SelectableList>
  ```

## Chat

Plain components for an agent chat. They draw no Markdown and highlight no code: pass your renderer,
such as the core `Markdown`, as children. Class names start with `sc-`; `sc-button` (with
`data-variant="primary"`) and `sc-link` are public, for your own buttons inside the slots.

There are two ways to build a chat:

- **`AgentChat`** draws a chat that [eevee-chat](https://github.com/mattliu-mygit/rust-eevee)'s read
  action returns (`ChatState`, its format 1) and calls the plugin's actions when the user acts. It
  keeps only the draft and the queue editor; the page passes the chat it reads again after each
  change, and the plugin's confirmed action answers approvals. The composer empties when the user
  sends; if `send` or `steer` throws, rejects, or resolves to `false`, the message goes back in it.
- **The parts alone**, as Prompting Time's timeline uses them: `Thread`, `Message`, `Steps`,
  `StreamingText`, `StatusLine`, `Composer`, `Queue`, `ApprovalCard`, and the small ones.

**A long chat.** AgentChat draws the newest 80 rows (`windowSize`), each a message, a card, or a
run of steps, and older ones 80 at a time as the reader scrolls near the top or presses "Show older
messages", keeping the row the reader sees where it was. While the reader is above the end, rows
that arrive add to those drawn; back at the end, it draws the newest 80 again. A page that reads
only the newest items of a long chat, as eevee-chat's windowed read returns them (`first_seq`,
`has_older`), passes `hasOlder` and `onLoadOlder`: once every item passed is drawn, AgentChat calls
`onLoadOlder`, which reads the items before `first_seq` and passes them at the front of
`state.items`, then resolves; AgentChat draws them above the reader's place. The page's later
reads of the newest window keep the older items it holds in front.

```tsx
import { AgentChat, type ChatWindow } from "solid-ditto/chat";

const [chat, setChat] = createSignal<ChatWindow>(first); // what chat-read returned
<AgentChat state={chat()} actions={actions} hasOlder={chat().has_older}
  onLoadOlder={async () => {
    const older = (await host.call("chat-read", [id, "--before", String(chat().first_seq)])) as ChatWindow;
    setChat((now) => ({ ...now, items: [...older.items, ...now.items], first_seq: older.first_seq, has_older: older.has_older }));
  }} />
```

`ChatWindow` is eevee-chat's type for such a read: the chat (`ChatState`) with `first_seq`,
`has_older`, `has_newer`, and `total`. `host.call` resolves to `unknown`, since Ditto can't know what
a plugin's action prints, so the page names the type once, where it reads.

`Thread`'s `roveHeaderActions` makes the controls in its Messages' `headerActions`, such as
each message's Copy, one Tab stop across the thread: Tab reaches the newest message's, or the one
used last, ↑ and ↓ move between them, and Home and End go to the first and the last. A code
block's Copy keeps its own stop.

With the parts alone, draw the conversation inside `Thread` with a keyed `For`, so a refresh that
hands new copies keeps each item's element, its focus, and its open folds. For history that loads
older pages, pass `autoFollow={false}` and place the reading position with the Thread's handle.

AgentChat draws `user` and `assistant` items as Messages; consecutive `step` items as one Steps
list, each step updated in place as eevee-chat writes it again under its id, and a finished run of
several steps folded behind one line ("6 steps · 1 failed") while the run still going stays open, an
MCP tool's name in a step's title (`mcp__golem__experiment_new`) written "golem · experiment new"
with the name in its tooltip; `approval` and
`question` as ApprovalCards that answer through `actions.answer`; `proposal` through
`renderProposal`; `note` as a notice; and `ended` as nothing when completed, "Stopped." when
interrupted, and an ErrorNotice when failed. A kind the page doesn't know draws nothing. While
approvals or questions wait, the status line's button names them ("1 approval waiting", "1
approval and 2 questions waiting") and moves the focus to the first.
`src/chat/agentChat.gen.ts` is eevee-chat's `bindings/chat-format.ts`, copied at the eevee commit
its header names by `node scripts/sync-chat-format.mjs <eevee checkout>`; a test fails when the copy
was edited by hand. A format change is released in eevee-chat and Ditto together.

**`AgentPicker`** is for a chat-only plugin's header, beside its title and New chat: the AI, the
model family, the effort, Fast, and a button that fetches the models again. It keeps no choice;
each control shows `choice` until you pass a new one. Changing the AI calls `onNewChat`, since a
conversation can't move from one CLI to another; pass `onSwitchAi` instead where it can (below).
Pass one of the two: with neither, choosing an AI does nothing. The other controls call `onChoose` with one of the
family's options, keeping the effort and Fast where the family has them; the choice carries
`effort` only when the model alone doesn't name the option, as with Claude Code's and Codex's
efforts, which share a model, and not Devin's, which each have their own. Fast shows only for a
family with fast options, so a fast option needs its own model. The Model select lists "Default",
the AI's own model, first: choosing it calls `onChoose` with no `model`, keeping `context_budget`
and an extra effort (below) and dropping a model's own effort. Where a choice with no model runs
something other than the AI's own default, say what with `defaultModel` (`{ label?, description? }`),
such as Wooper's `{ label: "Ask model", description: "Wooper's configured ask model" }`: `label`
names the Default option, the compact menu's Default row, and the compact face while the choice has
no model (default "Default", and "Default model" on the face), and `description` is the row's line
under it (default "The AI's own default model"). A model the list doesn't have shows
after Default, in words, and can't be chosen again once left. Until `choices` loads for
`choice.ai`, the model and effort show the choice alone, disabled. `title` is the group's tooltip,
such as why the AI is the one it is. In a narrow pane the picker wraps; put it on its own row under
the title.

```tsx
<AgentPicker ais={[{ id: "claude", label: "Claude Code" }, { id: "devin", label: "Devin" }]}
  choice={chat.choice} choices={chat.choices} loading={refreshing()}
  onChoose={setChoice} onNewChat={startChat} onRefresh={refreshChoices} />
```

Four props are for a product that routes each turn between AIs, as Prompting Time does; a product
that passes none of them sees no change.

- **`auto`** lists an "Auto" entry before the AIs: `{ label, description?, chosen, onChoose,
  detail?, efforts?, profiles?, profile?, onProfile?, disabled?, disabledReason? }`. While `chosen`, the router picks the AI and
  its model: no AI is checked, the Model select, the compact menu's search and models, and Fast go,
  and the efforts are `efforts`, choosing one calling `onChoose` with `choice` at that effort. The
  compact face is `label` ("Auto · Best fit") and its tooltip `detail`, such as what Auto ran last
  turn, else `title`, else `label`. Choosing Auto calls `auto.onChoose()`; choosing an AI, even the one Auto ran
  last, leaves it. In the compact menu Auto, with `description` under it, sits in a "Route" group,
  and `profiles` (`{ value, label, description? }`), the ways Auto can route, in a "Routes by" group
  after it while Auto is chosen, `profile` checked; choosing another calls `onProfile(value)`. The row has no profiles.
  While `disabled`, such as while switching the AI waits on something, Auto can't be chosen and the
  profiles can't be changed, as a disabled AI in `ais`: the Auto row and the profiles show disabled
  in the compact menu (`aria-disabled`), Auto's option is disabled in the row, and neither
  `onChoose` nor `onProfile` is called; `disabledReason` takes `description`'s place under Auto
  and is the option's tooltip. Auto stays checked if it was chosen.
- **`extraEfforts`** (`{ value, label, description? }`) are the product's own efforts, listed first
  in Effort before the model's, or Auto's: one the product picks each turn, or the CLI's own
  setting. Choosing one calls `onChoose` with `choice` at that `value`; a later model or Fast keeps
  it, and choosing one of the model's efforts leaves it. A `choice.effort` equal to a `value` checks
  that one and shows its `label` ("Opus 5.5 · Provider default"). They need no model, so they can be
  chosen before `choices` loads. A `value` must not be one a model's effort uses, such as "high":
  the extra one would be checked in its place. `description` is its tooltip.
- **`ais`** entries take `disabled` and `description`: a disabled AI can't be chosen, and its
  `description`, such as why it can't run here, is its row's second line in the compact menu and
  its option's tooltip in the row.
- **`modelUnavailable(family)`** returns why a model can't be chosen now, or nothing: the model
  is listed disabled, with the reason as its line under its name in the compact menu and its
  option's title in the row, and choosing it calls nothing, such as every model of Prompting
  Time's Codex on a Mac, whose shared app server runs its own model. Default, and the chosen
  model's efforts and Fast, stay choosable.
- **`onSwitchAi(ai)`** replaces `onNewChat` when given, for a conversation that moves between AIs
  turn by turn: choosing an AI calls it, and the picker says the change applies from the next turn
  ("AI · applies from the next turn" in the compact menu, the AI select's tooltip in the row) rather
  than that it starts a new chat. `onNewChat` is optional; pass it or `onSwitchAi`.

```tsx
<AgentPicker variant="compact" ais={[{ id: "claude", label: "Claude Code" },
    { id: "codex", label: "Codex", disabled: true, description: "Not signed in: run codex login" }]}
  choice={choice} choices={choices} onChoose={setChoice} onSwitchAi={switchAi} onRefresh={refreshChoices}
  extraEfforts={[{ value: "auto", label: "Auto", description: "Picks the effort for each turn" },
    { value: "default", label: "Provider default" }]}
  auto={{ label: `Auto · ${profileName}`, description: "Picks the AI for each turn", chosen: routing,
    onChoose: routeAutomatically, detail: lastTurn, efforts: ["low", "medium", "high"],
    profiles: [{ value: "bestFit", label: "Best fit" }, { value: "balanced", label: "Balanced" },
      { value: "usageBalance", label: "Usage balance" }], profile, onProfile: setProfile }} />
```

**A side panel's chat**, as in an editor's agent panel: `AgentChat` takes a `header` row above the
conversation, whose first child (the title) takes the room left; a `placeholder`; a
`composerToolbar` for the left of the composer's bottom row, such as `ComposerChip`s for how the
agent runs; and a `composerToolbarEnd` for its right, just before the send button, such as the
compact `AgentPicker`. Before `composerToolbarEnd` it draws a context ring from `state.context`;
pass `contextBudgets`, `contextBudget` (the choice's `context_budget`), and `onContextBudget` for
the ring's popover to offer the sizes the agent compacts at, rather than the picker's `budgets`, so
the size sits with the context it limits. Its composer is the Composer below.

```tsx
<AgentChat state={chat} actions={actions} placeholder="Ask about your disk or memory…"
  header={<><h2>Ask Trubbish</h2>
    <ChatHistory chats={chats()} current={chat.id} onOpen={openChat} onMore={more() ? loadMore : undefined} loading={loading()} ais={AIS} />
    <NewChatButton onClick={startChat} /></>}
  composerToolbar={<ComposerChip icon={<ShieldIcon />} label={`Permissions: ${level().label}`}
    items={LEVELS} value={level().value} onSelect={setLevel} />}
  contextBudgets={CONTEXT_BUDGETS[chat.choice.ai]} contextBudget={chat.choice.context_budget}
  onContextBudget={(size) => setChoice({ ...chat.choice, context_budget: size })}
  composerToolbarEnd={<AgentPicker variant="compact" ais={AIS} choice={chat.choice} choices={chat.choices}
    loading={refreshing()} onChoose={setChoice} onNewChat={startChat} onRefresh={refreshChoices} />} />
```

`Composer` puts the text box and a row under it in one rounded box: `toolbar` on the left, and on
the right `toolbarEnd`, then one icon button named by `submitLabel` ("Send"). The toolbar keeps its
width and `toolbarEnd` takes the room left, so in a narrow row the picker's words end in "…" first.
`toolbarEnd` gets no narrower than its controls' narrowest, the context ring's 24 pixels and the
compact picker's 4rem: past that the toolbar gives way, wrapping its controls and ending a long
chip's words in "…", so nothing in the row covers another control or Send.
While `running` with `onStop` that button is Stop; once the box holds text, the button that steers
or queues (by the table under Keys) comes back beside it, so a mouse can still do either; the
other of the two is only its key. The box starts one line tall (`rows`) and grows with the text.

**`AgentPicker variant="compact"`** is the chosen option's label as plain text for the composer's
`toolbarEnd`, without a leading maker's name its family repeats: Claude Opus 5.5 Medium Fast reads
"Opus 5.5 Medium Fast", and "GPT-6 Sol High" stays. The whole name and the AI show in its tooltip
and accessible name, and the AI in the menu's first group, or before the label with `showAi`
("Devin · Opus 5.5 Medium Fast"). `title` replaces that tooltip, such as Prompting Time's "Last
turn: Auto ran Claude Code at High effort; your CLI is set to High." while an AI is pinned; the
face's text and accessible name stay the option's. The tooltip is `auto.detail` while Auto is
chosen, else `title`, else the whole name (Auto's `label` while Auto is chosen). It opens a menu
upward, its end on the text's: a search box, the AIs and the models, then the efforts on one line,
least to most, with Fast at its end, then Refresh models; the props and callbacks are the row's.
The models start with "Default", described "The AI's own default model" (or `defaultModel`'s
label and description), checked while the choice has no model; choosing it calls `onChoose` as the row's Default does. A model the list doesn't
have follows it, checked and disabled. When the models come from several makers
they are grouped under the makers' names, in this order: Anthropic (ids or labels starting
claude, opus, sonnet, or haiku), OpenAI (gpt, codex, or o and a number), Google (gemini),
Cognition (swe), xAI (grok), and Other, with Default first under "Model" before them. With `budgets`, sizes in tokens, the menu adds a
"Compacts at" line: Default, then each size ("200k", "1M"); in AgentChat, pass them as its
`contextBudgets` instead. The menu is no taller than the room above the text: the search stays at
its top, and the models scroll under the lines and Refresh models, which stay at its bottom; it
opens with the chosen model in view. The focus starts in the search box: typing keeps the models
whose family or option label holds the words ("fast" keeps the families with a Fast option),
and Default when its name, or `defaultModel.label`, starts with the words, in any case ("def"), hides the AIs and any maker left empty,
and says when nothing matches; Enter chooses the first model left, Default only when it is all
that is left, ↓ goes into the list, and Esc empties the box, then closes the menu. In the list ↑
and ↓ stop once on each line, at its chosen one, ↑ from the top goes back to the search, and ← and
→ move along a line; Enter or Space chooses. Choosing a size calls `onChoose` with the choice and its `context_budget`, or without
it for Default, and a model or effort change keeps the choice's `context_budget`.
`CONTEXT_BUDGETS[ai]` holds the sizes eevee-chat takes: 200k, 300k, 400k, and 500k for Claude Code
and Codex, and steps from 200k to 1M for Devin. Choosing an AI calls `onNewChat`, or `onSwitchAi`, and
closes the menu; the other choices leave it open, so the effort and Fast can follow the model.
Until `choices` loads, both variants show the choice's model id in words ("GPT-6 Sol · High").
The compact face names the chosen model by its option's `label` in the AI's list, or, for a model
the list doesn't have, its id in words with `readableModel` ("claude-opus-5-5-medium-fast" reads
"Claude Opus 5.5 Medium Fast"), and shortens either with `shortModel`, which drops a leading maker
word its family repeats ("Opus 5.5 Medium Fast"). Both come from solid-ditto/chat, so a page that
names a model elsewhere, such as what Auto ran last turn in `auto.detail`, names it as the face does:
`shortModel(option?.label ?? readableModel(model))`.

**The context ring** AgentChat draws is a 16-pixel gauge, a circle whose wedge fills clockwise from
12 o'clock as the agent's context nears the size it compacts at (`context.compacts_at`), or the
model's window without one: muted under 70%, the text color from
70%, and the warning color from 90%. It is a button named "Context: 312k of 500k tokens before it
compacts" ("Context: 312k of 1M tokens" without a budget, "Context: 312k tokens" with neither
limit), whose tooltip says the same without "Context:". While `context` is null, before any turn
has reported it, the ring hides, unless `contextBudgets` and `onContextBudget` are given: then it
is an empty circle named "Context: no turn has reported yet", whose popover says "No turn has
reported its context yet." and offers "Compacts at", so a new chat can set it before its first
turn; the first turn's usage fills the same ring. Right after a compaction, `used` 0, it is an
empty circle too. A click opens a popover upward, kept in
the window, titled "Context": "312k of 500k before it compacts · window 1M" ("312k of the 1M
window" without a budget, "312k used" with neither); a bar of the context used, the room left
before it compacts, and the rest of the window, with a key under it naming each part and its
tokens ("Used 312k", "Left before it compacts 188k", "Rest of the window 500k"; "Left in the
window" without a budget; none with neither limit); "Last turn: 290k read from cache · 18k new · 4k
written to cache · 2k output" from `context.last_turn`, and "This chat: …" from
`context.turns_total`; and, with AgentChat's `contextBudgets` and
`onContextBudget`, a "Compacts at" choice of Default and each size, the `contextBudget` given
checked, which calls `onContextBudget` with the size, or undefined for Default. Default reads
"Default (500k)" with `contextDefaultBudget` 500 000, the size Default compacts at when the
product knows it, such as eevee-chat's 500k for a model whose window is 1M or more. Esc or a
click outside closes it and gives the focus back to the ring. The two token lines show once
a turn has said its usage (`last_turn` not null); until then `turns_total` is all zeros, and
neither shows.

**`ContextRing`** is that ring alone, for a page that draws its own `Composer` rather than
AgentChat, such as Prompting Time's. Its props are AgentChat's under shorter names: `context` (a
`ContextTokens`, or null before any turn reports: nothing, or with `budgets` and `onBudget` the
empty ring), `budgets` (the sizes under "Compacts at", such as
`CONTEXT_BUDGETS[choice.ai]`), `budget` (the choice's `context_budget`; undefined is Default),
`defaultBudget` (Default's size, when known), and `onBudget(size)` (undefined for Default); "Compacts at" shows only with both `budgets` and
`onBudget`. Put it in `toolbarEnd` before the compact picker, where AgentChat puts it, and the
narrow row keeps both, as above: past the ring's 24 pixels and the picker's 4rem the toolbar gives
way.

```tsx
<Composer value={draft()} onInput={setDraft} onSubmit={send} label="Message"
  toolbar={<ComposerChip icon={<ShieldIcon />} label={`Permissions: ${level().label}`} items={LEVELS} value={level().value} onSelect={setLevel} />}
  toolbarEnd={<>
    <ContextRing context={chat.context} budgets={CONTEXT_BUDGETS[choice().ai]} budget={choice().context_budget}
      onBudget={(size) => setChoice({ ...choice(), context_budget: size })} />
    <AgentPicker variant="compact" ais={AIS} choice={choice()} choices={choices()} onChoose={setChoice} onRefresh={refresh} />
  </>} />
```

**`ComposerChip`** is a small quiet button for the left of the composer's bottom row, saying how
the agent runs: an icon and a word or two, such as ⛉ "Auto" for a permission level. A click calls
`onClick`, as to switch between two levels, or, with `items` (Menu's), opens a menu upward, puts a
chevron after its words ("⛉ Auto ▾"), and calls `onSelect`. With `value` too, the menu is one
choice: each item is checked when its `value` matches, says what it does in its `description`
("Auto: runs what its mode judges safe without asking"), and may carry an `icon`, a function such as
`ShieldIcon`; the chip shows the chosen item's icon and label unless you pass its own. Name it with
`label`, starting with its words ("Permissions: Auto"), and say what the level does in `title`, its
tooltip. An icon alone, such as ＋, needs `label`. With neither `onClick` nor `items`, as for a
level the user can't change there, it is no button: the same icon and words with the tooltip, not
focusable, and a screen reader reads `label` in place of the words.

**`ChatHistory`** is a clock button for the header that opens the past chats over the page: a
search box over a list, newest first by `last_at`, each with its title ("New chat" while it has none), how
long ago it last spoke, its AI and model, and, while a turn runs, a dot and its words ("Running ·
5 min · Devin", "Waiting for you · 1 d · Codex"), so the status isn't told by color alone. The AI reads as `ais` names
it, or "Claude Code", "Codex", or "Devin", each only when the chat names one; the model as `modelLabel(ai, model)` returns, or its id
in words ("claude-opus-5-5-medium" reads "Claude Opus 5.5 Medium"). The focus stays in the search
box: ↑ and ↓ move, Enter opens, Esc or a click outside closes, and each opening starts with the
search cleared and the open chat in view. The list opens under the button, or over it when there
is more room above, no taller than the room on its side. Without `onSearch` it matches titles itself; with it, it draws the `chats` you pass
for the query. `searchLabel` names the search box and is its placeholder (default "Search chats"),
such as "Search requests" beside `label` "Your requests"; `listLabel` ("Chats"), `loadingLabel`
("Loading chats…"), `emptyLabel` ("No chats yet."), `noMatchLabel` ("No chats match."), and
`untitledLabel` ("New chat") give its other words. Pass `onMore` only while older chats remain. `ChatSummary` is eevee-chat's, one of
`ChatList`'s `chats`, and `ChatList.next` says whether to pass `onMore`. `NewChatButton` is the plus button beside it.
Both popups are fixed to the window, so a pane that scrolls or clips doesn't cut them, and sit
beside their button in the DOM, so they keep the theme around it.

**`SplitPane`** lays out a page and its chat side by side, with a border the user drags to resize
the chat. The border, in a small region named as it is so it sits inside a landmark, is a
focusable separator whose value is the pane's width in pixels: Left and
Right move it by 16, Home and End make the pane its narrowest and widest, and a double-click puts
back `defaultSize`. The main content keeps `mainMinSize`, so the widest the pane gets is
`maxSize` or the container's width less that, whichever is smaller. With `storageKey` the width is
kept in localStorage; where storage throws, as in a sandboxed iframe, it lasts while the split is
on screen. In a container narrower than `stackBelow` (640 pixels by default) the chat stacks under
the page, with no border. Side by side, the chat and its border stick to the top of the scrolling
view and are as tall as it, so a long page scrolls under a chat that stays put: the pane is
`100dvh` tall, the height of a plugin page's iframe, and scrolls inside itself, so give the chat a
`block-size: 100%` column whose thread scrolls and the composer stays at the bottom. In a scroller
other than the document, set `--sc-split-sticky-height` to its height; under a fixed header, set
`--sc-split-sticky-top` to the header's height. No ancestor between the split and the scroller may
set `overflow: hidden` or `auto` (`clip` is fine). `sticky={false}` lets the pane scroll with the
page; stacked, nothing sticks.

```tsx
<SplitPane side="end" storageKey="trubbish.chat-width" label="Resize the chat" pane={<Chat />}>
  <main>…</main>
</SplitPane>
```

**Narrow, as tabs or a covering panel.** `narrow` says what the split does below `stackBelow`:
`"stack"`, the default, stacks as above; `"tabs"` makes the main content and the pane two tabs,
`mainLabel` ("Page") and `paneLabel` ("Side pane"), with ← → Home End between them, one shown at
a time; `"cover"` hides the pane behind a button named `paneLabel` at the view's top end, which
opens it over the main content: the main content keeps its place and scroll and goes `inert`, the
focus goes to the pane's first control, and the pane's Close button or Esc (unless something in
the pane took it, calling `preventDefault()`) closes it and gives the focus back to where it was,
or to the button. In both, the hidden part stays drawn, so a draft lasts, and a part that hides
with the focus in it gives the focus to the shown part's tab or the button. `paneOpen` with
`onPaneOpenChange` keeps the choice in the page (it starts closed otherwise), and
`narrowControls={false}` leaves the tabs or the buttons to the page, such as the pane as one more
tab among the page's own; `onNarrowChange` says when the split becomes narrow or wide again.

```tsx
<SplitPane side="end" narrow="tabs" mainLabel="Disk" paneLabel="Ask" pane={<Chat />}>…</SplitPane>
<SplitPane side="end" narrow="cover" paneLabel="Ask" paneOpen={asking()} onPaneOpenChange={setAsking} pane={<Ask />}>…</SplitPane>
```

### Keys

While `running`, the handlers you pass to the Composer decide what the send key (by
`sendKey`) and the send button do:

| While running, you pass | Send key and send button | The other key |
| --- | --- | --- |
| `onSteer` and `onQueue` | steer (`sendWhileRunning="queue"`: queue) | queue (or steer): ⌘/Ctrl+Enter with `sendKey="enter"`, ⌘/Ctrl+Shift+Enter with `"mod-enter"` |
| `onQueue` | queue | none |
| `onSteer` | steer | none |
| neither | send, as when not running | none |

Tab and Shift+Tab always move the focus, so a keyboard user reaches the send button and Stop. Nothing
sends, steers, or queues during IME composition or from a held key. Queueing needs only text, so
Queue stays on while `submitDisabled` turns steering off.

Esc goes to the innermost thing that takes it, and each one that takes it calls `preventDefault()`,
so a panel's own Esc handler that checks `defaultPrevented` skips it: your `onKeyDown` on the box
first (a menu on the box closes), then the Queue's editor (it cancels the edit), then the box, which
presses Stop while Stop shows and is on and keeps the draft. Without Stop, Esc passes on. Set
`escapeStops={false}` if your app binds stopping to another key. These keys follow what the agent
harnesses agree on; [keyboard-research.md](keyboard-research.md) has the comparison.

## Viz

Charts that an app or an agent describes in JSON (a "view"), checked and drawn the same way in
every app. The library keeps no data and computes no statistics: the app or the agent passes every
number in, ranges and rank ranges included.

**The format is written once, in `AGENT_GUIDE`** (`src/viz/guide.ts`): every kind, its fields, and
an example of each, as a page of Markdown for an agent's prompt; a test checks every example.
`src/viz/spec.ts` holds the matching TypeScript types and `validateView`, which checks untrusted
JSON and returns each problem with a code and a JSON Pointer path.

```tsx
import { ViewBlock, ViewFigure, VIEW_FENCE } from "solid-ditto/viz";

// A view your app built, such as an experiment's result:
<ViewFigure view={view} onOpenLarger={(v) => showInPanel(v)} onPick={(ref) => openStep(ref)} />
// A view an agent wrote in a reply, through Ditto's Markdown ("Drawing chart…" while it streams):
<Markdown content={reply} fences={{ [VIEW_FENCE]: (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />
```

Every view shows its title and summary above the chart, with one quiet row of actions at the
title's end: "Table" (named "Show as table"), which swaps the chart for its table, and, compact,
"Maximize". Marks are buttons with their whole meaning in their names; a click or Enter writes
their values under the chart and highlights their id in every view of the figure. Lines and groups
are picked from a numbered legend; a heatmap is one Tab stop moved with the arrow keys. Nothing
shows on hover alone. A view that fails its check shows its title, summary, every problem, and its
raw JSON; one whose drawing throws shows the error and its raw JSON, and the rest of the page keeps
updating.

Compact, the default, is drawn for a side panel 360 to 520 pixels wide, and a `full` figure
narrower than 560 pixels draws compact too. It shows the first 5 rows ("And 15 more; Maximize shows
every one"), labels on one line ending in "…" with the whole text in each row's name, fewer axis
ticks, no notes under the chart, the metric picker and the order button on one row, and an
experiment's other views listed by title. "Maximize" shows everything, in your `onOpenLarger` place
or a dialog.

**Colors.** The item at index i takes `--s-chart-series-{i mod 16 + 1}`, marker shape i mod 6
(circle, square, triangle, diamond, triangle down, cross), and its number, so color is never the
only key. Tones color the word written beside a mark: `good` is `--s-chart-positive`, `bad`
`--s-chart-negative`, `warn` `--s-chart-warning`, and `neutral` `--s-chart-neutral`; an agent never
picks a color.

**`Treemap`** is a component of its own, not a view kind: each tile's area is its `value`, its fill
its `tone`, and a click, Enter, or Space on it calls `onSelect(id)`. The layout is squarified
(Bruls, Huizing, and van Wijk): the largest tiles first, each row of tiles kept as near square as it
can be. A tile writes its label, value, and detail from 72 × 36 pixels, its label alone from 44 × 20,
and nothing smaller; its accessible name, and its tooltip, always hold all of them. The map is one Tab stop: the
arrow keys move to the nearest tile that way, Home and End to the first and the last tile in
reading order.

## Plugin page

Prompting Time's page protocol 2, which a [Prompting Time](https://github.com/mattliu-mygit/prompting-time)
plugin page and Prompting Time speak; Prompting Time's `docs/plugin-contract.md` is the contract,
and the header of `src/plugin-page/protocol.ts` lists every message. Plain TypeScript, with no
components or CSS and none of any plugin's data types.

A page connects with `connectHost`:

```ts
import { CallError, connectHost, parentLink } from "solid-ditto/plugin-page";

const host = connectHost(parentLink(), {
  open: (route) => show(route),          // the user opened an item or blocker
  changed: () => readAgain(),            // files changed in the plugin's state folder
  // theme: by default applyTheme(mode)
});
host.ready();
const tasks = await host.call("tasks");
try {
  await host.call("send", ["--item", id]); // Prompting Time confirms first when the manifest says so
} catch (error) {
  if (error instanceof CallError && error.failure.stage === "cancelled") return;
  throw error;
}
```

A page that reads again on each `changed` notice reads through `createReader(host)`: its
`read(action, args)` runs a read action as `host.call` does, but asked again while the same read
runs, it runs once more after that read ends, and every ask in the meantime gets that run's answer.
Ten notices during one read cost two reads, and the last answer reflects every change. Actions
that change something go through `host.call` each time.

```ts
const host = connectHost(parentLink(), { changed: () => void refresh() });
const reader = createReader(host);
const refresh = async () => setTasks(await reader.read("tasks"));
```

A page's tests pass `createFakeHost` in place of `parentLink()`. It refuses what Prompting Time
refuses, in its words: an action the manifest doesn't declare, a call past the argument limits,
`--print` or `--expect` from the page, a URL outside `openUrls`, and a file outside `openFiles` or
not an image or PDF. A confirm action runs `preview` as its `--print` (a throw is a refusal at
stage `"preview"`), then runs only when `confirm`, given what `preview` printed, says yes:

```tsx
const fake = createFakeHost({
  title: "Rotom",                          // the name Prompting Time's refusals give the plugin
  actions: { tasks: () => ({ format: 1, tasks: [] }), send: () => "sent\n" },
  confirmActions: ["send"],
  preview: (action, args) => ({ send: args }),
  confirm: async (action, args, printed) => true,
  theme: "dark",                           // sent on ready, before the route
  openOnReady: "/tasks/t1",
  openUrls: ["https://github.com"],        // the manifest's page.open_urls
  openFiles: ["/state/rotom/runs"],        // page.open_files, as absolute paths
});
render(() => <App host={connectHost(fake, handlers)} />);
```

`openUrl`, `openFile`, and `start` handlers see each allowed request; the fake answers once the
handler settles, with its error when it throws, so a promise that never settles leaves the page
waiting, as Prompting Time does while it opens or starts; `host.close()` rejects what still waits.

Prompting Time's host imports the same module: the message types (`PageMessage`, `HostMessage`,
`HostUpdate`, `ActionFailure`, `ActionStage`), `PROTOCOL_VERSION`, the limits (`MAX_CALL_ARGS`,
`MAX_CALL_ARGS_LENGTH`, `MAX_CALLS_IN_FLIGHT`, `MAX_CALLS_QUEUED`), `readPageMessage`, which it
runs on every message before it runs anything, `callArgsRefusal` and `confirmFlagsRefusal`, whose
words the page hears as the call's `error`, `allowedUrl(url, { title, openUrls })`, which gives the
URL to open or throws the refusal of one `page.open_urls` doesn't allow, and `CallError` to carry what an `error` adds. So both
sides read one definition, and the fake host refuses exactly what the real one does. A page that
keeps its own link or fake host, rather than `connectHost` and `createFakeHost`, checks what the
host sends with `readHostMessage`, the check `connectHost` runs.

## Theming

`styles.css` defines Sigil's `--s-*` variables on the root element (`src/theme/sigil.css`), and
the core, the chat, and the charts read only those, so your app's own CSS can read them too.
`theme.ts` builds them from Sigil's `default` preset with Katagami Text and Katagami Mono, a night
palette for dark mode, darker syntax, muted and subtle text, and status colors in light mode, and
the charts' palette in Sigil's `--s-chart-*` group; `npx vitest run src/theme.test.ts -u` writes
the file again after a change. The Katagami fonts and their license are in `fonts/`, so pages work offline.

Every color that differs in dark mode is `light-dark()` of its two values, written once. The page's
`color-scheme` picks the value: light or dark as `data-theme` says on the root element, which
`applyTheme(mode)` sets (with transitions off while the colors change), or as the system says while
the root has neither. `data-theme` on any other element makes its subtree light or dark the same
way; give that element its own `background` and `color`, which would otherwise come from the root.
`--s-text-muted` keeps 4.5:1 or more on the background, every surface, and a button's fills, hovered
or not, and `--s-text-subtle` on the background and every surface, in both modes, so small quiet
text needs no override of its own.

To restyle, set a variable on `:root` or an ancestor, such as `--s-primary`, after `styles.css`. To
change only its light or its dark value, set it as `light-dark()` of both: a plain value replaces
both, so a light color set on `:root` shows in dark mode too. In the chat, color carries three
meanings at most: danger, the primary button, and neutrals; running work brightens instead of
taking a color. The charts add their series palette and tone words, always with shapes,
numbers, or words beside them. `src/theme.test.ts` and `src/viz/theme.test.ts` check the contrast
of the text and marks against what they are drawn on, in both modes.

**Forced colors.** Windows' contrast themes (`forced-colors: active`) draw no backgrounds or
shadows, so Ditto draws what those carried another way there: a StatusDot as a border in the text
color, filled for a status and a ring for running work; a selected ListRow's or current
SelectableList row's bar, and a picked chart row's, as a border in `Highlight`; a highlighted menu
item, ChatHistory's active chat, and a picked heatmap cell or tile with a `Highlight` outline; a
Diff's changed lines with a `+` or `-` before them, and a mark's line numbers with a border; the
streaming cursor, SplitPane's line, and the user's message bubble as borders; the context bar in
the text and gray system colors. A heatmap's cells, an outcome bar's parts, and a treemap's tiles
and legend swatches keep their own colors (`forced-color-adjust: none`), which are the data. Your own state drawn only as a
background or a shadow needs the same: in `@media (forced-colors: active)`, a border or outline in a
system color (`CanvasText`, `Highlight`). A `Highlight` fill under text doesn't work in Chrome, which
draws a Canvas backplate behind the text. `npm run check:gallery` checks each of these in Chrome's
forced colors; WebKit applies the media query but draws the page's own colors. `prefers-contrast:
more` changes nothing: muted text already keeps 4.5:1.
