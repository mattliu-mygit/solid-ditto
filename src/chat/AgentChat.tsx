import { createEffect, createMemo, createSignal, createUniqueId, flush, For, onSettled, Show, untrack, type Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Chat, Item, Status } from "./agentChat.gen";
import { ApprovalCard } from "./ApprovalCard";
import { ChatView } from "./ChatView";
import { ContextRing } from "./ContextRing";
import { ErrorNotice } from "./ErrorNotice";
import { Message } from "./Message";
import { toolWords } from "./names";
import { Step, Steps, type StepTone } from "./Steps";
import { StreamingText } from "./StreamingText";
import type { ThreadHandle } from "./Thread";

/** An agent's chat as eevee-chat's read action returns it (its format 1). */
export type ChatState = Chat;
/** One thing said in the chat: the user's or the agent's message, a tool call's step, an approval, a question, a proposal, a note, or a turn's end. */
export type ChatItem = Item;
/** Where the chat's turn is: idle, waiting, running, needs_you, or stopping. */
export type ChatStatus = Status;
type Kind<K extends ChatItem["kind"]> = Extract<ChatItem, { kind: K }>;
/** A card the agent proposed, pointing at one of the page's own buttons by `target`. */
export type ChatProposal = Kind<"proposal">;

/**
 * What the user answers an approval or a question with: an approval's option by its id, or a
 * question's answers, one per question. `guidance` goes only with a `reject_once` option: it rejects
 * the call once and sends the agent the user's text as its next message.
 */
export type ChatReply = { option: string; guidance?: string } | { answers: string[] };

/**
 * The plugin's actions AgentChat calls; each may return a promise. The page re-reads the chat when
 * its plugin's state changes and passes the new state.
 */
export interface AgentChatActions {
  /**
   * Sends the user's message: an idle chat runs it; otherwise it joins the queue. The composer
   * empties at once; when the call throws, or its promise rejects or resolves to `false`, AgentChat
   * puts the message back in the composer, before anything typed since. Show the error yourself.
   */
  send(text: string): unknown;
  /**
   * Runs a new message, or the queued message with this id, next, stopping the running turn for it.
   * A new message the call fails to send goes back in the composer, as with `send`.
   */
  steer(message: { text: string } | { queued: string }): unknown;
  /** Stops the turn; the queue then waits until the user resumes it. */
  stop(): void;
  /**
   * Answers the approval or question `request` (its item's id). The plugin routes it to its
   * confirmed action, which shows the user what the answer does before sending it.
   */
  answer(request: string, reply: ChatReply): void;
  queueEdit(id: string, text: string): void;
  queueRemove(id: string): void;
  /** Lets a held queue go. */
  queueResume(): void;
}

