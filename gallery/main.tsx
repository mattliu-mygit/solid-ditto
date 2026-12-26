import { render, type JSX } from "@solidjs/web";
import { createSignal, For, onSettled, Show, untrack, type Accessor } from "solid-js";
import {
  AgentChat,
  AgentPicker,
  ApprovalCard,
  ChatHistory,
  Composer,
  ComposerChip,
  CONTEXT_BUDGETS,
  ContextRing,
  EmptyState,
  ErrorNotice,
  Message,
  NewChatButton,
  Queue,
  Quote,
  SplitPane,
  StatusLine,
  Step,
  Steps,
  StreamingText,
  Suggestions,
  Thread,
  type AgentChatActions,
  type AgentChoice,
  type ChatItem,
  type ChatState,
  type AgentChoices,
  type QueueItem,
  type StepTone,
} from "../src/chat";
import { CopyButton, Markdown, PlusIcon, ShieldIcon } from "../src";
import { ChatView } from "../src/chat/ChatView";
import { Kbd } from "../src/Kbd";
import "../src/styles.css";
import "./gallery.css";
import { AGENT_STATES, ANSWER, CHAT_SUMMARIES, CODEX_STREAM, IDLE_CONTEXT, PICKER_AIS, PICKER_CHOICES, QUOTE, SIDE_PANE_STATES, STREAM, TOOL_STEPS } from "./fixtures";

function Section(props: { title: string; children: JSX.Element }) {
  return (
    <section class="g-section">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  );
}

/** A whole conversation: an answered question, a running follow-up streaming steps and text, a queue, and the composer. */
function Chat() {
  const started = Date.now() - 4_000;
  const [shown, setShown] = createSignal(2);
  const [chars, setChars] = createSignal(40);
  const [draft, setDraft] = createSignal("");
  const [running, setRunning] = createSignal(true);
  const [queue, setQueue] = createSignal<QueueItem[]>([{ id: 1, text: "Does anything read the TTL before init runs, such as a test helper?" }]);
  const [editing, setEditing] = createSignal<QueueItem["id"] | null>(null);
  let next = 2;
  onSettled(() => {
    const timer = setInterval(() => {
      if (!running()) return;
      setShown((n) => Math.min(n + 1, TOOL_STEPS.length));
      setChars((n) => (n >= STREAM.length ? 40 : n + 24));
    }, 900);
    return () => clearInterval(timer);
  });
  const queueOrSend = () => {
    const text = draft().trim();
    if (!text) return;
    setQueue((all) => [...all, { id: next++, text }]);
    setDraft("");
  };
  return (
    <div class="g-chat">
      <Thread label="Conversation" roveHeaderActions>
        <Message role="user" context={<Quote source="Selected in internal/cacheconfig/config.go:18">{QUOTE}</Quote>} headerActions={<CopyButton content="Why does the TTL default to 18 minutes here?" label="Copy your question" iconOnly />}>
          <p class="sc-plain">Why does the TTL default to 18 minutes here?</p>
        </Message>
        <Message
          role="assistant"
          meta="AI: Claude Code"
          headerActions={<CopyButton content={ANSWER} label="Copy message" iconOnly />}
          actions={<button type="button" class="sc-button">Add as draft comment on config.go:18</button>}
        >
          <Markdown content={ANSWER} />
        </Message>
        <Message role="user" headerActions={<CopyButton content={"And who reads it?\nList the callers."} label="Copy your follow-up" iconOnly />}>
          <p class="sc-plain">{"And who reads it?\nList the callers."}</p>
        </Message>
        <Steps label="What the agent did so far">
          <For each={TOOL_STEPS.slice(0, shown())}>{(step) => <Step title={step} />}</For>
        </Steps>
        <Show when={running()} fallback={<p class="sc-plain" style={{ color: "var(--s-text-muted)" }}>Stopped before the answer finished.</p>}>
          <StreamingText>
            <Markdown content={STREAM.slice(0, chars())} />
          </StreamingText>
          <StatusLine label="Asking…" since={started} slowAfter={10_000} elapsed>
            <button type="button" class="sc-button" onClick={() => setRunning(false)}>
              Stop <Kbd>Esc</Kbd>
            </button>
          </StatusLine>
        </Show>
        <Show when={queue().length > 0}>
          <Queue
            items={queue()}
            paused={running() ? undefined : {}}
            onResume={() => setRunning(true)}
            onClear={() => setQueue([])}
            onSendNow={(id) => setQueue((all) => all.filter((item) => item.id !== id))}
            onRemove={(id) => setQueue((all) => all.filter((item) => item.id !== id))}
            editing={editing()}
            onEdit={setEditing}
            onSaveEdit={(id, text) => {
              setQueue((all) => all.map((item) => (item.id === id ? { ...item, text } : item)));
              setEditing(null);
            }}
            onCancelEdit={() => setEditing(null)}
          />
        </Show>
      </Thread>
      <Composer
        value={draft()}
        onInput={setDraft}
        onSubmit={queueOrSend}
        label="Ask about this PR"
        fieldLabel="Question"
        placeholder="Ask a follow-up"
        sendKey="mod-enter"
        submitLabel={running() ? "Queue" : "Ask"}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" && !draft() && queue().length) {
            event.preventDefault();
            setEditing(queue().at(-1)!.id);
          } else if (event.key === "Escape" && running()) {
            // This demo's Stop sits in the working line, so the app wires Esc to it itself.
            event.preventDefault();
            setRunning(false);
          }
        }}
      />
    </div>
  );
}

