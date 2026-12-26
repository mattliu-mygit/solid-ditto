import { render } from "@solidjs/web";
import { createSignal, For, Show, untrack } from "solid-js";
import "../src/styles.css";
import "./core.css";
import {
  applyTheme,
  BulkProgress,
  Button,
  Checkbox,
  CommandPalette,
  ConfirmDialog,
  CopyButton,
  createFeedback,
  Diff,
  diffLineSelector,
  FeedbackLine,
  IconButton,
  ListRow,
  Markdown,
  Menu,
  NumberField,
  Select,
  SelectableList,
  StatusDot,
  Tabs,
  Textarea,
  TextField,
  parsePatchFiles,
  type DiffLineAnnotation,
  type DiffToken,
  type Status,
} from "../src";
import { Kbd } from "../src/Kbd";
import { drafts, helperPatch, lazyPatch, newFile, oldFile, type DraftComment } from "./core-fixtures";
import { ArrowLeftIcon, BotIcon, ChatIcon, EllipsisIcon, ExternalIcon, FilterIcon, PanelRightIcon, PullRequestIcon, SearchIcon } from "../src";

// The gallery shows every core component with invented data. `?dialog` opens the dialog at load,
// for screenshots; `?theme=dark` or `?theme=light` sets the theme, which Sigil's variables take from
// the root element. The chat components are on index.html.
const params = new URLSearchParams(location.search);
const theme = params.get("theme");
if (theme === "dark" || theme === "light") applyTheme(theme);

function Sidebar() {
  const [selected, setSelected] = createSignal("w101");
  const row = (id: string) => ({ selected: selected() === id, onClick: () => setSelected(id) });
  return (
    <aside class="gallery-sidebar" aria-label="All work">
      <div class="gallery-sidebar-toolbar">
        <h2>All work</h2>
        <IconButton label="Search" shortcut="Meta+K Control+K">
          <SearchIcon />
        </IconButton>
        <IconButton label="Filter">
          <FilterIcon />
        </IconButton>
      </div>
      {/* A heading that names the rows' status, such as Ready to approve, replaces their dots. */}
      <h3 class="gallery-group">Ready to approve</h3>
      <ul class="gallery-rows">
        <li>
          <ListRow icon={<PullRequestIcon />} title="separate the cache configuration" count={2} status="idle" meta="widgets#101 · approve once CI passes" {...row("w101")} />
        </li>
      </ul>
      <h3 class="gallery-group">acme/widgets</h3>
      <ul class="gallery-rows">
        <li>
          <ListRow icon={<ChatIcon />} title="Score threshold cleanup" status="attention" meta="Codex · waiting for your approval" {...row("chat1")} />
        </li>
        <li>
          <ListRow icon={<PullRequestIcon />} title="add the tags package with Tag and List types" status="error" meta="widgets#107 · review failed" {...row("w107")} />
        </li>
        <li>
          <ListRow icon={<ChatIcon />} title="Saved results for queries" status="running" meta="Claude · working" {...row("chat2")} />
        </li>
        <li>
          <ListRow icon={<PullRequestIcon />} title="move the score projection to domain" status="idle" meta="widgets#99 · approved" {...row("w99")} />
        </li>
      </ul>
      <h3 class="gallery-group gallery-group-foot">Background agents</h3>
      <ul class="gallery-rows">
        <li>
          <ListRow icon={<BotIcon />} title="Wooper" count="4 queued" status="idle" meta="running · next poll 3:45 PM" {...row("wooper")} />
        </li>
      </ul>
    </aside>
  );
}