export interface AgentChatProps {
  /** The chat the plugin's read action returned. A format other than 1 shows an error instead. */
  state: ChatState;
  actions: AgentChatActions;
  /** Draws the agent's message text, such as with Markdown. Read text() in JSX, so a streaming message updates in place. Default: plain text. */
  renderText?(text: Accessor<string>): JSX.Element;
  /** Draws a proposal, such as a card with the page's button it points at. Default: a card with its title and body. */
  renderProposal?(item: Accessor<ChatProposal>): JSX.Element;
  /** In the conversation while there are no items. */
  empty?: JSX.Element;
  /** The heading level of the approvals', questions', and fallback proposals' titles. Default 4. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** The composer's accessible name. Default "Message composer". */
  label?: string;
  /** The text box's placeholder, such as "Ask about your disk or memory…". */
  placeholder?: string;
  /** Controls on the left of the composer's bottom row, such as ComposerChips for how the agent runs. */
  composerToolbar?: JSX.Element;
  /** Controls on the right of the composer's bottom row, just before the send button, such as `<AgentPicker variant="compact" …/>`. AgentChat puts a ContextRing from `state.context` before them, empty while it is null when `contextBudgets` and `onContextBudget` are given. */
  composerToolbarEnd?: JSX.Element;
  /**
   * The sizes, in tokens, the ContextRing's popover offers under "Compacts at", such as
   * `CONTEXT_BUDGETS[choice.ai]`; shown with `onContextBudget`. With both, the ring is drawn empty
   * before any turn reports the context, so a new chat can set it. Pass these here rather than
   * AgentPicker's `budgets`, so the size sits with the context it limits.
   */
  contextBudgets?: readonly number[];
  /** The size chosen, the chat's choice's `context_budget`; undefined is Default. */
  contextBudget?: number;
  /** The size Default compacts at, when the product knows it, such as 500k for a model whose window is 1M: the popover then offers "Default (500k)". */
  contextDefaultBudget?: number;
  /** The user chose a size in the ring's popover, or Default (undefined): set the choice's `context_budget`. */
  onContextBudget?(size: number | undefined): void;
  /** A row above the conversation, such as the chat's title, ChatHistory, and NewChatButton. */
  header?: JSX.Element;
  /** The queue's accessible name. Default "Queued messages". */
  queueLabel?: string;
  class?: string;
  /**
   * How many rows to draw at first, the newest, each a message, a card, or a run of steps: older
   * rows draw this many at a time as the reader scrolls near the top or presses "Show older
   * messages", with the reading position kept. Default 80, as Prompting Time's own timeline.
   */
  windowSize?: number;
  /**
   * Whether the plugin holds items older than `state.items`, as when the page read only the
   * newest of a long chat (eevee-chat's `has_older`). With `onLoadOlder`, the top of the
   * conversation offers them once every item passed is drawn.
   */
  hasOlder?: boolean;
  /**
   * Reads older items, as eevee-chat's read with `--before` the oldest item's `seq`, and passes them
   * at the front of `state.items`; AgentChat waits for it, then draws them above with the reading
   * position kept. While it runs, the top says "Loading older messages…". A rejection stops the
   * scrolling from asking again until the reader presses "Show older messages"; show the error
   * yourself.
   */
  onLoadOlder?(): unknown;
}

/** The format AgentChat reads. */
const FORMAT = 1;
/** How many rows AgentChat draws at first, and draws more of at a time. */
const WINDOW_SIZE = 80;
/** How near the top, in pixels, the reader scrolls before older rows draw. */
const OLDER_MARGIN = 600;

/**
 * The index of the row that holds item `id`: its own row, or the run of steps it is in, which
 * takes the id of its first step, so a step passed in front of a run joins it under a new id.
 */
const rowOf = (rows: readonly Row[], id: string) => rows.findIndex((row) => row.id === id || (row.kind === "steps" && row.steps.some((step) => step.id === id)));

/** Consecutive step items, drawn as one list under the first one's id. */
type StepRun = { kind: "steps"; id: string; steps: Kind<"step">[] };
/** What the conversation draws: each item, but consecutive steps as one run. */
type Row = Exclude<ChatItem, Kind<"step">> | StepRun;

const STEP_WORDS: Record<Kind<"step">["status"], string> = { pending: "Waiting", running: "Running", completed: "Done", failed: "Failed" };
const STEP_TONES: Record<Kind<"step">["status"], StepTone> = { pending: "neutral", running: "running", completed: "done", failed: "failed" };

/** "1 approval waiting", "2 questions waiting", or "1 approval and 2 questions waiting": what the user is asked, in the status line's button. */
function waitingWords(approvals: number, questions: number) {
  const count = (n: number, word: string) => (n === 0 ? "" : `${n} ${word}${n === 1 ? "" : "s"}`);
  return `${[count(approvals, "approval"), count(questions, "question")].filter(Boolean).join(" and ")} waiting`;
}

/** The working line's words for each status but idle. */
const WORKING: Partial<Record<ChatStatus, string>> = { waiting: "Starting…", running: "Working…", needs_you: "Waiting for you", stopping: "Stopping…" };