/** One conversation item of the Codex demo, as an app keeps it. */
type CodexItem = { id: string; kind: "user" | "agent" | "tool" | "permission"; text: string; status?: string; tone?: StepTone };

/**
 * ChatView, which AgentChat draws through and Ditto doesn't export, while Codex works: a streaming
 * answer, a tool step, a permission request with a button to it in the working line, a queue, and a
 * composer where Enter steers, ⌘↵ queues, and Esc stops; check:gallery runs these keys.
 * The demo keeps every item and handler, as an app does.
 */
function CodexChat(props: { mode: "light" | "dark" }) {
  const started = Date.now() - 12_000;
  const [chars, setChars] = createSignal(60);
  const [running, setRunning] = createSignal(true);
  const [answered, setAnswered] = createSignal<string | null>(null);
  const [sent, setSent] = createSignal<CodexItem[]>([]);
  const [draft, setDraft] = createSignal("Also check the timeout");
  const [queue, setQueue] = createSignal<QueueItem<string>[]>([{ id: "q1", text: "Then summarize what changed in upload.ts" }]);
  const [editing, setEditing] = createSignal<string | null>(null);
  let next = 2;
  onSettled(() => {
    const timer = setInterval(() => {
      if (running()) setChars((n) => (n >= CODEX_STREAM.length ? 60 : n + 24));
    }, 900);
    return () => clearInterval(timer);
  });
  // New copies on each change; the keyed For keeps each element by id and updates the text in place.
  const items = (): CodexItem[] => [
    { id: "u1", kind: "user", text: "Why do upload retries stop after one attempt?" },
    { id: "t1", kind: "tool", text: "rg -n maxAttempts src/", status: "Succeeded", tone: "done" },
    { id: "p1", kind: "permission", text: "Run pnpm test --filter upload" },
    { id: "a1", kind: "agent", text: CODEX_STREAM.slice(0, chars()) },
    ...sent(),
  ];
  const approvalId = () => `${props.mode}-codex-approval`;
  const say = (text: string) => setSent((all) => [...all, { id: `s${next++}`, kind: "user", text }]);
  const takeDraft = () => {
    const text = draft().trim();
    setDraft("");
    return text;
  };
  const jump = () => {
    const card = document.getElementById(approvalId());
    card?.scrollIntoView({ block: "center" });
    card?.querySelector("button")?.focus({ preventScroll: true });
  };
  const entry = (item: Accessor<CodexItem>) => {
    // An item's kind never changes, so it is read once.
    const kind = untrack(() => item().kind);
    if (kind === "user")
      return (
        <Message role="user">
          <p class="sc-plain">{item().text}</p>
        </Message>
      );
    if (kind === "tool")
      return (
        <Steps label="Codex step">
          <Step title={item().text} mono status={item().status} tone={item().tone} />
        </Steps>
      );
    if (kind === "permission")
      return (
        <ApprovalCard
          id={approvalId()}
          title={item().text}
          headingLevel={3}
          source="Codex"
          scope="Workspace write"
          actions={
            <>
              <button type="button" class="sc-button" disabled={!!answered()} onClick={() => setAnswered("Denied.")}>Deny pnpm test</button>
              <button type="button" class="sc-button" data-variant="primary" disabled={!!answered()} onClick={() => setAnswered("Allowed.")}>Allow pnpm test</button>
            </>
          }
          status={answered() ?? undefined}
        >
          <code>pnpm test --filter upload</code>
        </ApprovalCard>
      );
    return (
      <Message role="assistant" author="Codex">
        <StreamingText streaming={item().id === "a1" && running()}>
          <Markdown content={item().text} />
        </StreamingText>
      </Message>
    );
  };
  return (
    <div class="g-chat-view">
      <ChatView
        thread={{ label: "Codex conversation" }}
        status={{
          label: running() ? (answered() ? "Codex is working…" : "Codex is waiting for you") : null,
          since: started,
          elapsed: true,
          attention: running() && !answered() ? { text: "1 approval waiting", onJump: jump } : null,
        }}
        queue={{
          items: queue(),
          label: "Queued for Codex",
          onSendNow: (id) => {
            say(queue().find((item) => item.id === id)?.text ?? "");
            setQueue((all) => all.filter((item) => item.id !== id));
          },
          onRemove: (id) => setQueue((all) => all.filter((item) => item.id !== id)),
          editing: editing(),
          onEdit: setEditing,
          onSaveEdit: (id, text) => {
            setQueue((all) => all.map((item) => (item.id === id ? { ...item, text } : item)));
            setEditing(null);
          },
          onCancelEdit: () => setEditing(null),
        }}
        value={draft()}
        onInput={setDraft}
        onSubmit={() => {
          say(takeDraft());
          setRunning(true);
        }}
        running={running()}
        onSteer={() => say(takeDraft())}
        onQueue={() => {
          const text = takeDraft();
          setQueue((all) => [...all, { id: `q${next++}`, text }]);
        }}
        onStop={running() ? () => setRunning(false) : undefined}
        label="Message Codex"
        fieldLabel="Message to Codex"
        placeholder={running() ? "Steer Codex, or queue a message" : "Ask Codex"}
      >
        <For each={items()} keyed={(item) => item.id}>
          {entry}
        </For>
      </ChatView>
    </div>
  );
}