function DraftThread(props: { annotation: () => DiffLineAnnotation<DraftComment> }) {
  const [included, setIncluded] = createSignal(true);
  const [editing, setEditing] = createSignal(false);
  // The draft starts from the comment's text and then keeps local edits.
  const [body, setBody] = createSignal(untrack(() => props.annotation().metadata.body));
  return (
    <section class="gallery-thread" aria-label={`Draft comment on line ${props.annotation().lineNumber}`}>
      <p class="gallery-thread-meta">
        Wooper · {props.annotation().metadata.label} · score_test.go:{props.annotation().lineNumber} · draft
      </p>
      <Show when={editing()} fallback={<p class="gallery-thread-body">{body()}</p>}>
        <textarea class="gallery-thread-editor" aria-label="Comment" rows={3} value={body()} onInput={(event) => setBody(event.currentTarget.value)} />
      </Show>
      <div class="gallery-thread-actions">
        <Checkbox label="Include in review" checked={included()} onChange={(event) => setIncluded(event.currentTarget.checked)} />
        <Button onClick={() => setEditing((on) => !on)}>{editing() ? "Done" : "Edit"}</Button>
        <Button shortcut="Meta+Enter Control+Enter">Ask about this</Button>
        <Button>Discard</Button>
      </div>
    </section>
  );
}

// Each color means one thing, always beside its words; running work gets a dot without color.
const NOTE = "The cache keeps entries for **18 minutes**. Set `CACHE_TTL` to change it:\n\n```go\nconst defaultTTL = 18 * time.Minute\n```";

const statuses: { status: Status; text: string }[] = [
  { status: "error", text: "Failed or blocked" },
  { status: "attention", text: "Waiting on you" },
  { status: "success", text: "Ready to approve" },
  { status: "running", text: "Working now, no color" },
  { status: "idle", text: "Anything else, no dot" },
];

// The status colors as text, on every surface Ditto draws: the gallery check runs axe on them.
const STATUS_SURFACES = ["background", "surface", "surface-elevated", "surface-sunken"];
const STATUS_WORDS: { status: Status; text: string }[] = [
  { status: "error", text: "Failed" },
  { status: "attention", text: "Waiting on you" },
  { status: "success", text: "Ready" },
];

