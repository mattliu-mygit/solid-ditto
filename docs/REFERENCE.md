# Ditto reference

The full API of `solid-ditto`: the core controls, the chat, the charts (`solid-ditto/viz`), the
Prompting Time plugin page protocol (`solid-ditto/plugin-page`), theming, and migrating from
`solid-chat-ui` and `@prompting-time/ui`. The
[README](../README.md) has the overview, install, and the list of what each entry exports. Design
notes and the reasoning behind each component are in [DESIGN.md](DESIGN.md).

- [Core](#core)
- [Chat](#chat)
- [Viz](#viz)
- [Plugin page](#plugin-page)
- [Theming](#theming)
- [Migrating from solid-chat-ui and @prompting-time/ui](#migrating-from-solid-chat-ui-and-prompting-timeui)

## Core

Solid 2 components that read Sigil's `--s-*` variables and nothing else. Class names start with
`pt-`.

- **Theme:** Sigil's `default` preset from `@sigil-ui/presets`, with Katagami Text for all text and
  Katagami Mono for code, a night palette for dark mode, and darker syntax colors in light mode.
  `theme.ts` merges these, and `@sigil-ui/tokens` compiles the result to CSS variables
  (`src/theme/sigil.css`) and a typed token object (`src/theme/tokens.ts`). The colors are light
  or dark as the root element's `data-theme` says, and as the system's setting is while it has
  neither. `applyTheme(mode)` sets it, with transitions off while the colors change; a Prompting
  Time plugin page calls it with the `mode` of each `theme` message.
- **Fonts:** the Katagami WOFF2 files and their license are in `fonts/`, so pages work offline.
- **Dialogs and menus** get their focus and keyboard behavior from Zag.js state machines, run
  through Zag's framework-free `VanillaMachine` (`src/zag.ts`), because Zag's Solid adapter targets
  Solid 1. A menu item can be a radio or checkbox choice; a menu opens from an icon button or a
  text button with a chevron. `Tabs` follows WAI-ARIA's tabs pattern: you own the selection and
  draw the selected panel.
- **`Diff`** wraps `@pierre/diffs` and draws comment threads from its own Solid tree, one keyed
  portal per thread. When it draws a file again, for new lines, comments, or layout, the code stays
  scrolled sideways and a thread's text box keeps the focus and caret. It draws a file from its old
  and new contents, or one file of a unified diff parsed with `parsePatchFiles`; its Shiki theme is
  `diffTheme`. `css` adds rules inside Pierre's shadow DOM, selecting lines with
  `diffLineSelector(line, { old, part })`; `separators`, `folds` with `onFoldClick`, `highlights`
  (CSS Custom Highlights styled with `::highlight(name)`), and `onTokenClick` decorate it.
- **`Markdown`** parses with `unified` (remark and GitHub's extensions) and highlights code with the
  same Shiki highlighter and theme as `Diff`, which `highlightCode` exports. `fences` draws a code
  fence's language your way: `{ "ditto-view": (fence) => <ViewBlock source={fence.code}
  streaming={!fence.closed} /> }`; each renderer gets `code`, `language`, and `closed` (false
  while the closing fence hasn't arrived). A renderer that throws shows the plain code block
  instead, and the rest of the message keeps updating.
- **`CopyButton`** copies `content` and says "Copied" or "Could not copy. Try again." in a status
  beside the button. The status is there, empty, from the start, so screen readers announce its
  words, and it says nothing for a copy of text that has changed since, as in a streaming reply.
  `label` (default "Copy") is its text, or its name and tooltip with `iconOnly`; `class` goes on
  the element around the button and status.
- **`TextField`, `NumberField`, and `Select`** take `label` and `hint` as text or as markup, such
  as a `Highlight` of a search's words. The label is drawn in the control's `<label>` and the hint
  in the paragraph its `aria-describedby` names, so the control's accessible name and description
  are their text without the markup. `error` and `unit` are text.
- **`Select`** keeps showing its `value` when its options change, and shows a value given before
  its option exists once the option arrives.
- **Settings form logic** (`settingFields`, `formValue`, `settingValue`, `rangeError`,
  `changedSettings`, …): the form Prompting Time's Settings tab draws for a plugin, without its
  controls, so a plugin page can draw the same form from the plugin's settings JSON Schema.
- **Settings search** (`searchSettingFields`, `SettingsSearch`, `SettingsSearchNotes`,
  `Highlight`), as in VS Code's settings editor. `searchSettingFields(fields, query)` returns
  `{ fields, count, total, words }`: the fields that match, in their order inside their groups, and
  how many settings match of how many. The query splits on spaces, and a setting matches when every
  word, ignoring case, appears somewhere in its title, description, unit, choice options, its path
  with dots (`review.timeout_minutes`) or spaces (`review timeout minutes`), or the titles of its
  groups, the words in the same text or in different ones; a group keeps all its fields when its
  own title and description between them hold every word. Words are plain text, so `.` matches a
  dot. An empty or blank query returns every field, with `words` empty. A group that keeps only
  some of its fields is a new object on each search, so key groups by their path, not by identity.
  `SettingsSearch` is the "Search settings" box with "4 of 37 settings" under it while it holds a
  query, in a `role="status"` element that is always on the page, so screen readers announce the
  count as it changes. `/` focuses the box unless the focus is in any input (a checkbox or radio
  button too), a textarea, a select, or a contenteditable element, Ctrl, ⌘, or Alt is held, or
  another handler has already called `preventDefault` on the key; Esc clears it.
  `SettingsSearchNotes` draws the lines under it: "No settings match “query”." with a Clear button
  calling `onClear` when the query isn't blank and `count` is 0, and "1 changed setting is hidden
  by the search." or "N changed settings are hidden by the search." when `hiddenEdits` is above 0.
  `Highlight` draws `text` with each word in a `<mark>`, as text, never as markup; pass it as a
  field's `label` or `hint`, or a group's title, to mark the words there. Searching only chooses
  which fields to draw: keep hidden fields' edits in your draft, so `changedSettings` still sends
  them, and pass how many of them the search hides as `hiddenEdits`.

  ```tsx
  const result = () => searchSettingFields(fields, query());
  // The settings with an edit in the draft that the search leaves out.
  const hidden = () => {
    const shown = new Set(leafFields(result().fields).map(fieldKey));
    return leafFields(fields).filter((field) => !shown.has(fieldKey(field)) && Object.keys(changedSettings([field], saved(), draft())).length > 0).length;
  };
  <SettingsSearch value={query()} onInput={setQuery} count={result().count} total={result().total} />
  <SettingsSearchNotes query={query()} count={result().count} hiddenEdits={hidden()} onClear={() => setQuery("")} />
  <TextField
    label={<Highlight text={field.title} words={result().words} />}
    hint={field.description ? <Highlight text={field.description} words={result().words} /> : undefined}
    value={value()}
  />
  ```

- **`SelectableList`** draws rows with a checkbox each, your content beside it, and a header with
  a checkbox for the rows shown, your `toolbar` (such as a filter), "2 selected · 156 GiB · 1 not
  shown", and one primary action. You keep the selection, a `Set` of ids: pass it as `selected`,
  and `onSelectedChange` gets a new Set on every change. The list never drops an id, so rows your
  filter hides stay selected and count as "not shown" (the selected ids none of `items` has); remove
  an id yourself once its item is gone. `total` is the selection's total in your words, after the
  count; the action's button is off while nothing is selected, or with `actionDisabled`. The header
  checkbox is checked when every shown row is selected, half-checked when some are, and selects or
  clears only the shown rows. Each row's checkbox is named by the row's text, or by `rowLabel(item)`.
  Space toggles the focused checkbox; a Shift-click or Shift+Space sets every row from the last one
  toggled to this one the same way. Each row's `<li>` has `data-key` (its id), so a page can scroll
  to it, and `current` marks one row, such as the one a treemap's tile points to.

  ```tsx
  const [selected, setSelected] = createSignal(new Set<string>());
  <SelectableList label="Items to clean" items={shown()} itemId={(item) => item.id}
    selected={selected()} onSelectedChange={setSelected} total={gib(selectedSize())}
    actionLabel={`Clean ${selected().size} items`} onAction={confirmClean} toolbar={<Select label="Show" … />}>
    {(item) => <><code>{item.path}</code> {gib(item.size)}</>}
  </SelectableList>
  ```

- **`BulkProgress`** is the live row of a long bulk action: `title` ("Cleaning 1 of 2"), the current
  `item`, a bar of `value` of `max` (default 1) with `detail` ("61 of 150 GiB freed") beside it and
  as its value for screen readers, and Stop when you pass `onStop` ("Stopping…" and off with
  `stopping`). It draws only the progress you pass: without `value` the bar is a still, striped
  track, never a fill that moves on its own, and you keep `value` from going back. Pass `summary`
  when the run ends: its words ("2 deleted · 1 failed: permission denied on …/target/debug")
  replace the progress in a status element screen readers announce, and stay until Dismiss calls
  `onDismiss`, where you clear it. A failure is a word in the summary, not a color.

- **`Kbd`** draws a key or shortcut, such as ⌘↵ inside a button. **`formatElapsed(ms)`** gives
  "12 s" or "3 min 5 s".

```tsx
<Button variant="primary" onClick={submit}>Submit review</Button>
<CopyButton content={answer} label="Copy message" iconOnly />
<Markdown content={answer} />
```

## Chat

Plain components for an agent chat: the scrolling conversation, messages, the live steps an agent
takes, a working line, the composer, the queue of messages waiting to send, permission prompts, and
ChatView, which puts them together. No markdown or code highlighting inside: pass your own renderer
(such as the core `Markdown`) as children. Class names start with `sc-`.

### Components

Most components take `class` and pass `id`, `data-*`, and `aria-*` props to their root element. The
exceptions: Thread passes them to its scroller and `class` to the box around it; Composer and ChatView
take only `class` and `id` (ChatView's other props go to its parts), and AgentChat only `class`.
Labels are props with English defaults, except the Queue's own buttons (Send now, Edit, Remove,
Resume, Clear, Save, Cancel) and AgentChat's words (its working line, Answer, the guidance box's
words, and the cards' statuses), which are fixed English. `CodeBlock`'s Copy is the core `CopyButton`, drawn with the `--sc-*` tokens.

#### AgentChat

A ready-made chat for an agent run by [eevee-chat](https://github.com/mattliu-mygit/rust-eevee):
it draws the chat that eevee-chat's read action returns (`ChatState`, its format 1) with ChatView,
and calls the plugin's actions when the user acts. It keeps only the draft and the queue editor;
the page passes the chat it reads again after each change.

```tsx
<AgentChat
  state={chat()}
  actions={{ send, steer, stop, answer, queueEdit, queueRemove, queueResume }}
  renderText={(text) => <Markdown content={text()} />}
  renderProposal={(item) => <SuggestedCard proposal={item()} />}
  empty={<EmptyState title="What takes the space?" />}
/>
```

| Prop | Default | |
| --- | --- | --- |
| `state` | required | the chat, in format 1. Any other `format` shows an ErrorNotice instead of a misread chat |
| `actions` | required | `send(text)`, `steer({ text } \| { queued: id })`, `stop()`, `answer(request, { option, guidance? } \| { answers })`, `queueEdit(id, text)`, `queueRemove(id)`, `queueResume()`. AgentChat confirms nothing: `answer` goes to the plugin's confirmed action, and the card waits until the chat says it was answered |
| `renderText(text)` | plain text | the agent's message text, such as Markdown; read `text()` in JSX so a streaming message updates in place |
| `renderProposal(item)` | a card with the title and body | a proposal, such as a card with the page's button its `target` names |
| `empty` | | in the conversation while there are no items |
| `headingLevel` | `4` | of the approval, question, and fallback proposal cards' titles |
| `label`, `queueLabel` | `"Message composer"`, `"Queued messages"` | the composer's and the queue's accessible names |

Each item kind draws as: `user` and `assistant` a Message; `step`, a tool call of the agent's, a
Step with its title, its status (Waiting, Running with its live seconds, Done, or Failed), and its
`detail` under it (a step still Running after an `ended` item, or in an idle chat, its turn ended before the agent
reported its end, keeps its word but neither counts nor brightens, also while a later turn runs), consecutive steps together in one Steps list, each updated in place as
eevee-chat writes it again under its id; `approval` an ApprovalCard with an
option button each while it waits, then the option chosen (with a `reject_once` option, "Deny with
guidance…", named by that option's label, opens a text box and "Deny and send", which answers
`{ option, guidance }`: eevee-chat rejects the call once and sends the text as the user's next
message, so the card shows only the option chosen); `question` an ApprovalCard with a choice
of options or a text box per question and Answer, then each answer; `proposal` through
`renderProposal`; `note` a notice; `ended` nothing when completed, "Stopped." when interrupted, and
an ErrorNotice when failed. A kind the page doesn't know draws nothing. While the status isn't
`idle`, the working line says Starting…, Working…, Waiting for you (with a button to the waiting
requests), or Stopping…, and Enter steers, ⌘↵ queues, and Esc stops. A held queue shows Resume.

`src/chat/agentChat.gen.ts` is eevee-chat's `bindings/chat-format.ts`, copied at the eevee commit
its header names by `node scripts/sync-chat-format.mjs <eevee checkout>`; a test fails when the
copy was edited by hand. A format change is released in eevee-chat and Ditto together.

#### ChatView

A whole chat in one component: the conversation of your items, a working line with a button to what
waits for the user, the queue, and the composer. It keeps no messages. You pass the items and the
handlers, and the handlers you pass turn features on: `onSteer` and `onQueue` for the composer,
`onSendNow` for the queue.

```tsx
<ChatView
  items={chat().items}
  itemKey={(item) => item.seq}
  renderItem={(item, context) => <Entry item={item()} streaming={context.streaming} />}
  streaming={(item) => item.seq === lastSeq() && running()}
  empty={<EmptyState title="What do you want to change?" />}
  status={{ label: doing(), attention: waiting() ? { text: `${waiting()} requests waiting`, onJump: showWaiting } : null }}
  queue={{ items: queued(), onSendNow: steerQueued, onRemove: remove, editing: editing(), onEdit: setEditing, onSaveEdit: save, onCancelEdit: () => setEditing(null) }}
  value={draft()} onInput={setDraft} onSubmit={send}
  running={running()} onSteer={steer} onQueue={enqueue}
  onStop={running() ? stop : undefined}
/>
```

| Prop | Default | |
| --- | --- | --- |
| `items`, `itemKey(item)`, `renderItem(item, context)` | required | the conversation. Items are kept by key, so a refresh that hands new copies keeps each item's element, focus, and open folds. `item` is an accessor: read `item()` in JSX, and a new copy under the same key updates the element in place |
| `streaming(item)` | | whether an item is still being written; `renderItem` reads it as `context.streaming`, in JSX (destructuring it reads it once) |
| `empty` | | in the conversation while there are no items |
| `status` | | `{ label, since, slowAfter, slowText, elapsed, attention }`: the working line under the conversation while `label` isn't null. `attention: { text, onJump }` adds a button such as "2 requests waiting" |
| `queue` | | the Queue's props; it shows under the working line while `items` isn't empty |
| `thread` | | `{ label, autoFollow, initialFollowing, onFollowingChange, jumpLabel, live, onScroll, contentClass, ref }` for the Thread; `label` defaults to "Conversation" |
| the Composer's props | | each its own prop, passed through: `value`, `onInput`, `onSubmit`, `running`, `onSteer`, `onQueue`, `onStop`, `notice`, `toolbar`, … |

The composer's props sit flat on ChatView, not in one object, so a keystroke changes only `value`.
A `composer={{ … }}` object would be rebuilt with every keystroke, and every element inside it with
it, such as a notice that is an alert. The working line, queue, and composer sit under the
scroller, so they stay in view while the reader scrolls up. For history that loads older pages,
set `thread={{ autoFollow: false, ref }}` and place the reading position with the handle.

#### Thread

The scrolling conversation. It follows the end while the reader is at the end. Scrolling up stops
following and shows "Jump to latest"; reaching the end follows again.

```tsx
<Thread label="Conversation">
  <For each={messages()}>{(m) => <Message role={m.role}>{m.text}</Message>}</For>
</Thread>
```

| Prop | Default | |
| --- | --- | --- |
| `label` | required | the scroller's accessible name |
| `autoFollow` | `true` | keep the end in view as the content grows while following; read once, when the thread mounts |
| `initialFollowing` | `true` | start following |
| `onFollowingChange(on)` | | |
| `jumpLabel` | `"Jump to latest"` | |
| `live` | `true` | `role="log"`; `false` makes it a labeled region |
| `contentClass` | | class of the column inside the scroller |
| `ref(handle)` | | `{ element, following(), follow(), scrollToEnd(), scrollTo(top) }` for apps that place the reading position themselves, such as when older pages load above |

#### Message

```tsx
<Message role="assistant" author="Codex · Auth refactor" meta="AI: Claude Code" time={iso}
         headerActions={<CopyButton content={answer} label="Copy message" iconOnly />}
         actions={<button class="sc-button">Add as draft comment on config.go:18</button>}>
  <Markdown content={answer} />
</Message>
<Message role="user" context={<Quote source="Selected in config.go:18">{quote}</Quote>}>
  <p class="sc-plain">{question}</p>
</Message>
```

`role` is `user`, `assistant`, or `system`. The article is named by `label`, by default "Your message",
"Assistant message", or "Notice". The user's message sits at the end in a filled box. The `actions`
row wraps, and each control keeps its whole label.

#### StreamingText

```tsx
<StreamingText streaming={asking()}><Markdown content={partial()} /></StreamingText>
<StreamingText text={partial()} />  {/* plain text, newlines kept */}
```

It is `aria-busy` while streaming, so screen readers wait for the text to settle. A still cursor
follows the last text, wherever your renderer put it. `cursor={false}` hides it.

#### Steps and Step

```tsx
<Steps label="What the agent did so far">
  <For each={steps()}>{(s) => <Step title={s} />}</For>
</Steps>

<Steps label="Completed operations" summary="3 completed operations" note="Codex"
       open={open()} onToggle={setOpen}>
  <Step title="pnpm test" mono status="Failed" tone="failed" meta="Exit 1"
        open={details()} onToggle={() => setDetails(!details())}>
    <pre>{output}</pre>
  </Step>
</Steps>
```

`Steps` without a `summary` is always open. With one, it folds behind a button. `Step` takes
`tone` (`running`, `done`, `failed`, `neutral`): running steps get brighter text and, with
`startedAt`, count seconds; failed status words use the danger color. With `onToggle`, a step has a
Show details / Hide details button (`detailLabel` changes "details"). `noDetail` shows words such as
"Details weren't captured" in its place. `as="div"` or `as="article"` when the list item is your own.

#### StatusLine

```tsx
<StatusLine label="Asking…" since={ask.started_at} slowAfter={10_000} elapsed>
  <button class="sc-button" onClick={stop}>Stop <Kbd>Esc</Kbd></button>
</StatusLine>
```

After `slowAfter` ms since `since` it reads "Asking… still working" (`slowText` changes the words).
`elapsed` adds ticking seconds, hidden from screen readers. Only the words are a status region.

#### Composer

```tsx
<Composer value={draft()} onInput={setDraft} onSubmit={send}
          sendKey="mod-enter" submitLabel={running() ? "Queue" : "Ask"}
          onStop={running() ? stop : undefined} />
```

| Prop | Default | |
| --- | --- | --- |
| `value`, `onInput(text)`, `onSubmit()` | required | your app keeps the text |
| `sendKey` | `"enter"` | `enter`: Enter sends, ⌘/Ctrl+Enter also sends. `mod-enter`: only ⌘/Ctrl+Enter sends. Shift+Enter is always a newline. Never during IME composition or a key repeat |
| `keyHint` | on for `mod-enter` | show the key in the send button |
| `submitLabel`, `submitDisabled` | `"Send"`, empty box | `submitDisabled` also turns steering off, not queueing |
| `onStop`, `stopLabel`, `stopDisabled` | | Stop beside Send. Neither disables the other, so messages can queue while an answer runs. A click on Stop puts the focus in the box |
| `escapeStops` | `true` | Esc in the box presses Stop while Stop shows and is on; see below |
| `running`, `onSteer()`, `onQueue()` | | while the agent works, steer (send now, into the current turn) or queue (send after the turn); see below |
| `sendWhileRunning` | `"steer"` | with `onSteer` and `onQueue`, what the send key and send button do while running; the other key does the other |
| `steerLabel`, `queueLabel` | `"Steer"`, `"Queue"` | |
| `runningHint` | `"Enter steers · ⌘↵ queues · Esc stops"`, or the parts that apply | under the box while running with text; it describes the box. `""` hides it |
| `label`, `fieldLabel`, `placeholder`, `rows` | `"Message composer"`, `"Message"`, , `2` | |
| `disabled`, `busy`, `inert` | | |
| `disabledReason` | | why sending is off, under the box, which it describes |
| `top`, `notice`, `toolbar`, `footer` | | slots for quotes or previews, errors, selects, help |
| `fieldHidden` | | hide the box, as while `top` shows a preview |
| `onKeyDown(event)` | | runs first; `preventDefault()` takes the key |
| `textareaRef(el)` | | |

The box grows with its text up to `--sc-composer-max-height`, then scrolls.

While `running`, the handlers you pass decide what the send key (by `sendKey`) and the send button do:

| While running, you pass | Send key and send button | The other key and the second button |
| --- | --- | --- |
| `onSteer` and `onQueue` | steer (`sendWhileRunning="queue"`: queue) | queue (or steer): ⌘/Ctrl+Enter with `sendKey="enter"`, ⌘/Ctrl+Shift+Enter with `"mod-enter"` |
| `onQueue` | queue | none |
| `onSteer` | steer | none |
| neither | send, as when not running | none |

Tab and Shift+Tab always move the focus, so a keyboard user reaches Queue, Steer, and Stop. Nothing
steers or queues during IME composition or from a held key. Queueing needs only text, so Queue stays
on while `submitDisabled` turns steering off. A click on the second button puts the focus back in the
box, as Stop does, since both go away when the turn ends.

Esc in the box presses Stop while Stop shows and is on, and calls `preventDefault()`, so a panel's
own Esc handler that checks `defaultPrevented` skips it. The text stays in the box. Without Stop,
Esc does nothing and passes on. Your `onKeyDown` runs first: a menu on the box closes on Esc and
calls `preventDefault()`, and the Esc after that stops. The Queue's editor takes its own Esc. Set
`escapeStops={false}` if your app binds stopping to another key.

These keys follow what the agent harnesses agree on; [keyboard-research.md](keyboard-research.md) has the comparison
and its sources.

```tsx
<Composer value={draft()} onInput={setDraft} onSubmit={send}
          running={running()} onSteer={steer} onQueue={enqueue} steerLabel="Steer Codex"
          onStop={running() ? stop : undefined} />
```

#### Queue

```tsx
<Queue items={queued()} paused={pauseReason()} onResume={resume} onClear={clear}
       onSendNow={sendNow} onRemove={remove}
       editing={editing()} onEdit={setEditing} onSaveEdit={save} onCancelEdit={() => setEditing(null)} />
```

"Queued · 2", then each message cut to two lines until a click opens it, with Send now, Edit, and
Remove. `paused`: `null` while the queue runs; a reason, or `""` for "Queue paused after a failure",
while it waits for Resume. The editor takes the focus with the caret at the end; ⌘↵ saves; Esc
cancels and calls `preventDefault()`, so a panel-level Esc handler can skip it.

#### ApprovalCard

```tsx
<ApprovalCard title="Run pnpm test" source="Codex" scope="Workspace"
              details={[{ term: "Requesting conversation", value: "Auth refactor" }]}
              actions={<><button class="sc-button">Deny</button><button class="sc-button" data-variant="primary">Allow</button></>}
              status={status()} statusRef={(el) => (statusEl = el)}>
  <code>pnpm test</code>
</ApprovalCard>
```

Layout only. The status line is focusable, so you can move the focus to it after responding.
`headingLevel` (default 4).

#### Quote, EmptyState, Suggestions, ErrorNotice, CodeBlock

```tsx
<Quote source="Selected in internal/cacheconfig/config.go:18">{text}</Quote>
<EmptyState title="No questions yet." actions={<Suggestions label="Try asking" items={qs} onPick={ask} />}>
  Ask anything about this pull request.
</EmptyState>
<ErrorNotice title="Failed:" onRetry={retry}>whooper ask gave no answer.</ErrorNotice>
<CodeBlock code={source} language="go">{highlighted}</CodeBlock>
```

- `Suggestions` renders nothing without items; `render(item)` draws an item your way; `showLabel={false}` keeps the heading for screen readers only.
- `ErrorNotice`'s words are an alert; Retry comes after them, outside the alert.
- `CodeBlock` highlights nothing: pass your highlighted code as children, or it shows the plain code.

The class names `sc-button` (with `data-variant="primary"`) and `sc-link` are public, for your own
buttons inside the slots.

## Viz

Charts that an app or an agent describes in JSON (a "view"), checked and drawn the same way in
every app. The design and its reasons: [viz-design.md](viz-design.md). The library keeps
no data and computes no statistics: the app (or the agent) passes every number in.

```tsx
import { AGENT_GUIDE, ViewBlock, ViewFigure, validateView, type View } from "solid-ditto/viz";

// A view your app built, such as an experiment's result:
<ViewFigure view={view} onOpenLarger={(v) => showInPanel(v)} onPick={(ref) => openStep(ref)} />
// In the panel:
<ViewFigure view={view} mode="full" />
// A view an agent wrote in a message, through Ditto's Markdown:
<Markdown content={reply} fences={{ "ditto-view": (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />
```

### The format

````md
```ditto-view
{ "ditto_view": 2, "kind": "ranking", "title": "Judges by rung pairs ordered right",
  "summary": "swe-2-medium orders the most pairs right.",
  "metric": { "label": "pairs in order", "better": "higher", "min": 0, "max": 1 },
  "data": { "rows": [ { "id": "swe2", "label": "swe-2-medium", "value": 0.91, "lo": 0.87, "hi": 0.95 } ] } }
```
````

Every view has `ditto_view: 2` (views with `1` still draw: `validateView` reads them as 2), a
`kind`, a `title` (≤ 200 characters), a one-sentence `summary` (≤ 1,000), an optional `metric`
(`label`, `unit`, `better`, `target`, `min`, `max`, `decimals`, `scale`, `interval`) and `note`, and
its `data`. `better` is `higher`, `lower`, or `target` with `target` (the best value, such as 0 for a
bias); `scale: "log"` draws a log axis; `interval: { level, method }` is written as "ranges: 95% from
resampling the 5 items". Rows, lines, and cells may carry a `tone` (`good`, `bad`, `warn`,
`neutral`) and `words`, written beside the mark; a `ref` on a row, line, or point reaches only
`onPick`. `highlight: [ids]` draws those ids highlighted at first.

| Kind | Draws | `data` |
| --- | --- | --- |
| `ranking` | a leaderboard, best first by `metric.better`, with ranks and optional ranges; the reader turns it worst first | `rows: [{ id, label, value, lo?, hi?, n?, count?, rank_range?, group?, facet?, extra? }]`, `facet_label?`, `show_extra?: "details" \| "row"` |
| `intervals` | each row's value and 95% range, in the given order, against a dashed reference | `reference?: { value, label }`, `rows` as ranking |
| `ladder` | one line per member across rungs in their known order (shown above the chart); lower rungs scored above higher ones are "out of order" | `order` (best first; a nested array is a tie), `members: [{ id, label, values, value?, by_metric?, items? }]`, `value_label?` |
| `heatmap` | rows × columns, each number on a stronger color for higher (or better) values; `mode: "matrix"` for a symmetric matrix | `rows`, `columns`, `cells` (one array per row; `null` is not measured; a cell may be `{ value, tone?, words?, n?, extra? }`), `row_label?`, `column_label?`, `cell_label?`, `mode?`, `scale?: "metric" \| "data"`, `numbers?: "all" \| "select" \| "none"` |
| `series` | lines over an `index`, `number`, or `time` x, with optional ranges and a dashed best so far | `x: { label, kind? }`, `lines: [{ id, label, points: [[x, y] or [x, y, lo, hi]] }]`, `derive?: "best_so_far"` |
| `scatter` | points, identical ones merged and counted, with an optional agreement diagonal, Pareto frontier, log axes, and lines joining a group's points | `x`, `y` (`{ label, unit?, min?, max?, scale?, better? }`), `points: [{ id, x, y, label?, group?, count?, x_lo?, x_hi?, y_lo?, y_hi?, facet? }]`, `diagonal?`, `frontier?`, `labels?`, `connect?: "group" \| "selected"`, `intervals?: "all" \| "selected" \| "none"` |
| `table` | the rows as given | `columns: [{ label, unit?, decimals? }]`, `rows` of cells (string, number, null, or `{ value, tone, words }`) |
| `dist` | each row's raw values: dots, counts of discrete scores, a box, or a raincloud | `rows: [{ id, label, values, groups?, facet? }]`, `mode?`, `levels?`, `facet_label?`, `group_label?`, `stack?: "up" \| "across"` |
| `bump` | each row's rank across ordered columns (a slope chart with two), lines that change places in full color | `columns` (at least one), `rows: [{ id, label, values }]`, `better?` (one per column), `show?: "rank" \| "value"` |
| `outcomes` | one bar per row split into counted outcomes left to right (right order, tied, wrong order), the counts in words under it | `outcomes: [{ id, label, tone? }]` (2 to 6, in bar order), `rows: [{ id, label, counts: { [outcome id]: whole number }, tone?, words? }]`, `unit?` |
| `items` | items to read: flagged items grouped by reason, then a table of items × columns, bold where a row's `emphasis` says | `columns: [{ id, label, short? }]`, `rows: [{ id, label, detail?, values: { [column id]: number \| null }, emphasis? }]`, `emphasis_label?` (required with emphasis), `flagged?: [{ id, label, reason, tone? }]`, `row_label?`, `more?` |
| `section` | a question folded to its one-line answer (`title` and `summary`); open, its terms, its charts, and a closed "How to read this" | `id`, `open?: "open" \| "closed" \| "first_visit"`, `terms?: [{ term?, words }]`, `views?` (charts only), `how_to_read?: [{ term?, words }]` |
| `experiment` | the question, what is compared, the verdict, a leaderboard, then its other views: listed in `compact`, drawn in `full`; sections draw in place in both | `question`, `compared`, `verdict?` (leave it out when the leaderboard's title gives the answer), `leaderboard?` (a ranking view), `views?` (charts and sections) |

#### Several metrics

A `ranking`, `intervals`, `ladder`, or `experiment` may carry `metrics` instead of `metric`: a list
of `{ id, ...metric fields, summary? }`, and `metric_default` (else the first). Each row (a ladder's
member) then gives `by_metric: { [id]: number | null | { value, lo?, hi?, n?, count?, rank_range?, tone?, words? } }`
instead of `value`. Above the chart, a native "Metric" select and an "Order" button whose text is
the current order ("Best first" / "Worst first"; "Highest first" / "Lowest first" for a metric with
no `better`) re-sort the rows; a polite live region says "Sorted by …, worst first." Rank 1 is
always the best by the picked metric (by distance from `target` for `better: "target"`), so worst
first starts at the last rank; a value that is `null` shows "—" and sorts last either way.

The library computes no statistics: the app passes each row's range, its count ("41/45"), its
`rank_range` (shown as "1–4" instead of a single rank), and its `tone`, per metric. A metric without
`better` has no ranks and shows tone words in gray. The axis, its caption, the interval legend, the
words in each row's name, and the table form (every metric a column, sorted the same way) follow the
picked metric. The view's `summary` describes the default metric: while another is picked, a line
under it says so, or a ranking or intervals view shows that metric's own `summary`. A ladder may
have both fields: `metric` is its rung axis and `metrics` sort its members.

Inside an `experiment` with `metrics`, the leaderboard and child views may list metric ids
(`"metrics": ["pairs", "gap"]`). One picker and one order button above the leaderboard drive every
child that has the picked metric; a child without it keeps its own and says so.

#### Small multiples and one highlight

Rows of `ranking` and `intervals`, scatter points, and dist rows may have a `facet` (named by
`data.facet_label`): each facet draws as its own panel on axes shared by all of them. Ids are unique
within a facet, and the same id in two facets is the same member. A click or Enter on a row, point,
or member highlights its id (others are muted) and writes its values under the chart; the highlight
is one list for the whole figure, so it shows in every facet and in every view of an experiment.
`ladder` and `series` don't take facets yet.

#### The new kinds and options in detail

- **`dist`** `mode`: `auto` (default) picks `counts` for discrete scores (`levels` given, or whole
  numbers with at most 10 distinct values), `points` under 20 values a row, `raincloud` up to 200,
  and `box` above. `points` stacks equal values with a dashed median line; `counts` splits a bar
  per row into one segment per score, each saying its score and count; `box` draws the quartiles
  and whiskers to the lowest and highest values; `raincloud` adds a half density (Gaussian kernel,
  Silverman's bandwidth) and every value. These quartiles and densities are the only numbers the
  library derives, because drawing needs them. In `points`, a row's `groups` (one name per value,
  such as the rung each score is for) color each dot by its group, with a key above named by
  `group_label`; `stack: "across"` puts equal values side by side in group order instead of
  stacking them up, so each row stays one dot tall, as in one row per judge with every item's
  score on every rung.
- **`bump`** ranks each column by its `better` (default `higher`), rank 1 at the top, ties sharing a
  rank. A row whose line crosses another (changes places) keeps full color; the rest are lighter.
  Each row's name gives its rank and value per column and how many lines it crosses.
- **`heatmap` `mode: "matrix"`** (or `symmetric: true`): rows equal columns, cells symmetric,
  `metric.min` and `metric.max` required so the colors keep one range. Only the lower triangle
  draws; the diagonal and the last column are blank, and the arrow keys stay below the diagonal. A
  cell's details add its `n` and `extra` values (such as exact agreement beside kappa).
- **`heatmap` `scale: "data"`** colors cells around the drawn cells' median instead of from
  `metric.min` to `metric.max`: lower cells toward `--dt-warn` (orange), higher toward `--dt-heat`
  (blue), each side to its own extreme, with a key above the table that says in words what each
  color means, with the median and both extremes. Use it when the values sit in a narrow band, such as agreement from 0.84 to 1.0, where
  the fixed scale draws every cell the same; a matrix with it needs no `min` and `max`.
  **`numbers: "select"`** writes numbers only in the picked row (in a matrix, the picked member's
  row and column) and draws small square cells under column names turned 60 degrees, every row
  shown, so 20 columns fit a panel; the details and the table give every value. **`cell_label`** writes what one cell holds above the table ("Each cell: the
  share of items where the row's judge and the column's judge scored within 0.5 of each other");
  with `column_label`, the corner cell names both axes ("Columns: judge", "Rows: judge").
- **`scatter`** `frontier: true` needs `x.better` and `y.better`: a step line joins the points no
  other point beats on both axes, the others draw lighter, and each point's name says "on the
  frontier" or "beaten on both axes". `labels`: `auto` (frontier points with the frontier, else
  every point up to 12), `all`, `frontier`, `none`; highlighted points are always named.
  `connect: "group"` joins each named group's points in the order given (points with no group are
  never joined); `"selected"` joins only the picked point's group. `intervals`: `all` (default)
  draws every point's ranges, `selected` only the picked point's; the details and the table always
  give them. `scale: "log"` axes need values above 0, say "log scale", and are fitted to the
  values, an eighth of a power of ten past each end (1.5 to 20 s runs from about 1.1 to 27, ticks at
  2, 5, 10, and 20). A corner note says which way is better. "Show as table" ranks the points by
  `y`, best first when `y.better` is set, with `x` beside each, so a cost-against-quality chart
  reads as a leaderboard with the cost in a column.
- **`ranking`** and **`intervals`** `show_extra: "row"` draw each row's `extra` values as columns
  after the value, such as the time per item beside quality; by default they show only in the
  details and the table. A column of words, such as a name, is wider and aligned to the start.
  When their axis starts above 0 (fitted to the values, or a `metric.min` above 0), the axis says
  so: "Axis starts at 0.75, not 0".
- **`ladder`** with a member picked, or named in the view's `highlight`: the other lines turn
  gray without their end numbers, and the picked line ends in its number and name.
- **`heatmap`** cells may give `count` ("196" or "196/200"), written in place of the value, which
  still colors the cell and stays in the cell's name and the table. A matrix with `numbered: true`
  writes each row's number before its name and heads the columns with the numbers, so a matrix of
  long model names fits a side panel; each column heading carries the full name as its `abbr`.
- **`outcomes`** draws each outcome with a tone in the tone's color, the first without one in gray,
  and any later ones as gray outlines; parts sit 2px apart. Under each bar the counts are written
  in words, each after a swatch of its part ("■ 297 right order · ■ 54 tied · ■ 9 wrong order · of
  360 pairs"), then the row's tone word. Rows are buttons: a click or Enter writes the row under the
  chart and highlights it in the figure's other views. "Show as table" gives a column per outcome
  and the total.
- **`items`** groups `flagged` items by `reason`, each reason in its tone's color (`warn` by default)
  after a swatch; then the table, its first column the item's label in monospace and its `detail`.
  Columns with `short` headings get a key above the table ("Columns: 1 claude-opus-5-5-high · 2 …").
  A bold value is followed by "(bold)" for screen readers, and a line under the table says what bold
  means. `more` says how many items the app left out.
- **`section`**: the whole heading row is one button (`aria-expanded`) holding the question and
  the answer. Open, it shows its `terms` ("term — words"), its charts, whose titles draw quieter and
  whose summaries are read by screen readers only (the section is their caption), and
  `how_to_read` in a closed native `<details>`. `ViewFigure`'s `remember` key keeps each section's
  state in localStorage as `<remember>.<id>` ("1" or "0"); `first_visit` opens when nothing is saved
  and saves "0", so the next visit starts folded. Where storage throws (a page sandboxed to an
  opaque origin), the reader's choice lasts while the page is open and `first_visit` opens once per
  page load. Without `remember`, a section keeps its state while on screen. A section drawn alone
  offers Maximize beside its heading; inside an experiment, sections draw in place even compact,
  so an experiment whose `title` is the verdict and whose `views` are sections reads as one answer
  per question in a side panel.

Where the build differs from the sketches in [viz-research.md](viz-research.md): the app
passes rank ranges as `rank_range: [best, worst]` per value (the library has no `ranks: "spread"`
rule and no `tone: "auto"`); the order button's text says the order, so it has no `aria-pressed`;
an experiment's `metrics` sit beside its `title`, with `question` and the rest still in `data`;
`facet` goes on rows and points, not on the view; heatmap `mode: "matrix"` and the sketch's
`symmetric: true` mean the same; dist and bump have no order button; table columns don't sort yet;
scatter has no x and y metric pickers.

`AGENT_GUIDE` is this format as a page of Markdown, with an example per kind, for an agent's prompt.

### Checking

`validateView(json)` takes text or a parsed value and returns `{ ok: true, view }` or `{ ok: false,
problems: [{ code, path, message }], title?, summary? }`, with a JSON Pointer `path` and a code:
`not_json`, `too_large`, `not_object`, `unknown_version`, `unknown_kind`, `missing`,
`unknown_field`, `wrong_type`, `not_finite`, `bad_value`, `too_long`, `duplicate_id`, `bad_shape`
(lengths that don't match, a matrix whose columns aren't its rows), `bad_range` (`lo` above `hi`),
`bad_time`. It also checks that metric ids exist and are unique, that rows give `by_metric` with
`metrics` and `value` without, that log axes have only values above 0, that a matrix is
symmetric, and that a bump view has at least one column, that an outcomes view has 2 to 6
outcomes and whole counts keyed by them, that an items view's values and emphasis name its columns
and say what bold means, that a section holds only charts, and that an experiment's section ids
are unique. It rejects (`bad_value`) any id, metric
id, rung, heatmap row or column, bump column, group, facet, `highlight` or `metric_default` entry,
or key of `by_metric`, `values`, `items`, or `extra` that is a name every JavaScript object already
has (`Object.prototype`'s, such as `constructor`, `toString`, `__proto__`): the charts look these up
in plain objects and would find the built-in instead. Its module imports nothing
from Solid. A view's JSON may be up to 1 MB (`MAX_VIEW_BYTES`); nothing else is limited.
`parseViewBlocks(markdown)` returns each `ditto-view` block with its `source`, `start` and `end`
offsets, `closed`, and its `result` once closed.

### Drawing

| `ViewFigure` prop | Default | |
| --- | --- | --- |
| `view` | required | a view `validateView` accepted |
| `mode` | `"compact"` | `compact` for chat or a side panel (see below); `full` for a page column or the dialog. A `full` figure narrower than 560px draws compact until it is wider again |
| `onOpenLarger(view)` | | your larger place for "Maximize"; without it, "Maximize" opens a dialog that draws the view full, which Esc closes, giving the focus back |
| `onPick(ref)`, `pickLabel` | , `"Open"` | a button in a picked mark's details calls it with the mark's `ref` |
| `rowLimit` | `12` | rows full tables and heatmaps show before "Show all N rows" |
| `metric`, `onMetricChange(id)` | the view's `metric_default` | the picked metric; without `metric` the figure keeps the reader's pick while it is on screen |
| `order`, `onOrderChange(order)` | `"best_first"` | `best_first` or `worst_first` |
| `highlight`, `onHighlightChange(ids)` | the view's `highlight` | the ids drawn highlighted in every view the figure draws |
| `remember` | | a key, such as `"golem.results.exp-42"`, under which sections' open state is kept in localStorage |

`ViewBlock` takes the same props plus `source` (the block's JSON) and `streaming`: while streaming,
JSON that doesn't check yet shows "Drawing chart…". A view that fails shows its title, summary,
every problem, and its raw JSON (not for one over 1 MB). A view whose drawing throws shows
"Couldn't draw this view" with the error and its raw JSON; the rest of the page keeps updating,
and the block draws again once its JSON changes.

Every view shows its title and summary above the chart, with one quiet row of actions at the
title's end: "Table" (named "Show as table"), which swaps the chart for its table and back, and,
compact, "Maximize". The chart sits in a box with no border that scrolls and that a drag handle (or
its arrow keys, Home to reset) makes taller. Marks are buttons with their whole meaning in their
names; a click or Enter writes their values under the chart. The hint on how to pick a mark shows
only while the keyboard focus is in the view, so a panel of charts doesn't repeat it. Rows without
groups draw gray marks, except a ranking or intervals row with a good, bad, or warn tone and a word,
whose mark takes the tone's color beside that word (the leader in green with "first"). A ranking or
intervals row with a `count` ("4 of 6") shows it in place of its value; the value stays in the row's
name, its details, and the table.
Lines and groups are picked from a numbered legend; the heatmap is one Tab stop moved with the
arrow keys. Nothing shows on hover alone.

Compact is drawn to fit a side panel 360 to 520 pixels wide; "Maximize", at the title's end, shows
everything. A compact view shows:

- the first 5 rows of a ranking, intervals, dist, heatmap, or table, and of a ladder's legend (every
  line still draws), plus a highlighted row past them, then "And 15 more; Maximize shows every one";
- labels and word columns on one line ending in "…", with the whole text in each row's name and
  details;
- fewer axis ticks on the same axis ends, and no range columns in "Show as table";
- no metric line, summary note, or note under the chart, and no notes under scatter, dist, or bump;
- the metric picker and the order button on one row, their labels for screen readers only;
- a scatter's ranges and group lines only for the picked point, on a smaller drawing;
- an experiment's verdict without its question and what it compares, its leaderboard compact, its
  sections in place, and its other views listed by title;
- a dist's dots larger and further apart, with equal values wrapping after 6 side by side.

### Colors

`--dt-series-1` … `--dt-series-16` are the categorical palette, each 4.5:1 on `--sc-bg` in light and
dark; the item at index i takes color i mod 16, marker shape i mod 6 (circle, square, triangle,
diamond, triangle down, cross), and its number. `--dt-good`, `--dt-bad`, `--dt-warn`, and
`--dt-neutral` color tone words, 4.5:1 on the background and the surface; `--dt-heat` is the color
heatmap cells mix toward. `--dt-fill-danger`, `--dt-fill-warning`, `--dt-fill-neutral`, and
`--dt-fill-success` are the treemap's fills, strong enough to stand apart from a white page (red
`#fca5a5`, amber `#fcd34d`, gray `#d4d4d8`, green `#86efac` in light; deeper fills in dark), and
`--dt-fill-text` the labels on them, 4.5:1 on each fill and on a busy tile's lighter stripes.
Set any of them on `:root` or an ancestor; they follow `data-theme` as the
`--sc-*` tokens do (`src/viz/theme.test.ts` checks the contrast).

### Treemap

`Treemap` is a component of its own, not a view kind: each tile's area is its `value`, its fill its
`tone`, and a click, Enter, or Space on it calls `onSelect(id)`.

```tsx
import { Treemap } from "solid-ditto/viz";

<Treemap label="Disk map" tiles={tiles} format={(gib) => `${gib} GiB`} selected={row()} onSelect={showRow}
  legend={[{ tone: "danger", label: "Can be deleted" }, { tone: "warning", label: "Check first" }, { tone: "neutral", label: "In use or not labeled" }]} />
```

| `Treemap` prop | Default | |
| --- | --- | --- |
| `tiles` | required | `{ id, label, value, tone?, detail?, busy?, children? }`; a tile with a value of 0 or less isn't drawn |
| `label` | required | the map's accessible name |
| `format(value)` | the number | writes a value, such as "150 GiB" |
| `onSelect(id)`, `selected` | | called for a picked tile; the tile marked current |
| `height` | `210` | pixels; the width is the container's |
| `legend` | | `{ tone, label }[]`: each tone's swatch beside its words, under the map |

The layout is squarified (Bruls, Huizing, and van Wijk): the largest tiles first, each row of tiles
kept as near square as it can be. Tiles sit 2 pixels apart, a tile writes its label, value, and
`detail` (such as "Can be deleted") when it is at least 72 × 36 pixels, its label alone from 44 × 20,
and nothing smaller; its accessible name always holds all of them ("widgets/target, 150 GiB, Can be
deleted"). `tone` is `danger` (red), `warning` (amber), `neutral` (gray, the default), or `success`
(green). A `busy` tile ("Cleaning 41%") is striped and shows those words in place of `detail`, and
keeps its element and the focus while they change. A tile with `children` is a group, named by its
label and value, with its label above them; its value sets its area, its children fill it in
proportion to theirs, and what they leave is a plain gray block. One level of children is drawn.
The map is one Tab stop: the arrow keys move to the nearest tile that way, Home and End to the
first and the last tile in reading order.

## Plugin page

The page's side of page protocol 2, which a [Prompting Time](https://github.com/mattliu-mygit/prompting-time)
plugin page speaks to Prompting Time; its `docs/plugin-contract.md` is the contract. Plain
TypeScript, with no components or CSS, and none of any plugin's data types, so it fits any page.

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

- **`connectHost(link, on)`** posts the page's messages on `link` and settles each request with the
  host's answer to its id, in whatever order answers come. `call(action, args)` resolves with what
  the action printed (JSON when it printed JSON, else the text) and rejects with a `CallError`.
  `openUrl(url)`, `openFile(path)`, and `start()` send `open_url`, `open_file`, and `start`;
  `openFile` and `start` reject after `ANSWER_TIMEOUT_MS` (5 s), since a Prompting Time from before
  them drops them without an answer. `on.open`, `on.changed`, and `on.theme` get the messages the
  host sends unasked; without `on.theme`, the page follows with `applyTheme`. `ready()` tells the
  host the page listens. `close()` stops listening and rejects what still waits. A message that
  doesn't fit protocol 2, of a type this version doesn't know, or answering nothing is dropped.
- **`CallError`** has the plugin's reason from its stderr as its message when the command refused,
  else the host's, and in `failure`: `stage` (`"cancelled"` when the user cancelled the
  confirmation, `"preview"` when the confirm action's `--print` refused, `"run"`), `exit_code`
  (null on a signal), `stderr`, and `truncated` (the action printed more than the 8 MiB a page gets).
- **`parentLink()`** is the `HostLink` for a page in Prompting Time's frame: it posts to
  `window.parent` and hears only messages from it.
- **`createFakeHost(options)`** is a `HostLink` standing in for Prompting Time, for a page's tests and
  dev server. `actions` maps each action the manifest declares to what it prints for its arguments;
  throw a `CallError` to refuse as the plugin does. As Prompting Time, it drops what
  `readPageMessage` drops, refuses an undeclared action, a call past the argument limits, and
  `--print` or `--expect` in a `confirmActions` action's arguments, and runs a confirm action only
  when `confirm(action, args)` says yes (no `confirm` cancels each). It answers `open_url`,
  `open_file`, and `start` with `result` null, opens `openOnReady` once the page is ready, records
  what the page sent in `calls`, and sends anything else with `send(update)`, such as
  `{ type: "changed", files: null }`.

  ```tsx
  const fake = createFakeHost({
    actions: { tasks: () => ({ format: 1, tasks: [] }), send: () => "sent\n" },
    confirmActions: ["send"],
    confirm: async () => true,
    openOnReady: "/tasks/t1",
  });
  render(() => <App host={connectHost(fake, handlers)} />);
  ```

- **`readHostMessage(data)`** and **`readPageMessage(data)`** return the message when it fits
  protocol 2 (version 2, a known type, exactly its fields, each of the right kind), else null.
  **`callArgsRefusal(args)`** is Prompting Time's refusal of a call past `MAX_CALL_ARGS` (64)
  arguments or `MAX_CALL_ARGS_LENGTH` (64 Ki) characters, or null. `MAX_CALLS_IN_FLIGHT` (16) and
  `MAX_CALLS_QUEUED` (64) are how many of a page's calls Prompting Time runs at once and queues.

## Theming

The core controls read Sigil's `--s-*` variables, which `styles.css` defines on the root element
(`src/theme/sigil.css`); your app's own CSS can read them too. The chat reads `--sc-*` tokens,
light and dark by default in their own neutral palette. `themes/prompting-time.css` sets every
`--sc-*` token to a `--s-*` variable, so the chat and the core controls share one theme and its
light and dark switch; this is how Prompting Time, Whooper, and Monopole draw it.

Set any `--sc-*` token on `:root` or an ancestor, usually to your own variable. The defaults use
`:where()`, so your rule always wins.

```css
:root {
  --sc-text: var(--my-text);
  --sc-accent: var(--my-primary);
}
```

A token you set to another `--sc-*` token resolves where you set it, so set such tokens on the element
whose theme they should follow. The four layout tokens with defaults from other tokens
(`--sc-thread-padding`, `--sc-composer-font-size`, `--sc-steps-font-size`, `--sc-steps-color`) are
unset until you set them.

Light is the default. Dark applies under `[data-theme="dark"]` on any ancestor, or with the system's
dark setting unless `[data-theme="light"]`. `themes/prompting-time.css` maps every token to the
core's `--s-*` variables; copy it to map to another theme.

The chat tokens:

| Token | Use |
| --- | --- |
| `--sc-bg` | card backgrounds (approval card) |
| `--sc-surface` | your message's box |
| `--sc-field-bg` | text boxes |
| `--sc-text`, `--sc-text-muted` | text, quieter text (meta, steps, hints) |
| `--sc-border`, `--sc-border-strong` | dividers; control and field borders |
| `--sc-button-bg`, `--sc-button-hover-bg` | buttons |
| `--sc-accent`, `--sc-accent-hover`, `--sc-accent-text` | the primary button |
| `--sc-disabled-bg`, `--sc-disabled-text` | disabled controls |
| `--sc-danger` | failed, beside the word |
| `--sc-focus`, `--sc-focus-width` | focus ring |
| `--sc-code-bg`, `--sc-font-mono` | code and tool output |
| `--sc-shadow` | Jump to latest |
| `--sc-size-xs`, `-sm`, `-md`, `-lg`, `--sc-leading` | type sizes and line height |
| `--sc-weight-strong`, `--sc-button-weight` | |
| `--sc-space-1` … `--sc-space-4` | 4, 8, 12, 16 px |
| `--sc-radius`, `--sc-border-width`, `--sc-control-height` | |
| `--sc-content-max` | the conversation column's width |
| `--sc-thread-padding`, `--sc-user-max`, `--sc-composer-max-height`, `--sc-composer-font-size`, `--sc-quote-max-height`, `--sc-detail-max-height`, `--sc-steps-font-size`, `--sc-steps-color` | |
| `--sc-duration` | Jump to latest's fade; nothing moves under Reduce motion |

In the chat, color carries three meanings at most: danger, the accent, and neutrals. Running work
brightens instead of taking a color. The charts add their series palette and tone words, always
with shapes, numbers, or words beside them (see Viz).

One prefix for both, such as `--dt-*`, is not done yet: the apps' own CSS reads `--s-*` in about
870 places, so renaming it would touch every app for no change on screen.

## Migrating from solid-chat-ui and @prompting-time/ui

`solid-ditto` 0.1.0 holds `solid-chat-ui` 0.3.0 and `@prompting-time/ui` 0.2.2. The CSS is the two
packages' CSS in the order apps imported them, so a page that imported both draws the same.

| Before | After |
| --- | --- |
| `import "@prompting-time/ui/styles.css"` and `import "solid-chat-ui/styles.css"` | `import "solid-ditto/styles.css"` |
| `import "solid-chat-ui/themes/prompting-time.css"` | `import "solid-ditto/themes/prompting-time.css"` |
| `import { … } from "@prompting-time/ui"` | `import { … } from "solid-ditto"` |
| `import { ChatView, Message, … } from "solid-chat-ui"` | `import { ChatView, Message, … } from "solid-ditto/chat"` |
| `import { CopyButton, Kbd, formatElapsed } from "solid-chat-ui"` | `import { CopyButton, Kbd, formatElapsed } from "solid-ditto"` |
| `"@prompting-time/ui": "0.2.2"`, `"solid-chat-ui": "0.3.0"` in `package.json` | `"solid-ditto": "0.1.0"` |
| Vitest `server.deps.inline: ["@prompting-time/ui", "solid-chat-ui"]` | `server.deps.inline: ["solid-ditto"]` |

Changes in behavior:

- **One `CopyButton`**, the core's: `<CopyButton content={…} label="…" iconOnly />`. From
  `solid-chat-ui`, rename `text` to `content`; the failure reads "Could not copy. Try again." instead
  of "Couldn't copy. Try again.", and the classes are `pt-copy` and `pt-button` / `pt-icon-button`
  instead of `sc-copy` and `sc-button` / `sc-icon-button`. From `@prompting-time/ui`, `label` is now
  optional (default "Copy"), `class` is new, and the status element is always there, empty until a
  copy (it was added at the first copy).
- `.sc-icon-button` and `.sc-copy-status` are gone; nothing in the chat draws them now.
- The `--s-*`, `--sc-*`, `pt-*`, and `sc-*` names are unchanged.
- `@pierre/diffs`, Zag.js, `unified`, and remark are npm dependencies now instead of bundled into
  `dist/index.js`, so the app's lockfile pins them, and `Diff`'s and `parsePatchFiles`'s types
  resolve without installing `@pierre/diffs` yourself.