/**
 * AgentChat over one fixed state per entry. Its actions don't change the state, as a plugin's
 * would once it read the chat again; each writes the call it got under the chat.
 */
function AgentChats() {
  return (
    <For each={AGENT_STATES}>
      {(entry) => {
        const [called, setCalled] = createSignal("");
        const log =
          (name: string) =>
          (...args: unknown[]) =>
            setCalled(`${name}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`);
        const actions: AgentChatActions = {
          send: log("send"),
          steer: log("steer"),
          stop: log("stop"),
          answer: log("answer"),
          queueEdit: log("queueEdit"),
          queueRemove: log("queueRemove"),
          queueResume: log("queueResume"),
        };
        return (
          <Section title={`AgentChat: ${entry.title}`}>
            <div class={entry.state.format === 1 ? "g-agent" : undefined} data-agent-chat={entry.name}>
              <AgentChat
                state={entry.state}
                actions={actions}
                renderText={(text) => <Markdown content={text()} />}
                renderProposal={
                  entry.slot
                    ? (item) => (
                        <ApprovalCard
                          title={item().title}
                          source="Suggested"
                          headingLevel={3}
                          actions={
                            <button type="button" class="sc-button" data-variant="primary" onClick={() => setCalled(`the page's ${item().target} button`)}>
                              Add to selection
                            </button>
                          }
                        >
                          <p class="sc-plain">{item().body}</p>
                        </ApprovalCard>
                      )
                    : undefined
                }
                headingLevel={3}
                label={entry.name}
                queueLabel={`Queued in ${entry.name.toLowerCase()}`}
              />
            </div>
            <p class="g-note" role="status">
              {called() ? `Called ${called()}` : ""}
            </p>
          </Section>
        );
      }}
    </For>
  );
}

/** A long chat's 400 invented items, oldest first: a question and a short Markdown answer per turn. */
const LONG_CHAT: ChatItem[] = Array.from({ length: 200 }, (_, turn) => [
  { kind: "user", id: `lu${turn + 1}`, text: `Question ${turn + 1}: which setting does step ${turn + 1} read?`, at: Date.UTC(2026, 0, 5, 9, turn) } as ChatItem,
  { kind: "assistant", id: `la${turn + 1}`, text: `Answer ${turn + 1}: it reads \`limit_${turn + 1}\`${turn % 3 === 0 ? ", which the config sets.\n\n- one default\n- one override" : "."}`, streaming: false } as ChatItem,
]).flat();

/**
 * AgentChat over a long chat, as a page that reads only the newest items of one does: the page holds
 * the newest 120 of LONG_CHAT's 400 and reads 120 older ones, after a moment, each time AgentChat asks.
 * AgentChat draws the newest 80 rows, then older ones as the reader scrolls up.
 */
function LongAgentChat() {
  const [from, setFrom] = createSignal(LONG_CHAT.length - 120);
  const state = (): ChatState => ({ format: 1, id: "long", status: "idle", items: LONG_CHAT.slice(from()), queue: [], queue_held: false, context: null });
  const actions: AgentChatActions = { send() {}, steer() {}, stop() {}, answer() {}, queueEdit() {}, queueRemove() {}, queueResume() {} };
  return (
    <Section title="AgentChat: a long chat, its newest rows first, older ones as you scroll up">
      <div class="g-agent" data-agent-chat="Long chat">
        <AgentChat
          state={state()}
          actions={actions}
          renderText={(text) => <Markdown content={text()} />}
          label="Long chat"
          hasOlder={from() > 0}
          onLoadOlder={() => new Promise<void>((resolve) => setTimeout(() => (setFrom((at) => Math.max(0, at - 120)), resolve()), 300))}
        />
      </div>
    </Section>
  );
}