function Gallery() {
  const [layout, setLayout] = createSignal<"split" | "unified">("split");
  const [dialogOpen, setDialogOpen] = createSignal(params.has("dialog"));
  const [lastAction, setLastAction] = createSignal("none yet");
  const [interval, setInterval] = createSignal("15");
  const [pollLimit, setPollLimit] = createSignal("3");
  const annotations: DiffLineAnnotation<DraftComment>[] = drafts.map((draft) => ({ side: "additions", lineNumber: draft.line, metadata: draft }));
  return (
    <div class="gallery">
      <Sidebar />
      <main class="gallery-main">
        <header class="gallery-header">
          <div>
            <h1>Ditto · core</h1>
            <p>
              Sigil's default preset with Katagami Text and Mono and a night palette for dark mode; every component reads the theme's variables. <a href="./core.html?theme=light">Light</a> · <a href="./core.html?theme=dark">Dark</a> · <a href="./index.html">Chat components</a>
            </p>
          </div>
          <div class="gallery-toolbar">
            <IconButton label="Open on GitHub">
              <ExternalIcon />
            </IconButton>
            <IconButton label="Show inspector">
              <PanelRightIcon />
            </IconButton>
            <Menu
              label="More actions"
              icon={<EllipsisIcon />}
              items={[
                { value: "rerun", label: "Re-run review" },
                { value: "skip", label: "Skip PR" },
                { value: "logs", label: "Open logs", disabled: true },
              ]}
              onSelect={(value) => setLastAction(value)}
            />
          </div>
        </header>
        <p class="gallery-note">Last menu action: {lastAction()}</p>

        <section class="gallery-section" aria-labelledby="type-heading">
          <h2 id="type-heading">Type</h2>
          <ul class="gallery-type">
            <li class="gallery-type-lg">Katagami Text 16px: chat and composer text, for reading at length.</li>
            <li class="gallery-type-sm">Katagami Text 14px: labels, buttons, fields, and sidebar titles.</li>
            <li class="gallery-type-code">Katagami Mono 13px: code, such as {"func (s *Store) Save(ctx context.Context) error"}</li>
            <li class="gallery-type-xs">Katagami Text 12px: a row's gray line, counts, and section names; the smallest size.</li>
          </ul>
        </section>

        <section class="gallery-section" aria-labelledby="buttons-heading">
          <h2 id="buttons-heading">Buttons</h2>
          <div class="gallery-row">
            <Button variant="primary" onClick={() => setDialogOpen(true)}>
              Submit review
            </Button>
            <Button>Retry now</Button>
            <Button>
              <ArrowLeftIcon /> Back to the list
            </Button>
            <Button>Poll now</Button>
            <Button disabled>Save</Button>
            <IconButton label="Search">
              <SearchIcon />
            </IconButton>
          </div>
        </section>

        <section class="gallery-section" aria-labelledby="form-heading">
          <h2 id="form-heading">Form controls</h2>
          <div class="gallery-form">
            <NumberField label="Poll every" unit="minutes" min={5} max={120} hint="5 to 120" value={interval()} onInput={(event) => setInterval(event.currentTarget.value)} />
            <NumberField
              label="Stop a poll after"
              unit="minutes"
              value={pollLimit()}
              onInput={(event) => setPollLimit(event.currentTarget.value)}
              error="Must be at least 5: a poll can take 2–3 minutes."
            />
            <Select
              label="Review agent"
              options={[
                { value: "devin", label: "Devin" },
                { value: "claude", label: "Claude" },
                { value: "codex", label: "Codex" },
              ]}
            />
            <TextField label="Review skills" value="multi-angle-review, code-shape-and-runtime-review" />
            <Checkbox label="When someone tags you in Slack or requests your review on GitHub" checked />
            <Checkbox label="Untagged team asks" />
          </div>
        </section>

        <GalleryTabs />

        <GalleryText />

        <section class="gallery-section" aria-labelledby="status-heading">
          <h2 id="status-heading">Status colors</h2>
          <ul class="gallery-statuses">
            <For each={statuses}>
              {(entry) => (
                <li>
                  <StatusDot status={entry.status} />
                  {entry.text}
                </li>
              )}
            </For>
          </ul>
          <p class="gallery-note">Each color as words, as a form's error or a failed step writes them, with its dot, on the background and each surface.</p>
          <div class="gallery-status-surfaces">
            <For each={STATUS_SURFACES}>
              {(surface) => (
                <ul class="gallery-statuses gallery-status-surface" data-surface={surface} aria-label={`Status words on the ${surface}`}>
                  <For each={STATUS_WORDS}>
                    {(entry) => (
                      <li>
                        <StatusDot status={entry.status} />
                        <span class="gallery-status-word" data-status={entry.status}>
                          {entry.text}
                        </span>
                      </li>
                    )}
                  </For>
                </ul>
              )}
            </For>
          </div>
        </section>

        <section class="gallery-section" aria-labelledby="diff-heading">
          <div class="gallery-diff-header">
            <h2 id="diff-heading">Diff</h2>
            <div class="gallery-segmented" role="group" aria-label="Diff layout">
              <Button aria-pressed={layout() === "split" ? "true" : "false"} onClick={() => setLayout("split")}>
                Split
              </Button>
              <Button aria-pressed={layout() === "unified" ? "true" : "false"} onClick={() => setLayout("unified")}>
                Unified
              </Button>
            </div>
          </div>
          <Diff
            oldFile={oldFile}
            newFile={newFile}
            layout={layout()}
            annotations={annotations}
            annotationKey={(annotation) => annotation.metadata.id}
            renderAnnotation={(annotation) => <DraftThread annotation={annotation} />}
          />
        </section>

        <DecoratedDiff layout={layout()} />
        <LazyDiffs />

        <GalleryBulk />
        <GalleryFeedback />
      </main>

      <ConfirmDialog
        open={dialogOpen()}
        title="Submit this review to GitHub?"
        confirmLabel="Submit review"
        onConfirm={() => {
          setLastAction("submitted");
          setDialogOpen(false);
        }}
        onCancel={() => setDialogOpen(false)}
      >
        <p>2 comments and an approval with the message "Pre-approving to unblock" post to acme/widgets#101 as one review.</p>
      </ConfirmDialog>
    </div>
  );
}


