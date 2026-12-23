import { render, type JSX } from "@solidjs/web";
import { createSignal, For, onSettled, Show, untrack, type Accessor } from "solid-js";
import {
  AgentChat,
  ApprovalCard,
  ChatView,
  CodeBlock,
  Composer,
  EmptyState,
  ErrorNotice,
  Message,
  Queue,
  Quote,
  StatusLine,
  Step,
  Steps,
  StreamingText,
  Suggestions,
  Thread,
  type AgentChatActions,
  type ChatItemContext,
  type QueueItem,
  type StepTone,
} from "../src/chat";
import { CopyButton, Kbd } from "../src";
import "../src/styles.css";
import "./gallery.css";
import { AGENT_STATES, ANSWER, CODEX_STREAM, GO, QUOTE, STREAM, TOOL_STEPS } from "./fixtures";

/** The gallery's stand-in for an app's Markdown: paragraphs, inline code, and fenced Go blocks. */
function Markdown(props: { content: string }) {
  const blocks = () => props.content.split("\n\n");
  return (
    <div class="g-md">
      <For each={blocks()}>
        {(block) =>
          block.startsWith("```") ? (
            <CodeBlock code={block.split("\n").slice(1, -1).join("\n")} language={block.slice(3, block.indexOf("\n"))} />
          ) : (
            <p>
              <For each={block.split("`")}>{(part, i) => (i() % 2 ? <code>{part}</code> : part)}</For>
            </p>
          )
        }
      </For>
    </div>
  );
}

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
      <Thread label="Conversation">
        <Message role="user" context={<Quote source="Selected in internal/cacheconfig/config.go:18">{QUOTE}</Quote>}>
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
        <Message role="user">
          <p class="sc-plain">{"And who reads it?\nList the callers."}</p>
        </Message>
        <Steps label="What the agent did so far">
          <For each={TOOL_STEPS.slice(0, shown())}>{(step) => <Step title={step} />}</For>
        </Steps>
        <Show when={running()} fallback={<p class="sc-plain" style={{ color: "var(--sc-text-muted)" }}>Stopped before the answer finished.</p>}>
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
            paused={running() ? null : ""}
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
 * ChatView while Codex works: a streaming answer, a tool step, a permission request with a button
 * to it in the working line, a queue, and a composer where Enter steers, ⌘↵ queues, and Esc stops.
 * The demo keeps every item and handler, as an app does.
 */
function CodexChat(props: { mode: "light" | "dark" }) {
  const started = Date.now() - 12_000;
  const [chars, setChars] = createSignal(60);
  const [running, setRunning] = createSignal(true);
  const [answered, setAnswered] = createSignal<string | null>(null);
  const [sent, setSent] = createSignal<CodexItem[]>([]);
  const [draft, setDraft] = createSignal("Also check the timeout");
  const [queue, setQueue] = createSignal<QueueItem[]>([{ id: 1, text: "Then summarize what changed in upload.ts" }]);
  const [editing, setEditing] = createSignal<QueueItem["id"] | null>(null);
  let next = 2;
  onSettled(() => {
    const timer = setInterval(() => {
      if (running()) setChars((n) => (n >= CODEX_STREAM.length ? 60 : n + 24));
    }, 900);
    return () => clearInterval(timer);
  });
  // New copies on each change; ChatView keeps each element by id and updates the text in place.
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
  const entry = (item: Accessor<CodexItem>, context: ChatItemContext) => {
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
        <StreamingText streaming={context.streaming}>
          <Markdown content={item().text} />
        </StreamingText>
      </Message>
    );
  };
  return (
    <div class="g-chat-view">
      <ChatView
        items={items()}
        itemKey={(item) => item.id}
        renderItem={entry}
        streaming={(item) => item.id === "a1" && running()}
        thread={{ label: "Codex conversation" }}
        status={{
          label: running() ? (answered() ? "Codex is working…" : "Codex is waiting for you") : null,
          since: started,
          elapsed: true,
          attention: running() && !answered() ? { text: "1 request waiting", onJump: jump } : null,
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
          setQueue((all) => [...all, { id: next++, text }]);
        }}
        onStop={running() ? () => setRunning(false) : undefined}
        label="Message Codex"
        fieldLabel="Message to Codex"
        placeholder={running() ? "Steer Codex, or queue a message" : "Ask Codex"}
      />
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
      <Section title="ChatView: Codex working, a request waiting, a queue; Enter steers, ⌘↵ queues, Esc stops">
        <CodexChat mode={props.mode} />
      </Section>
      <AgentChats />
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
        <ErrorNotice title="Failed:" onRetry={() => {}}>whooper ask gave no answer: the agent exited with status 1.</ErrorNotice>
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
      <Section title="Code block">
        <CodeBlock code={GO} language="go" />
      </Section>
    </div>
  );
}

render(
  () => (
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