/** The permission levels the side-panel chat's chip offers, as Trubbish has them, with what each lets the agent do. */
const PERMISSIONS = [
  { value: "auto", label: "Auto", description: "Runs what its mode judges safe without asking; never deletes outside Trubbish's tools" },
  { value: "ask", label: "Ask", description: "Asks before anything but reads" },
];

/** A two-level product's permissions, as a research agent's chat might offer them. */
const FULL_OR_ASK = [
  { value: "full", label: "Full", description: "Runs any command in its workspace without asking" },
  { value: "ask", label: "Ask", description: "Asks before each command that writes" },
];

/** A level whose words outgrow a 320-pixel composer's row, as Wooper's chip has them for a review in a sandbox. */
const SANDBOX_PERMISSIONS = [
  { value: "full", label: "Full, in the review's sandbox", description: "Runs any command in the review's sandbox without asking" },
  { value: "ask", label: "Ask", description: "Asks before each command that writes" },
];

/** ComposerChip menus: each level with what it lets the agent do, the one in effect checked and on the chip. */
function ChipMenus() {
  const [trubbish, setTrubbish] = createSignal("auto");
  const [full, setFull] = createSignal("full");
  return (
    <Section title="ComposerChip menus: a level and what it lets the agent do, and a fixed level">
      <div class="g-card g-chip-row">
        <ComposerChip icon={<ShieldIcon />} label={`Permissions: ${trubbish() === "auto" ? "Auto" : "Ask"}`} items={PERMISSIONS} value={trubbish()} onSelect={setTrubbish} />
        <ComposerChip icon={<ShieldIcon />} label={`Permissions: ${full() === "full" ? "Full" : "Ask"}`} items={FULL_OR_ASK} value={full()} onSelect={setFull} />
        {/* A level the user can't change here: words with the tooltip, no button. */}
        <ComposerChip icon={<ShieldIcon />} label="Permissions: Auto" title="Auto: the agent runs what its mode judges safe, and asks about the rest">
          Auto
        </ComposerChip>
      </div>
    </Section>
  );
}

/**
 * AgentChat as a side panel's agent chat, 320 pixels wide: a header with the title, ChatHistory, and
 * NewChatButton; the composer's box with ComposerChips on its left (＋, and the permission level,
 * whose menu offers Auto and Ask), and on its right the ContextRing AgentChat draws from the chat's
 * context, whose popover offers the "Compacts at" sizes, then the compact AgentPicker's model beside
 * the send button, Stop while a turn runs. The history's "Load more" adds an older page after
 * a moment.
 */
function SidePanes() {
  return (
    <For each={SIDE_PANE_STATES}>
      {(entry) => (
        <Section title={`Side-panel chat at 320 pixels, ${entry.title}`}>
          <SidePane entry={entry} />
        </Section>
      )}
    </For>
  );
}