interface CleanupItem {
  id: string;
  path: string;
  gib: number;
  verdict: "Can be deleted" | "Check first";
}

const CLEANUP: CleanupItem[] = [
  { id: "target", path: "repos/widgets/target", gib: 150, verdict: "Can be deleted" },
  { id: "uv", path: ".cache/uv", gib: 20, verdict: "Can be deleted" },
  { id: "npm", path: ".npm/_cacache", gib: 4.2, verdict: "Can be deleted" },
  { id: "sessions", path: ".codex/sessions", gib: 6, verdict: "Check first" },
  { id: "worktree", path: "repos/widgets-old-branch", gib: 7.9, verdict: "Check first" },
];

/**
 * A selectable list over a filter, with the selection kept here so it survives the filter, and
 * BulkProgress in each of its states: running, stopping, without reported progress, and its summary.
 */
function GalleryBulk() {
  const [show, setShow] = createSignal<CleanupItem["verdict"]>("Can be deleted");
  const [selected, setSelected] = createSignal(new Set(["target", "sessions"]));
  const [pressed, setPressed] = createSignal(0);
  const [summary, setSummary] = createSignal(true);
  const gib = (value: number) => `${Number(value.toFixed(1))} GiB`;
  const total = () => gib(CLEANUP.filter((item) => selected().has(item.id)).reduce((sum, item) => sum + item.gib, 0));
  return (
    <section class="gallery-section" aria-labelledby="bulk-heading">
      <h2 id="bulk-heading">Selectable list and bulk progress</h2>
      <SelectableList
        label="Items to clean"
        items={CLEANUP.filter((item) => item.verdict === show())}
        itemId={(item) => item.id}
        selected={selected()}
        onSelectedChange={setSelected}
        total={total()}
        actionLabel={`Clean ${selected().size} ${selected().size === 1 ? "item" : "items"}`}
        onAction={() => setPressed((n) => n + 1)}
        toolbar={
          <Select
            label="Show"
            value={show()}
            onChange={(event) => setShow(event.currentTarget.value as CleanupItem["verdict"])}
            options={[
              { value: "Can be deleted", label: "Can be deleted" },
              { value: "Check first", label: "Check first" },
            ]}
          />
        }
      >
        {(item) => (
          <div class="gallery-cleanup-row">
            <code>{item.path}</code>
            <span>{gib(item.gib)}</span>
            <span>{item.verdict}</span>
          </div>
        )}
      </SelectableList>
      <p class="gallery-note">Clean pressed {pressed()} times. Shift-click a checkbox to set a range; switch Show and the checked rows stay checked.</p>
      <div class="gallery-bulk">
        <BulkProgress title="Cleaning 1 of 2" item="repos/widgets/target" value={61} max={150} detail="61 of 150 GiB freed" onStop={() => {}} />
        <BulkProgress title="Cleaning 2 of 2" item=".cache/uv" value={12} max={20} detail="12 of 20 GiB freed" onStop={() => {}} stopping />
        <BulkProgress title="Removing 1 of 1" item="docker volume pg-data" onStop={() => {}} />
        <Show when={summary()} fallback={<Button onClick={() => setSummary(true)}>Show the summary again</Button>}>
          <BulkProgress
            title="Cleaning 3 of 3"
            summary={
              <>
                2 deleted · 1 failed: permission denied on <code>…/target/debug</code>
              </>
            }
            onDismiss={() => setSummary(false)}
          />
        </Show>
      </div>
    </section>
  );
}