/**
 * An agent's whole chat, drawn from eevee-chat's format: ChatView with each item as a Message,
 * ApprovalCard, or ErrorNotice, and the agent's consecutive tool steps as one Steps list. It keeps only the draft and the queue editor; the actions it calls
 * change the chat, and the page passes the chat it reads back. While a turn runs or waits, Enter
 * steers, ⌘↵ queues, and Esc stops. Its composer's send button turns into
 * Stop while a turn runs, with a ContextRing showing how full the agent's context is, whose popover
 * breaks it down and offers the sizes it compacts at (`contextBudgets`).
 */
export function AgentChat(props: AgentChatProps) {
  return (
    <Show
      when={props.state.format === FORMAT}
      fallback={
        <ErrorNotice title="Can't show this chat:" class={props.class}>
          {`it's in format ${props.state.format}, and this page reads format ${FORMAT}. Update the page.`}
        </ErrorNotice>
      }
    >
      <Conversation {...props} />
    </Show>
  );
}

function Conversation(props: AgentChatProps) {
  const id = createUniqueId();
  const [draft, setDraft] = createSignal("");
  const [editing, setEditing] = createSignal<string | null>(null);
  const status = () => props.state.status;
  const busy = () => status() !== "idle";
  const waiting = createMemo(() => {
    const asked = props.state.items.filter((item) => (item.kind === "approval" || item.kind === "question") && item.status === "waiting");
    const approvals = asked.filter((item) => item.kind === "approval").length;
    return { count: asked.length, words: waitingWords(approvals, asked.length - approvals) };
  });
  /** Empties the composer and hands its text to `act`; if the call fails, puts the text back before anything typed since. */
  const sendDraft = (act: (text: string) => unknown) => {
    const text = draft().trim();
    setDraft("");
    const putBack = () => setDraft((now) => (now.trim() ? `${text}\n\n${now}` : text));
    // A failure is the page's to show; AgentChat only keeps the text.
    new Promise((resolve) => resolve(act(text))).then((sent) => sent === false && putBack(), putBack);
  };
  const rows = createMemo(() => {
    const rows: Row[] = [];
    for (const item of props.state.items) {
      const last = rows.at(-1);
      if (item.kind !== "step") rows.push(item);
      else if (last?.kind === "steps") last.steps.push(item);
      else rows.push({ kind: "steps", id: item.id, steps: [item] });
    }
    return rows;
  });
  // The steps of the turn still going, those after the last ended item. A step can be left running
  // when its turn ended before the agent reported its end; nothing will finish it, so it keeps its
  // word but stops counting, also while a later turn runs. An idle chat has no turn going, so none
  // of its steps counts, even one no ended item follows.
  const current = createMemo(() => {
    const ids = new Set<string>();
    for (const item of props.state.items) {
      if (item.kind === "ended") ids.clear();
      else if (item.kind === "step") ids.add(item.id);
    }
    return ids;
  });
  const answer = (request: string, reply: ChatReply) => props.actions.answer(request, reply);

  // The window: the rows drawn are the newest windowSize, or, once the reader reads older ones or
  // scrolls up, every row from the pinned one on, so rows that arrive don't push the top out.
  let thread: ThreadHandle | undefined;
  let older: HTMLDivElement | undefined;
  const size = () => Math.max(1, props.windowSize ?? WINDOW_SIZE);
  const [pinned, setPinned] = createSignal<string | null>(null);
  const [loadingOlder, setLoadingOlder] = createSignal(false);
  /** Whether the last onLoadOlder failed, which stops the scrolling from asking again until the reader presses the button. */
  let olderFailed = false;
  const start = createMemo(() => {
    const all = rows();
    const id = pinned();
    const at = id === null ? -1 : rowOf(all, id);
    return at >= 0 ? at : Math.max(0, all.length - size());
  });
  const shown = createMemo(() => rows().slice(start()));
  const offersOlder = () => start() > 0 || (!!props.hasOlder && !!props.onLoadOlder);

  /** The first drawn element at or below the top of the scroller, and how far below the top it is. */
  const anchor = () => {
    const box = thread?.element;
    const content = box?.firstElementChild;
    if (!box || !content) return null;
    const top = box.getBoundingClientRect().top;
    for (const element of content.children) {
      const at = element.getBoundingClientRect();
      if (at.bottom > top && element !== older) return { element, offset: at.top - top };
    }
    return null;
  };
  /** Draws the rows `change` makes visible, and scrolls so the anchor stays where the reader saw it. */
  const keepingPlace = (change: () => void) => {
    const kept = anchor();
    change();
    flush();
    const box = thread?.element;
    if (!kept || !box || !kept.element.isConnected) return;
    thread!.scrollTo(box.scrollTop + (kept.element.getBoundingClientRect().top - box.getBoundingClientRect().top - kept.offset));
  };
  /**
   * Draws windowSize older rows: the ones held back, or else the plugin's older items once
   * onLoadOlder passes them. Resolves to whether it drew any.
   */
  async function showOlder(): Promise<boolean> {
    if (loadingOlder()) return false;
    const all = rows();
    if (start() > 0) {
      keepingPlace(() => setPinned(all[Math.max(0, start() - size())]!.id));
      return true;
    }
    const load = props.onLoadOlder;
    if (!props.hasOlder || !load) return false;
    const first = all[0]?.id ?? null;
    setLoadingOlder(true);
    olderFailed = false;
    try {
      // Pinned to the first row, the items the page passes in front stay undrawn until they're ready.
      if (first !== null) setPinned(first);
      await load();
    } catch {
      olderFailed = true;
    } finally {
      setLoadingOlder(false);
    }
    const now = rows();
    const at = first === null ? now.length : rowOf(now, first);
    if (at <= 0) return false;
    keepingPlace(() => setPinned(now[Math.max(0, at - size())]!.id));
    return true;
  }
  /**
   * Draws older rows while the top of the conversation is near the view, as after a reveal that
   * didn't fill it; stops when a try draws nothing, such as a read that passed no older items.
   */
  function showOlderWhileNear() {
    const box = thread?.element;
    if (!box || !older || olderFailed || loadingOlder()) return;
    if (older.getBoundingClientRect().bottom < box.getBoundingClientRect().top - OLDER_MARGIN) return;
    void showOlder().then((drew) => drew && requestAnimationFrame(showOlderWhileNear));
  }
  // The top's button, once it comes within OLDER_MARGIN of the view, draws older rows.
  createEffect(offersOlder, (offers) => {
    if (!offers || !older || !thread?.element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && showOlderWhileNear(), {
      root: thread.element,
      rootMargin: `${OLDER_MARGIN}px 0px 0px 0px`,
    });
    observer.observe(older);
    return () => observer.disconnect();
  });
  // A reader who scrolls up keeps the rows they see; back at the end, the window is the newest rows again.
  const following = (on: boolean) => {
    if (!on) setPinned((now) => now ?? shown()[0]?.id ?? null);
    else if (!loadingOlder()) setPinned(null);
  };
  onSettled(() => {
    if (thread && !thread.following()) following(false);
  });

  const jump = () => {
    const root = document.getElementById(id);
    let card = root?.querySelector<HTMLElement>("[data-waiting]");
    // A waiting card above the drawn rows draws first, with every row after it.
    if (!card) {
      const at = rows().findIndex((row) => (row.kind === "approval" || row.kind === "question") && row.status === "waiting");
      if (at >= 0 && at < start()) {
        setPinned(rows()[at]!.id);
        flush();
        card = root?.querySelector<HTMLElement>("[data-waiting]");
      }
    }
    card?.scrollIntoView({ block: "center" });
    card?.querySelector<HTMLElement>("button, input, textarea")?.focus({ preventScroll: true });
  };

  const entry = (item: Accessor<Row>): JSX.Element => {
    // An item's kind never changes, so it is read once.
    const kind = untrack(() => item().kind);
    if (kind === "steps") {
      const run = item as Accessor<StepRun>;
      // A finished run of several steps folds behind one line; the run still going stays open.
      const summary = () => {
        const steps = run().steps;
        if (steps.length < 2 || (busy() && steps.some((step) => current().has(step.id)))) return undefined;
        const failed = steps.filter((step) => step.status === "failed").length;
        return `${steps.length} steps${failed > 0 ? ` · ${failed} failed` : ""}`;
      };
      return (
        <Steps label="The agent's steps" summary={summary()}>
          <For each={run().steps} keyed={(step) => step.id}>
            {(step) => (
              <Step
                title={toolWords(step().title)}
                fullTitle={toolWords(step().title) === step().title ? undefined : step().title}
                status={STEP_WORDS[step().status] ?? step().status}
                tone={step().status === "running" && (!busy() || !current().has(step().id)) ? "neutral" : (STEP_TONES[step().status] ?? "neutral")}
                startedAt={step().started_at}
                note={step().detail ?? undefined}
              />
            )}
          </For>
        </Steps>
      );
    }
    if (kind === "user") {
      const user = item as Accessor<Kind<"user">>;
      return (
        <Message role="user" time={user().at}>
          <p class="sc-plain">{user().text}</p>
        </Message>
      );
    }
    if (kind === "assistant") {
      const reply = item as Accessor<Kind<"assistant">>;
      const renderText = untrack(() => props.renderText);
      return (
        <Message role="assistant">
          <StreamingText streaming={reply().streaming}>{renderText ? renderText(() => reply().text) : <p class="sc-plain">{reply().text}</p>}</StreamingText>
        </Message>
      );
    }
    if (kind === "approval") return <Approval item={item as Accessor<Kind<"approval">>} answer={answer} headingLevel={props.headingLevel} />;
    if (kind === "question") return <Questions item={item as Accessor<Kind<"question">>} answer={answer} headingLevel={props.headingLevel} />;
    if (kind === "proposal") {
      const proposal = item as Accessor<ChatProposal>;
      const renderProposal = untrack(() => props.renderProposal);
      return renderProposal ? (
        renderProposal(proposal)
      ) : (
        <ApprovalCard title={proposal().title} source="Proposal" headingLevel={props.headingLevel}>
          <p class="sc-plain">{proposal().body}</p>
        </ApprovalCard>
      );
    }
    if (kind === "note") {
      const note = item as Accessor<Kind<"note">>;
      return (
        <Message role="system">
          <p class="sc-plain">{note().text}</p>
        </Message>
      );
    }
    if (kind === "ended") {
      // A turn that completed says nothing; its answer is above it.
      const ended = item as Accessor<Kind<"ended">>;
      return (
        <Show when={ended().reason !== "completed"}>
          <Show
            when={ended().reason === "failed"}
            fallback={
              <Message role="system">
                <p class="sc-plain">Stopped.</p>
              </Message>
            }
          >
            <ErrorNotice title="Failed:">{ended().error ?? "the agent's turn ended with an error."}</ErrorNotice>
          </Show>
        </Show>
      );
    }
    // A kind a newer eevee-chat added, which this page doesn't know.
    return null;
  };

  return (
    <ChatView
      id={id}
      class={props.class}
      status={{
        label: WORKING[status()] ?? null,
        attention: waiting().count ? { text: waiting().words, onJump: jump } : null,
      }}
      queue={{
        items: props.state.queue,
        label: props.queueLabel,
        paused: props.state.queue_held ? {} : undefined,
        pausedText: "Queue paused until you resume it",
        onResume: () => props.actions.queueResume(),
        onSendNow: (queued) => props.actions.steer({ queued }),
        onRemove: (queued) => props.actions.queueRemove(queued),
        editing: editing(),
        onEdit: setEditing,
        onSaveEdit: (queued, text) => {
          props.actions.queueEdit(queued, text);
          setEditing(null);
        },
        onCancelEdit: () => setEditing(null),
      }}
      value={draft()}
      onInput={setDraft}
      onSubmit={() => sendDraft((text) => props.actions.send(text))}
      running={busy()}
      onSteer={() => sendDraft((text) => props.actions.steer({ text }))}
      onQueue={() => sendDraft((text) => props.actions.send(text))}
      onStop={busy() ? () => props.actions.stop() : undefined}
      stopDisabled={status() === "stopping"}
      label={props.label}
      placeholder={props.placeholder}
      toolbar={props.composerToolbar}
      toolbarEnd={
        props.state.context || props.composerToolbarEnd || (props.contextBudgets && props.onContextBudget) ? (
          <>
            <ContextRing
              context={props.state.context}
              budgets={props.contextBudgets}
              budget={props.contextBudget}
              defaultBudget={props.contextDefaultBudget}
              onBudget={props.onContextBudget}
            />
            {props.composerToolbarEnd}
          </>
        ) : undefined
      }
      header={props.header}
      thread={{ ref: (handle) => (thread = handle), onFollowingChange: following }}
    >
      <Show when={offersOlder()}>
        <div class="sc-chat-older" ref={(element: HTMLDivElement) => (older = element)}>
          <button
            type="button"
            class="sc-button"
            disabled={loadingOlder()}
            onClick={() => {
              olderFailed = false;
              void showOlder();
            }}
          >
            {loadingOlder() ? "Loading older messages…" : "Show older messages"}
          </button>
        </div>
      </Show>
      <For each={shown()} keyed={(row) => row.id} fallback={props.empty}>
        {entry}
      </For>
    </ChatView>
  );
}