/** One side-panel chat, as SidePanes draws it, and the note that says what it called. */
function SidePane(props: { entry: (typeof SIDE_PANE_STATES)[number] }) {
  const entry = untrack(() => props.entry);
  const [called, setCalled] = createSignal("");
  const [choice, setChoice] = createSignal<AgentChoice>({ ai: "devin", model: "claude-opus-5-5-medium-fast" });
  const [chats, setChats] = createSignal(CHAT_SUMMARIES[0]!);
  const [loading, setLoading] = createSignal(false);
  const [current, setCurrent] = createSignal("h1");
  const levels = entry.longChip ? SANDBOX_PERMISSIONS : PERMISSIONS;
  const [permission, setPermission] = createSignal(levels[0]!.value);
  const log =
    (name: string) =>
    (...args: unknown[]) =>
      setCalled(`${name}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`);
  const actions: AgentChatActions = {
    send: log("send"),
    steer: log("steer"),
    stop: log("stop"),
    answer: log("answer"),
    queueEdit: log("queueEdit"),
    queueRemove: log("queueRemove"),
    queueResume: log("queueResume"),
  };
  const more = () => {
    setLoading(true);
    setTimeout(() => {
      setChats((all) => [...all, ...CHAT_SUMMARIES[1]!]);
      setLoading(false);
    }, 800);
  };
  return (
    <>
      <div class="g-side-pane" data-side-pane={entry.name}>
        <AgentChat
          state={entry.state}
          actions={actions}
          renderText={(text) => <Markdown content={text()} />}
          headingLevel={4}
          label={`Message Trubbish, ${entry.name}`}
          queueLabel={`Queued for Trubbish, ${entry.name}`}
          placeholder="Ask about your disk or memory…"
          header={
            <>
              <h3>Ask Trubbish</h3>
              <ChatHistory
                chats={chats()}
                current={current()}
                ais={PICKER_AIS}
                loading={loading()}
                onOpen={(id) => {
                  setCurrent(id);
                  setCalled(`onOpen("${id}")`);
                }}
                onMore={chats().length < CHAT_SUMMARIES.flat().length ? more : undefined}
              />
              <NewChatButton onClick={() => setCalled("New chat")} />
            </>
          }
          composerToolbar={
            <>
              <ComposerChip icon={<PlusIcon />} label="Add context" onClick={() => setCalled("Add context")} />
              <ComposerChip
                icon={<ShieldIcon />}
                label={`Permissions: ${levels.find((level) => level.value === permission())!.label}`}
                items={levels}
                value={permission()}
                onSelect={(next) => {
                  setPermission(next);
                  setCalled(`permission ${next}`);
                }}
              />
            </>
          }
          contextBudgets={CONTEXT_BUDGETS[choice().ai]}
          contextBudget={choice().context_budget}
          contextDefaultBudget={500_000}
          onContextBudget={(size) => {
            const { context_budget: _, ...rest } = choice();
            const next = size === undefined ? rest : { ...rest, context_budget: size };
            setChoice(next);
            setCalled(`onChoose(${JSON.stringify(next)})`);
          }}
          composerToolbarEnd={
            <AgentPicker
              variant="compact"
              ais={PICKER_AIS}
              choice={choice()}
              choices={PICKER_CHOICES[choice().ai]}
              onChoose={(next) => {
                setChoice(next);
                setCalled(`onChoose(${JSON.stringify(next)})`);
              }}
              onNewChat={(ai) => {
                setChoice({ ai });
                setCalled(`onNewChat("${ai}")`);
              }}
              onRefresh={() => setCalled("onRefresh()")}
            />
          }
        />
      </div>
      <p class="g-note" role="status">
        {called() ? `Called ${called()}` : ""}
      </p>
    </>
  );
}

/**
 * A page that draws its own Composer, as Prompting Time does, rather than AgentChat: ContextRing in
 * toolbarEnd before the compact AgentPicker, as AgentChat draws them, with a long permission chip on
 * the left, in a 320-pixel pane. check:gallery narrows it to 240 pixels too.
 */
function ComposerRing() {
  const [called, setCalled] = createSignal("");
  const [draft, setDraft] = createSignal("");
  const [choice, setChoice] = createSignal<AgentChoice>({ ai: "devin", model: "claude-opus-5-5-medium-fast" });
  const [permission, setPermission] = createSignal(SANDBOX_PERMISSIONS[0]!.value);
  return (
    <Section title="A page's own Composer at 320 pixels: ContextRing before the compact picker in toolbarEnd, beside a long chip">
      <div class="g-side-pane g-composer-ring" data-side-pane="composer-ring">
        <Composer
          value={draft()}
          onInput={setDraft}
          onSubmit={() => setCalled(`onSubmit(${JSON.stringify(draft())})`)}
          label="Message Prompting Time's agent"
          placeholder="Ask the agent…"
          toolbar={
            <ComposerChip
              icon={<ShieldIcon />}
              label={`Permissions: ${SANDBOX_PERMISSIONS.find((level) => level.value === permission())!.label}`}
              items={SANDBOX_PERMISSIONS}
              value={permission()}
              onSelect={setPermission}
            />
          }
          toolbarEnd={
            <>
              <ContextRing
                context={IDLE_CONTEXT}
                budgets={CONTEXT_BUDGETS[choice().ai]}
                budget={choice().context_budget}
                onBudget={(size) => {
                  const { context_budget: _, ...rest } = choice();
                  setChoice(size === undefined ? rest : { ...rest, context_budget: size });
                  setCalled(`onBudget(${size})`);
                }}
              />
              <AgentPicker
                variant="compact"
                ais={PICKER_AIS}
                choice={choice()}
                choices={PICKER_CHOICES[choice().ai]}
                onChoose={(next) => {
                  setChoice(next);
                  setCalled(`onChoose(${JSON.stringify(next)})`);
                }}
                onRefresh={() => setCalled("onRefresh()")}
              />
            </>
          }
        />
      </div>
      <p class="g-note" role="status">
        {called() ? `Called ${called()}` : ""}
      </p>
    </Section>
  );
}