/**
 * FeedbackLine after an action's button: Rerun says it at once, adds "still working" after 10 s,
 * and ends with an Undo; Install fails with a reason of two lines; and the lines a page keeps itself.
 */
function GalleryFeedback() {
  const rerun = createFeedback();
  const install = createFeedback();
  const [undone, setUndone] = createSignal(0);
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  return (
    <section class="gallery-section" aria-labelledby="feedback-heading">
      <h2 id="feedback-heading">Feedback after an action</h2>
      <div class="gallery-feedback">
        <Button
          disabled={rerun.pending()}
          onClick={() =>
            void rerun.run("Rerunning 4 runs…", async () => {
              await wait(1500);
              rerun.progress("Rerunning 4 runs… 2 of 4 started");
              await wait(1500);
              return { text: "Reran 4 runs.", follow: { label: "Undo", run: () => setUndone((n) => n + 1) } };
            })
          }
        >
          Rerun 4 runs
        </Button>
        <FeedbackLine line={rerun.line()} onDismiss={rerun.clear} />
        <Show when={undone()}>
          <p class="gallery-note">Undo pressed {undone()} times.</p>
        </Show>
        <Button
          disabled={install.pending()}
          onClick={() =>
            void install.run("Installing the winning skill…", async () => {
              await wait(800);
              throw new Error("skill-install: the experiment has no winner yet\nrun experiment-status to see where it stands");
            })
          }
        >
          Install the winner
        </Button>
        <FeedbackLine line={install.line()} onDismiss={install.clear} />
        <FeedbackLine line={{ pending: "Removing 82 reviews… 32 of 82 done", slow: true }} />
        <FeedbackLine line={{ text: "Parked 2 reviews.", follow: { label: "Undo", run: () => {} } }} held />
        <FeedbackLine line={{ text: "Moved 3 reviews.", failed: "acme/widgets#7: the pull request is closed" }} />
      </div>
    </section>
  );
}

/** A growing text box, Markdown, a copy button, and a command palette that opens from a button. */
function GalleryText() {
  const [note, setNote] = createSignal(NOTE);
  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [picked, setPicked] = createSignal("nothing yet");
  return (
    <section class="gallery-section" aria-labelledby="text-heading">
      <h2 id="text-heading">Text, Markdown, copy, and the command palette</h2>
      <Textarea label="Review note" grow value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
      <Markdown content={note()} />
      <div class="gallery-row">
        <CopyButton content={note()} label="Copy note" />
        <CopyButton content={note()} label="Copy note as Markdown" iconOnly />
        <Button onClick={() => setPaletteOpen(true)}>
          Open command palette <Kbd>⌘K</Kbd>
        </Button>
      </div>
      <p class="gallery-note">Palette pick: {picked()}</p>
      <CommandPalette
        open={paletteOpen()}
        label="Go to"
        placeholder="Search work and commands"
        groups={[
          { heading: "Work", items: [{ id: "w101", label: "separate the cache configuration", detail: "widgets#101" }, { id: "chat1", label: "Score threshold cleanup", detail: "Codex" }] },
          { heading: "Commands", items: [{ id: "theme", label: "Switch theme" }, { id: "logs", label: "Open logs", disabled: true }] },
        ]}
        onClose={() => setPaletteOpen(false)}
        onSelect={(id) => {
          setPicked(id);
          setPaletteOpen(false);
        }}
      />
    </section>
  );
}