const CANCELLED = "Not answered, so the agent took it as denied.";

/** What an approval or a question card takes. */
interface CardProps<K extends "approval" | "question"> {
  item: Accessor<Kind<K>>;
  answer(request: string, reply: ChatReply): void;
  headingLevel?: AgentChatProps["headingLevel"];
}

/**
 * An approval: its options as buttons while it waits, then the option chosen. With a reject_once
 * option, "<its label> with guidance…" swaps the buttons for a text box and "<its label> and send",
 * which rejects the call once and sends the agent the text.
 */
function Approval(props: CardProps<"approval">) {
  const [guiding, setGuiding] = createSignal(false);
  const [guidance, setGuidance] = createSignal("");
  let guideButton: HTMLButtonElement | undefined;
  const approval = () => props.item();
  const waiting = () => approval().status === "waiting";
  const chosen = () => approval().options.find((option) => option.option_id === approval().answer)?.label ?? approval().answer;
  const reject = () => approval().options.find((option) => option.kind === "reject_once");
  // The reject_once option while its guidance box is open.
  const editing = () => (waiting() && guiding() ? reject() : undefined);
  const cancel = () => {
    setGuiding(false);
    requestAnimationFrame(() => guideButton?.focus());
  };
  return (
    <ApprovalCard
      title={approval().title}
      headingLevel={props.headingLevel}
      data-waiting={waiting() ? "" : undefined}
      actions={
        waiting() ? (
          <Show
            when={editing()}
            fallback={
              <>
                <For each={approval().options} keyed={(option) => option.option_id}>
                  {(option) => (
                    <button
                      type="button"
                      class="sc-button"
                      data-variant={option().kind === "allow_once" ? "primary" : undefined}
                      onClick={() => props.answer(approval().id, { option: option().option_id })}
                    >
                      {option().label}
                    </button>
                  )}
                </For>
                <Show when={reject()}>
                  {(option) => (
                    <button type="button" class="sc-button" ref={(element: HTMLButtonElement) => (guideButton = element)} onClick={() => setGuiding(true)}>
                      {option().label} with guidance…
                    </button>
                  )}
                </Show>
              </>
            }
          >
            {(option) => (
              <>
                <button
                  type="button"
                  class="sc-button"
                  data-variant="primary"
                  disabled={!guidance().trim()}
                  onClick={() => props.answer(approval().id, { option: option().option_id, guidance: guidance().trim() })}
                >
                  {option().label} and send
                </button>
                <button type="button" class="sc-button" onClick={cancel}>
                  Cancel
                </button>
              </>
            )}
          </Show>
        ) : undefined
      }
      status={approval().status === "answered" ? `Answered: ${chosen()}` : approval().status === "cancelled" ? CANCELLED : undefined}
    >
      <Show when={approval().detail}>{(detail) => <p class="sc-plain">{detail()}</p>}</Show>
      <Show when={editing()}>
        <label class="sc-question">
          <span class="sc-approval-quiet">What should the agent do instead?</span>
          <textarea
            class="sc-composer-field"
            rows={2}
            value={guidance()}
            ref={(element: HTMLTextAreaElement) => requestAnimationFrame(() => element.focus())}
            onInput={(event) => setGuidance(event.currentTarget.value)}
          />
        </label>
      </Show>
    </ApprovalCard>
  );
}