const PICKERS: { title: string; choice: AgentChoice; loaded: boolean }[] = [
  { title: "Devin, in a 490-pixel chat pane", choice: { ai: "devin", model: "claude-opus-5-5-medium" }, loaded: true },
  { title: "Claude Code, its list stale", choice: { ai: "claude", model: "opus", effort: "medium" }, loaded: true },
  { title: "Codex, before its models load; once they do, each is unavailable, as on a Mac whose shared app server runs its own model", choice: { ai: "codex", model: "gpt-6-sol", effort: "high" }, loaded: false },
];

/** Why a Codex model can't be chosen, as Prompting Time says on a Mac. */
const CODEX_MODEL_FIXED = "Codex's shared app server runs its own model, so a chosen one would be ignored";

/**
 * AgentPicker in a chat pane's header, as a chat-only plugin draws it. Choosing changes the choice
 * at once; a new AI or a refresh loads its models after a moment, as eevee-chat would.
 */
function AgentPickers() {
  return (
    <For each={PICKERS}>
      {(entry) => {
        const [choice, setChoice] = createSignal(entry.choice);
        const [choices, setChoices] = createSignal<AgentChoices | undefined>(entry.loaded ? PICKER_CHOICES[entry.choice.ai] : undefined);
        const [loading, setLoading] = createSignal(!entry.loaded);
        const [called, setCalled] = createSignal("");
        const load = (ai: string) => {
          setLoading(true);
          setTimeout(() => {
            setChoices({ ...PICKER_CHOICES[ai], stale: false });
            setLoading(false);
          }, 1200);
        };
        return (
          <Section title={`AgentPicker: ${entry.title}`}>
            <div class="g-picker-pane">
              <div class="g-picker-head">
                <h3>Ask Trubbish</h3>
                <button type="button" class="sc-button">
                  New chat
                </button>
              </div>
              <AgentPicker
                ais={PICKER_AIS}
                choice={choice()}
                choices={choices()}
                loading={loading()}
                modelUnavailable={() => (entry.choice.ai === "codex" && choice().ai === "codex" ? CODEX_MODEL_FIXED : undefined)}
                onChoose={(next) => {
                  setChoice(next);
                  setCalled(`onChoose(${JSON.stringify(next)})`);
                }}
                onNewChat={(ai) => {
                  setChoice({ ai });
                  setChoices(undefined);
                  setCalled(`onNewChat("${ai}")`);
                  load(ai);
                }}
                onRefresh={() => {
                  setCalled("onRefresh()");
                  load(choice().ai);
                }}
              />
            </div>
            <p class="g-note" role="status">
              {called() ? `Called ${called()}` : ""}
            </p>
          </Section>
        );
      }}
    </For>
  );
}

/** The ways the routing picker's Auto can route, as Prompting Time names them. */
const PROFILES = [
  { value: "bestFit", label: "Best fit", description: "The AI that suits the task best" },
  { value: "balanced", label: "Balanced", description: "Weighs fit against what a turn costs" },
  { value: "usageBalance", label: "Usage balance", description: "Spreads turns across your subscriptions" },
];
/** The product's own efforts, before the model's: one it picks each turn, and the CLI's own. */
const PRODUCT_EFFORTS = [
  { value: "auto", label: "Auto", description: "Picks the effort for each turn" },
  { value: "default", label: "Provider default", description: "The effort the CLI is set to" },
];
/** The AIs a routing product runs, Codex unable to here. */
const ROUTED_AIS = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex", disabled: true, description: "Not signed in: run codex login" },
  { id: "devin", label: "Devin" },
] as const;

/**
 * AgentPicker for a product that routes each turn between AIs, as Prompting Time draws it: Auto
 * first, chosen, routing by Best fit, with Balanced and Usage balance under "Routes by"; the
 * product's Auto and Provider default before each effort list; Codex disabled with why; and
 * choosing an AI switches it from the next turn rather than starting a new chat. The row and the
 * compact variant share the choice.
 */