/** Tabs over one panel, and a menu that opens from a text button, as a review's versions do. */
function GalleryTabs() {
  const [tab, setTab] = createSignal("runs");
  const [version, setVersion] = createSignal("2");
  return (
    <section class="gallery-section" aria-labelledby="tabs-heading">
      <h2 id="tabs-heading">Tabs and a text menu</h2>
      <Tabs
        label="Wooper"
        tabs={[{ value: "runs", label: "Runs" }, { value: "logs", label: "Logs" }, { value: "settings", label: "Settings" }]}
        value={tab()}
        onChange={setTab}
      >
        <p class="gallery-note">The {tab()} panel.</p>
      </Tabs>
      <Menu
        label="Reviews of this pull request"
        text={`Review ${version()} · ${version() === "2" ? "dc0c0bf · 3:12 PM" : "a1b2c3d · Nov 24"}`}
        items={[
          { value: "2", label: "Review 2 · dc0c0bf · 3:12 PM", type: "radio", checked: version() === "2" },
          { value: "1", label: "Review 1 · a1b2c3d · Nov 24", type: "radio", checked: version() === "1" },
        ]}
        onSelect={setVersion}
      />
    </section>
  );
}

/** Diff's folds, css, highlights, and token clicks: the imports fold to one line, and a click on `cacheKey` underlines it where the file names it. */
function DecoratedDiff(props: { layout: "split" | "unified" }) {
  const [file] = parsePatchFiles(helperPatch).flatMap((parsed) => parsed.files);
  const [folded, setFolded] = createSignal(true);
  const [picked, setPicked] = createSignal(false);
  // Where the patch names cacheKey: its definition on line 6 and its calls on lines 11 and 12.
  const names = [
    { name: "gallery-picked", line: 6, start: 9, end: 17 },
    { name: "gallery-picked", line: 11, start: 6, end: 14 },
    { name: "gallery-picked", line: 12, start: 42, end: 50 },
  ];
  const css = () =>
    [
      "::highlight(gallery-picked){text-decoration:underline 2px var(--s-info);text-underline-offset:3px}",
      ...(picked() ? [6, 7, 8].map((line) => `${diffLineSelector(line, { part: "number" })}{box-shadow:inset -3px 0 0 var(--s-info)}`) : []),
    ].join("\n");
  return (
    <section class="gallery-section" aria-labelledby="decorated-heading">
      <h2 id="decorated-heading">Diff with folds, a mark, and highlights</h2>
      <p class="gallery-note">Click the imports' first line to {folded() ? "unfold" : "fold"} them; click cacheKey to {picked() ? "clear" : "underline"} it.</p>
      <Diff
        file={file!}
        layout={props.layout}
        folds={{ ranges: [{ start: 1, end: 4, label: folded() ? "▸ 3 more lines · Imports" : "▾ Fold", open: !folded() }], onClick: () => setFolded((now) => !now) }}
        highlights={picked() ? names : []}
        marks={{ ranges: [{ id: "load", start: 10, end: 12, label: "1" }] }}
        onTokenClick={(token: DiffToken) => {
          if (token.text.includes("cacheKey")) setPicked((now) => !now);
        }}
        css={css()}
      />
    </section>
  );
}

/** Diff's `lazy`: 24 files in a scroller, each drawn once it comes within 300 pixels of the view, an empty placeholder until then. */
function LazyDiffs() {
  const files = parsePatchFiles(lazyPatch()).flatMap((parsed) => parsed.files);
  const [drawn, setDrawn] = createSignal(0);
  return (
    <section class="gallery-section" aria-labelledby="lazy-heading">
      <h2 id="lazy-heading">Lazy Diffs</h2>
      <p class="gallery-note" aria-live="polite">
        {drawn()} of {files.length} files drawn; scroll the list to draw more.
      </p>
      <div class="gallery-lazy-scroller" tabindex={0} role="region" aria-label="Changed files">
        <For each={files}>
          {(file) => (
            <article>
              <h3>{file.name}</h3>
              <Diff file={file} layout="unified" lazy={{ margin: 300 }} onDraw={() => setDrawn((count) => count + 1)} />
            </article>
          )}
        </For>
      </div>
    </section>
  );
}

render(() => <Gallery />, document.getElementById("root")!);