/**
 * The agent's questions: a choice of its options, or a text box, for each, and Answer, while they
 * wait; then each question with its answer. One answer per question, as eevee-chat sends them.
 */
function Questions(props: CardProps<"question">) {
  const formId = createUniqueId();
  const [answers, setAnswers] = createSignal<readonly string[]>([]);
  const asked = () => props.item();
  const single = () => asked().questions.length === 1;
  const complete = () => asked().questions.every((_, i) => !!answers()[i]?.trim());
  const set = (index: number, value: string) =>
    setAnswers((all) => {
      const next = [...all];
      next[index] = value;
      return next;
    });
  // An answer names an option by its id or its label; text answers are shown as written.
  const shown = (index: number) => {
    const given = asked().answers[index];
    if (given === undefined) return "No answer";
    return asked().questions[index]?.options.find((option) => option.option_id === given || option.label === given)?.label ?? given;
  };
  return (
    <ApprovalCard
      title={single() ? asked().questions[0].question : `${asked().questions.length} questions`}
      headingLevel={props.headingLevel}
      data-waiting={asked().status === "waiting" ? "" : undefined}
      details={asked().status === "waiting" ? undefined : asked().questions.map((question, i) => ({ term: question.question, value: shown(i) }))}
      actions={
        asked().status === "waiting" ? (
          <button type="submit" form={formId} class="sc-button" data-variant="primary" disabled={!complete()}>
            Answer
          </button>
        ) : undefined
      }
      status={asked().status === "cancelled" ? CANCELLED : undefined}
    >
      <Show when={asked().status === "waiting"}>
        <form
          id={formId}
          class="sc-questions"
          onSubmit={(event) => {
            event.preventDefault();
            if (complete()) props.answer(asked().id, { answers: asked().questions.map((_, i) => answers()[i].trim()) });
          }}
        >
          <For each={asked().questions} keyed={(question) => question.id}>
            {(question, index) => (
              <fieldset class="sc-question">
                <legend class={{ "sc-visually-hidden": single() }}>{question().question}</legend>
                <Show
                  when={question().options.length > 0}
                  fallback={
                    <textarea
                      class="sc-composer-field"
                      aria-label={question().question}
                      rows={2}
                      value={answers()[index()] ?? ""}
                      onInput={(event) => set(index(), event.currentTarget.value)}
                    />
                  }
                >
                  <For each={question().options} keyed={(option) => option.option_id}>
                    {(option) => (
                      <label class="sc-question-option">
                        <input
                          type="radio"
                          name={`${formId}-${index()}`}
                          checked={answers()[index()] === option().option_id}
                          onChange={() => set(index(), option().option_id)}
                        />
                        {option().label}
                      </label>
                    )}
                  </For>
                </Show>
              </fieldset>
            )}
          </For>
        </form>
      </Show>
    </ApprovalCard>
  );
}