function RoutingPicker() {
  const [auto, setAuto] = createSignal(true);
  const [profile, setProfile] = createSignal("bestFit");
  const [choice, setChoice] = createSignal<AgentChoice>({ ai: "claude", model: "opus", effort: "auto" });
  const [called, setCalled] = createSignal("");
  const props = () => ({
    ais: ROUTED_AIS,
    choice: choice(),
    // Listed just now, so the face says nothing of updating.
    choices: { ...PICKER_CHOICES[choice().ai]!, stale: false },
    extraEfforts: PRODUCT_EFFORTS,
    auto: {
      label: `Auto · ${PROFILES.find((p) => p.value === profile())?.label}`,
      description: "Picks the AI for each turn",
      chosen: auto(),
      detail: "Last turn: Auto ran Claude Code at High effort",
      efforts: ["low", "medium", "high"],
      profiles: PROFILES,
      profile: profile(),
      onChoose: () => {
        setAuto(true);
        setCalled("auto.onChoose()");
      },
      onProfile: (value: string) => {
        setProfile(value);
        setCalled(`auto.onProfile("${value}")`);
      },
    },
    onChoose: (next: AgentChoice) => {
      setChoice(next);
      setCalled(`onChoose(${JSON.stringify(next)})`);
    },
    // The product's own effort stays with the new AI; a model's effort goes with its model.
    onSwitchAi: (ai: AgentChoice["ai"]) => {
      const effort = PRODUCT_EFFORTS.some((e) => e.value === choice().effort) ? choice().effort : undefined;
      setAuto(false);
      setChoice(effort ? { ai, effort } : { ai });
      setCalled(`onSwitchAi("${ai}")`);
    },
    onRefresh: () => setCalled("onRefresh()"),
  });
  return (
    <Section title="AgentPicker with Auto, for a product that routes each turn between AIs: Routes by, the product's own efforts, an AI that can't run, and switching AI from the next turn">
      <div class="g-picker-pane" data-routing-picker>
        <div class="g-picker-head">
          <h3>Ask Prompting Time</h3>
        </div>
        <AgentPicker {...props()} />
        <div class="g-picker-compact">
          <AgentPicker {...props()} variant="compact" />
        </div>
      </div>
      <p class="g-note" role="status">
        {called() ? `Called ${called()}` : ""}
      </p>
    </Section>
  );
}

const SPLITS: { title: string; width: string; chat: string; rows: number; narrow?: "tabs" | "cover" }[] = [
  {
    title: "SplitPane: a chat pane beside a long page; scroll and the chat stays in view; drag the border, or focus it and press ← → Home End; double-click resets",
    width: "100%",
    chat: "Message Trubbish",
    rows: 80,
  },
  { title: "SplitPane at 560 pixels, under its 640: the chat stacks under the page", width: "560px", chat: "Message Trubbish, stacked", rows: 3 },
  { title: "SplitPane narrow=\"tabs\" at 560 pixels: Disk and Chat are tabs, ← → move between them", width: "560px", chat: "Message Trubbish, as a tab", rows: 12, narrow: "tabs" },
  { title: "SplitPane narrow=\"cover\" at 560 pixels: Chat opens over the page; Close or Esc gives the focus back", width: "560px", chat: "Message Trubbish, covering", rows: 12, narrow: "cover" },
];

/** Folders on the page beside the chat, as many as a long scan lists. */
const FOLDERS = [
  ["widgets/target", "150 GiB, can be deleted"],
  ["~/Library/Caches", "41 GiB, check first"],
  ["repos/app/node_modules", "2.3 GiB, in use"],
];
const folders = (rows: number) => Array.from({ length: rows }, (_, i) => (i < FOLDERS.length ? FOLDERS[i]! : [`repos/app-${i}/target`, `${(i * 7) % 90} GiB, can be deleted`]));

/** SplitPane as a plugin page lays out its content and its chat, the pane remembered per theme. */
function SplitPanes(props: { mode: "light" | "dark" }) {
  return (
    <For each={SPLITS}>
      {(entry, index) => {
        const [called, setCalled] = createSignal("");
        const [draft, setDraft] = createSignal("");
        return (
          <Section title={entry.title}>
            <div style={{ "inline-size": entry.width, "max-inline-size": "100%" }}>
              <SplitPane
                class="g-split"
                side="end"
                defaultSize={280}
                minSize={220}
                maxSize={420}
                mainMinSize={200}
                stackBelow={640}
                storageKey={`ditto-gallery-split-${props.mode}-${index()}`}
                label="Resize the chat"
                narrow={entry.narrow}
                paneLabel="Chat"
                mainLabel="Disk"
                onPaneOpenChange={(open) => setCalled(`onPaneOpenChange(${open})`)}
                onResize={(size) => setCalled(`onResize(${size})`)}
                pane={
                  <div class="g-split-chat">
                    <h3>Ask Trubbish</h3>
                    <Thread label="Chat with Trubbish">
                      <Message role="user">
                        <p class="sc-plain">I need 100 GiB: what can go?</p>
                      </Message>
                      <Message role="assistant" meta="AI: Devin">
                        <p class="sc-plain">widgets/target holds 150 GiB of build output that cargo makes again. Nothing has used it for 3 weeks.</p>
                      </Message>
                    </Thread>
                    <Composer value={draft()} onInput={setDraft} onSubmit={() => setDraft("")} label={entry.chat} fieldLabel="Message to Trubbish" placeholder="Ask about the disk" />
                  </div>
                }
              >
                <div class="g-split-main">
                  <h3>Disk</h3>
                  <ul>
                    <For each={folders(entry.rows)}>
                      {([path, verdict]) => (
                        <li>
                          <code>{path}</code> {verdict}
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              </SplitPane>
            </div>
            <p class="g-note" role="status">
              {called() ? `Called ${called()}` : ""}
            </p>
          </Section>
        );
      }}
    </For>
  );
}

function Theme(props: { mode: "light" | "dark" }) {
  const [open, setOpen] = createSignal<string | null>("t2");
  const [picked, setPicked] = createSignal<string | null>(null);
  const [answered, setAnswered] = createSignal<string | null>(null);
  return (
    <div class="g-theme" data-theme={props.mode} role="group" aria-label={`${props.mode} theme`}>
      <h1>Ditto chat · {props.mode}</h1>
      <Section title="Thread, messages, live steps, streaming text, queue, composer">
        <Chat />
      </Section>
      <Section title="AgentChat's view: Codex working, an approval waiting, a queue; Enter steers, ⌘↵ queues, Esc stops">
        <CodexChat mode={props.mode} />
      </Section>
      <SidePanes />
      <ComposerRing />
      <ChipMenus />
      <AgentChats />
      <LongAgentChat />
      <AgentPickers />
      <RoutingPicker />
      <SplitPanes mode={props.mode} />
      <Section title="Tool steps, folded and open">
        <div class="g-card">
          <Steps label="Completed operations" summary="3 completed operations" note="Codex · Auth refactor" defaultOpen intro="Activity in the loaded history.">
            <Step title="rg -n retry src/" mono status="Succeeded" tone="done" meta="0.4 s" />
            <Step title="pnpm test --filter upload" mono status="Failed" tone="failed" meta={<>3.1 s · Exit 1</>} open={open() === "t2"} onToggle={() => setOpen(open() === "t2" ? null : "t2")}>
              <pre>{"FAIL src/upload.test.ts\n  ✕ retries three times (12 ms)"}</pre>
            </Step>
            <Step title="go test ./internal/cacheconfig/..." mono status="Running" tone="running" startedAt={Date.now() - 7_000} noDetail="Details weren't captured" />
          </Steps>
        </div>
      </Section>
      <Section title="Permission prompt">
        <ApprovalCard
          title="Run pnpm install"
          headingLevel={3}
          source="Codex"
          scope="Workspace write"
          details={[{ term: "Requesting conversation", value: "Auth refactor / upload retries" }]}
          actions={
            <>
              <button type="button" class="sc-button" disabled={!!answered()} onClick={() => setAnswered("Denied.")}>Deny Run pnpm install</button>
              <button type="button" class="sc-button" data-variant="primary" disabled={!!answered()} onClick={() => setAnswered("Response recorded.")}>Allow Run pnpm install</button>
            </>
          }
          status={answered() ?? undefined}
        >
          <code>pnpm install --frozen-lockfile</code>
        </ApprovalCard>
      </Section>
      <Section title="Errors">
        <ErrorNotice title="Failed:" onRetry={() => {}}>wooper ask gave no answer: the agent exited with status 1.</ErrorNotice>
        <ErrorNotice title="Interrupted:" onRetry={() => {}}>the answer didn't finish.</ErrorNotice>
      </Section>
      <Section title="Empty conversation with suggestions">
        <div class="g-card">
          <EmptyState
            title="No questions yet."
            actions={<Suggestions label="Try asking" items={["Why 18 minutes?", "What breaks if the TTL is 0?", "Which tests cover config.go?"]} onPick={setPicked} />}
          >
            Ask anything about this pull request, or select text in the review and press A.
          </EmptyState>
          <Show when={picked()}>{(q) => <p class="sc-plain">Picked: {q()}</p>}</Show>
        </div>
      </Section>
    </div>
  );
}

/**
 * `?pane=dark` or `?pane=light`: the idle side-panel chat alone, filling the window's height in a
 * 610-pixel pane on the right, as Trubbish draws its chat beside the disk, so a short window shows
 * how the compact picker's menu and the history fit it.
 */
const pane = new URLSearchParams(location.search).get("pane");

render(
  () =>
    pane === "dark" || pane === "light" ? (
      <div class="g-theme g-pane-page" data-theme={pane} role="group" aria-label={`${pane} theme`}>
        <div class="g-pane-page-side">
          <h1>Trubbish</h1>
          <h2>Disk</h2>
        </div>
        <SidePane entry={SIDE_PANE_STATES[0]!} />
      </div>
    ) : (
      <>
        <header class="g-nav">
          <a href="./core.html">Core components</a>
        </header>
        <main class="g-page">
          <Theme mode="light" />
          <Theme mode="dark" />
        </main>
      </>
    ),
  document.getElementById("root")!,
);
