import { fireEvent, screen, within } from "@testing-library/dom";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { AgentChat, type AgentChatActions, type AgentChatProps, type ChatItem, type ChatState, type ChatStatus } from "./AgentChat";
import { axeViolations, render } from "../test/render";

const USER: ChatItem = { kind: "user", id: "u1", text: "Which folders hold caches?", at: Date.UTC(2026, 0, 5, 15, 12) };
const ASSISTANT: ChatItem = { kind: "assistant", id: "a1", text: "Three of them:\n~/.cache", streaming: false };
const APPROVAL: ChatItem = {
  kind: "approval",
  id: "p1",
  title: "Run du -sh ~/.cache",
  detail: "du -sh /Users/me/.cache",
  options: [
    { option_id: "reject", label: "Deny", kind: "reject_once" },
    { option_id: "allow", label: "Allow once", kind: "allow_once" },
  ],
  status: "waiting",
  answer: null,
};
const WHICH = { id: "which", question: "Which folder first?", options: [{ option_id: "cache", label: "~/.cache" }, { option_id: "tmp", label: "/tmp" }], multiple: false };
const KEEP = { id: "keep", question: "Anything to keep?", options: [], multiple: false };
/** The tokens of a chat none of whose turns said its usage. */
const NO_TOKENS = { input: 0, cache_read: 0, cache_write: 0, output: 0 };
const QUESTION: ChatItem = { kind: "question", id: "q1", questions: [WHICH, KEEP], status: "waiting", answers: [] };

/** A chat in format 1 with these items, as a plugin's read action returns it. */
function chat(items: ChatItem[], more: Partial<ChatState> = {}): ChatState {
  return { format: 1, id: "c1", status: "idle", items, queue: [], queue_held: false, context: null, ...more };
}

function step(id: string, title: string, status: "pending" | "running" | "completed" | "failed", detail: string | null = null): ChatItem {
  return { kind: "step", id, tool: "execute", title, detail, status, started_at: Date.now() - 4_000 };
}

/** Renders AgentChat over a state the test changes, with every action a spy. */
function setup(initial: ChatState, props: Partial<AgentChatProps> = {}) {
  const [state, setState] = createSignal(initial);
  const actions = { send: vi.fn(), steer: vi.fn(), stop: vi.fn(), answer: vi.fn(), queueEdit: vi.fn(), queueRemove: vi.fn(), queueResume: vi.fn() } satisfies AgentChatActions;
  render(() => <AgentChat state={state()} actions={actions} {...props} />);
  const box = screen.getByRole("textbox", { name: "Message" });
  const type = (value: string) => {
    fireEvent.input(box, { target: { value } });
    flush();
  };
  return { actions, box, type, setState };
}

/** Waits for the promises an action returned to settle, then draws what changed. */
async function settled() {
  await new Promise((resolve) => setTimeout(resolve));
  flush();
}

describe("AgentChat", () => {
  it("draws the user's message, the agent's through renderText, streaming in place, and a note", async () => {
    const { setState } = setup(chat([USER, { ...ASSISTANT, streaming: true }, { kind: "note", id: "n1", text: "The plugin stopped during this turn, so it stopped." }]), {
      renderText: (text) => <p class="sc-plain" data-rendered>{text()}</p>,
    });
    expect(screen.getByRole("article", { name: "Your message" })).toHaveTextContent("Which folders hold caches?");
    const reply = screen.getByRole("article", { name: "Assistant message" });
    const text = reply.querySelector("[data-rendered]")!;
    expect(text.textContent).toBe("Three of them:\n~/.cache");
    expect(reply.querySelector(".sc-streaming")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("article", { name: "Notice" })).toHaveTextContent("The plugin stopped during this turn");
    setState(chat([USER, { ...ASSISTANT, text: "Three of them:\n~/.cache\n~/Library/Caches" }]));
    flush();
    expect(reply.querySelector("[data-rendered]")).toBe(text);
    expect(text.textContent).toBe("Three of them:\n~/.cache\n~/Library/Caches");
    expect(reply.querySelector(".sc-streaming")).toHaveAttribute("aria-busy", "false");
    expect(await axeViolations()).toEqual([]);
  });

  it("lists consecutive tool steps together, each with its status word, live seconds while running, and its detail, updating in place", async () => {
    const { setState } = setup(
      chat([USER, step("s1", "Read notes.txt", "completed", "~/notes.txt"), step("s2", "Run du -sh ~/.cache", "running"), ASSISTANT, step("s3", "Run rm -rf ~/.npm", "failed")], { status: "running" }),
    );
    const [first, second] = screen.getAllByRole("list", { name: "The agent's steps" });
    const items = within(first).getAllByRole("listitem");
    expect(items.map((li) => li.querySelector(".sc-step-title")!.textContent)).toEqual(["Read notes.txt", "Run du -sh ~/.cache"]);
    expect(items[0]).toHaveTextContent("Done");
    expect(items[0]).toHaveAttribute("data-tone", "done");
    expect(items[0].querySelector(".sc-step-note")).toHaveTextContent("~/notes.txt");
    expect(items[1]).toHaveTextContent("Running");
    expect(items[1]).toHaveAttribute("data-tone", "running");
    expect(items[1].querySelector(".sc-step-meta")).toHaveTextContent(/\d s/);
    // A message apart, the next step starts a list of its own.
    expect(within(second).getByRole("listitem")).toHaveTextContent("Failed");
    expect(second.closest(".sc-steps-root")!.previousElementSibling).toBe(screen.getByRole("article", { name: "Assistant message" }));
    expect(await axeViolations()).toEqual([]);

    // A step written again under its id updates its element where it stands.
    setState(chat([USER, step("s1", "Read notes.txt", "completed", "~/notes.txt"), step("s2", "Run du -sh ~/.cache", "completed"), ASSISTANT, step("s3", "Run rm -rf ~/.npm", "failed")], { status: "running" }));
    flush();
    expect(within(first).getAllByRole("listitem")[1]).toBe(items[1]);
    expect(items[1]).toHaveTextContent("Done");
    expect(items[1].querySelector(".sc-step-meta")).toBeNull();
  });

  it("folds a finished run of several steps behind one line, and keeps the run still going open", () => {
    const steps = [step("s1", "Called list_items", "completed"), step("s2", "Called item_tree", "completed"), step("s3", "Run du -sh ~/.cache", "failed")];
    const { setState } = setup(chat([USER, ...steps], { status: "running" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /3 steps/ })).toBeNull();
    setState(chat([USER, ...steps, ASSISTANT, step("s4", "Called free_space", "completed")]));
    flush();
    const fold = screen.getByRole("button", { name: /3 steps · 1 failed/ });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    // A run of one step has nothing to fold.
    expect(screen.getAllByRole("listitem").map((li) => li.querySelector(".sc-step-title")!.textContent)).toEqual(["Called free_space"]);
    fireEvent.click(fold);
    flush();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("stops counting a step left running once its turn ends, keeping its status word, also while a later turn runs", () => {
    const left = step("s1", "Run du -sh ~/.cache", "running");
    const ended: ChatItem = { kind: "ended", id: "e1", reason: "interrupted", error: null };
    const { setState } = setup(chat([USER, left], { status: "running" }));
    const item = screen.getByRole("listitem");
    expect(item).toHaveAttribute("data-tone", "running");
    expect(item.querySelector(".sc-step-meta")).toHaveTextContent(/\d s/);
    // The turn ended before the agent reported the step's end, so eevee-chat keeps its last status.
    setState(chat([USER, left, ended]));
    flush();
    expect(item).toHaveTextContent("Running");
    expect(item).toHaveAttribute("data-tone", "neutral");
    expect(item.querySelector(".sc-step-meta")).toBeNull();
    // The next message starts a turn: the chat is busy again, but only that turn's step counts.
    setState(chat([USER, left, ended, { ...USER, id: "u2" }, step("s2", "Run du -sh ~/.npm", "running")], { status: "running" }));
    flush();
    const [old, now] = screen.getAllByRole("listitem");
    expect(old).toBe(item);
    expect(old).toHaveAttribute("data-tone", "neutral");
    expect(old.querySelector(".sc-step-meta")).toBeNull();
    expect(now).toHaveAttribute("data-tone", "running");
    expect(now.querySelector(".sc-step-meta")).toHaveTextContent(/\d s/);
  });

  it("doesn't count a running step in an idle chat, even with no ended item after it", () => {
    setup(chat([USER, step("s1", "Run du -sh ~/.cache", "running")]));
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Running");
    expect(item).toHaveAttribute("data-tone", "neutral");
    expect(item.querySelector(".sc-step-meta")).toBeNull();
  });

  it("says nothing for a completed turn, 'Stopped.' for an interrupted one, and the error for a failed one", () => {
    setup(
      chat([
        USER,
        { kind: "ended", id: "e1", reason: "completed", error: null },
        { kind: "ended", id: "e2", reason: "interrupted", error: null },
        { kind: "ended", id: "e3", reason: "failed", error: "codex exited with status 1" },
      ]),
    );
    expect(screen.getAllByRole("article", { name: "Notice" }).map((notice) => notice.textContent)).toEqual(["Stopped."]);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed: codex exited with status 1");
  });

  it("offers a waiting approval's options, answers with the chosen one, and then says what was chosen or that nobody answered", async () => {
    const { actions, setState } = setup(chat([USER, APPROVAL], { status: "needs_you" }));
    const card = screen.getByRole("article", { name: "Run du -sh ~/.cache" });
    expect(card).toHaveTextContent("du -sh /Users/me/.cache");
    expect(within(card).getByRole("button", { name: "Allow once" })).toHaveAttribute("data-variant", "primary");
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(within(card).getByRole("button", { name: "Allow once" }));
    expect(actions.answer).toHaveBeenCalledWith("p1", { option: "allow" });
    // The answer goes through the plugin's confirmed action; until the host takes it, the card still waits.
    expect(within(card).getByRole("button", { name: "Deny" })).toBeEnabled();
    setState(chat([USER, { ...APPROVAL, status: "answered", answer: "allow" }], { status: "running" }));
    flush();
    expect(within(card).queryByRole("button")).toBeNull();
    expect(within(card).getByRole("status")).toHaveTextContent("Answered: Allow once");
    setState(chat([USER, { ...APPROVAL, status: "cancelled" }]));
    flush();
    expect(within(card).getByRole("status")).toHaveTextContent("Not answered, so the agent took it as denied.");
  });

  it("rejects with guidance: a text box for it, the reject_once option and the trimmed text, and Cancel back to the options", async () => {
    const { actions } = setup(chat([USER, APPROVAL], { status: "needs_you" }));
    const card = screen.getByRole("article", { name: "Run du -sh ~/.cache" });
    fireEvent.click(within(card).getByRole("button", { name: "Deny with guidance…" }));
    flush();
    expect(within(card).queryByRole("button", { name: "Allow once" })).toBeNull();
    const send = within(card).getByRole("button", { name: "Deny and send" });
    const box = within(card).getByRole("textbox", { name: "What should the agent do instead?" });
    expect(send).toBeDisabled();
    fireEvent.input(box, { target: { value: "   " } });
    flush();
    expect(send).toBeDisabled();
    fireEvent.input(box, { target: { value: " Use du -d 1 instead " } });
    flush();
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(send);
    expect(actions.answer).toHaveBeenCalledWith("p1", { option: "reject", guidance: "Use du -d 1 instead" });
    fireEvent.click(within(card).getByRole("button", { name: "Cancel" }));
    flush();
    expect(within(card).queryByRole("textbox")).toBeNull();
    expect(within(card).getByRole("button", { name: "Allow once" })).toBeInTheDocument();
  });

  it("offers no guidance without a reject_once option", () => {
    setup(chat([{ ...APPROVAL, options: [{ option_id: "allow", label: "Allow once", kind: "allow_once" }, { option_id: "never", label: "Always deny", kind: "reject_always" }] }], { status: "needs_you" }));
    const card = screen.getByRole("article", { name: "Run du -sh ~/.cache" });
    expect(within(card).getAllByRole("button").map((button) => button.textContent)).toEqual(["Allow once", "Always deny"]);
  });

  it("asks each question with its options or a text box, answers them all at once, then shows each answer", async () => {
    const { actions, setState } = setup(chat([USER, QUESTION], { status: "needs_you" }));
    const card = screen.getByRole("article", { name: "2 questions" });
    const answer = within(card).getByRole("button", { name: "Answer" });
    expect(answer).toBeDisabled();
    fireEvent.click(within(card).getByRole("radio", { name: "/tmp" }));
    flush();
    expect(answer).toBeDisabled();
    fireEvent.input(within(card).getByRole("textbox", { name: "Anything to keep?" }), { target: { value: " The npm cache " } });
    flush();
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(answer);
    expect(actions.answer).toHaveBeenCalledWith("q1", { answers: ["tmp", "The npm cache"] });
    setState(chat([USER, { ...QUESTION, status: "answered", answers: ["tmp", "The npm cache"] }]));
    flush();
    expect(within(card).queryByRole("radio")).toBeNull();
    expect(within(card).getAllByRole("definition").map((value) => value.textContent)).toEqual(["/tmp", "The npm cache"]);
  });

  it("titles a single question by its text and says when a question went unanswered", () => {
    setup(chat([{ ...QUESTION, questions: [WHICH], status: "cancelled" }]));
    const card = screen.getByRole("article", { name: "Which folder first?" });
    expect(within(card).getByRole("definition")).toHaveTextContent("No answer");
    expect(within(card).getByRole("status")).toHaveTextContent("Not answered, so the agent took it as denied.");
  });

  it("draws a proposal as a plain card without renderProposal", () => {
    const proposal: ChatItem = { kind: "proposal", id: "r1", title: "Add 3 folders", body: "They hold 2 GB of caches.", target: "selection" };
    setup(chat([proposal]));
    expect(screen.getByRole("article", { name: "Add 3 folders" })).toHaveTextContent("ProposalAdd 3 foldersThey hold 2 GB of caches.");
  });

  it("hands renderProposal the proposal", () => {
    const proposal: ChatItem = { kind: "proposal", id: "r1", title: "Add 3 folders", body: "They hold 2 GB of caches.", target: "selection" };
    setup(chat([proposal]), { renderProposal: (item) => <button type="button" data-target={item().target}>{item().title}</button> });
    expect(screen.getByRole("button", { name: "Add 3 folders" })).toHaveAttribute("data-target", "selection");
  });

  it("while idle, sends with Enter, and has no working line or Stop", () => {
    const { actions, box, type } = setup(chat([USER]));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    type("  Check ~/Library too ");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(actions.send).toHaveBeenCalledWith("Check ~/Library too");
    flush();
    expect(box).toHaveValue("");
  });

  it("draws its header, the composer's placeholder and both toolbars, and one send button that turns into Stop while a turn runs", async () => {
    const { box, setState } = setup(chat([USER]), {
      header: <h2>Ask Trubbish</h2>,
      placeholder: "Ask about your disk or memory…",
      composerToolbar: <button type="button">Auto</button>,
      composerToolbarEnd: <button type="button">Opus 5.5</button>,
    });
    expect(screen.getByRole("heading", { name: "Ask Trubbish" }).closest(".sc-chat-header")).not.toBeNull();
    expect(box).toHaveAttribute("placeholder", "Ask about your disk or memory…");
    const bar = document.querySelector(".sc-composer-bar")!;
    expect([...bar.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Auto", "Opus 5.5", "Send"]);
    setState(chat([USER], { status: "running" }));
    flush();
    expect([...bar.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Auto", "Opus 5.5", "Stop"]);
    expect(await axeViolations()).toEqual([]);
  });

  it("draws a ContextRing from state.context just left of composerToolbarEnd, empty at 0 used, and none while context is null", () => {
    const { setState } = setup(chat([USER]), { composerToolbarEnd: <button type="button">Opus 5.5</button> });
    const end = document.querySelector(".sc-composer-toolbar-end")!;
    expect(screen.queryByRole("button", { name: /^Context/ })).toBeNull();
    setState(chat([USER], { context: { used: 312_000, window: 1_000_000, compacts_at: 500_000, last_turn: null, turns_total: NO_TOKENS } }));
    flush();
    const ring = screen.getByRole("button", { name: "Context: 312k of 500k tokens before it compacts" });
    expect([...end.children].map((child) => child.querySelector("button")?.getAttribute("aria-label") ?? child.textContent)).toEqual(["Context: 312k of 500k tokens before it compacts", "Opus 5.5"]);
    expect(ring.parentElement?.parentElement).toBe(end);
    setState(chat([USER], { context: { used: 0, window: 1_000_000, compacts_at: 500_000, last_turn: null, turns_total: NO_TOKENS } }));
    flush();
    expect(screen.getByRole("button", { name: "Context: 0 of 500k tokens before it compacts" })).toBeInTheDocument();
  });

  it("offers contextBudgets in the ring's popover and calls onContextBudget, with the last turn's tokens from state.context", async () => {
    const onContextBudget = vi.fn();
    const context = { used: 312_000, window: 1_000_000, compacts_at: 500_000, last_turn: { input: 18_000, cache_read: 290_000, cache_write: 4_000, output: 2_000 }, turns_total: { input: 18_000, cache_read: 290_000, cache_write: 4_000, output: 2_000 } };
    setup(chat([USER], { context }), { contextBudgets: [200_000, 500_000], contextBudget: 500_000, onContextBudget });
    fireEvent.click(screen.getByRole("button", { name: /^Context/ }));
    const popover = await screen.findByRole("dialog", { name: "Context" });
    expect(popover).toHaveTextContent("Last turn: 290k read from cache · 18k new · 4k written to cache · 2k output");
    expect(within(popover).getByRole("radio", { name: "500k" })).toBeChecked();
    fireEvent.click(within(popover).getByRole("radio", { name: "200k" }));
    expect(onContextBudget).toHaveBeenCalledExactlyOnceWith(200_000);
  });

  it("draws an empty ring before any turn reports when it offers contextBudgets, Compacts at already in its popover", async () => {
    const onContextBudget = vi.fn();
    setup(chat([]), { contextBudgets: [200_000, 500_000], contextDefaultBudget: 500_000, onContextBudget });
    fireEvent.click(screen.getByRole("button", { name: "Context: no turn has reported yet" }));
    const popover = await screen.findByRole("dialog", { name: "Context" });
    expect(popover).toHaveTextContent("No turn has reported its context yet.");
    fireEvent.click(within(popover).getByRole("radio", { name: "200k" }));
    expect(onContextBudget).toHaveBeenCalledExactlyOnceWith(200_000);
    expect(within(popover).getByRole("radio", { name: "Default (500k)" })).toBeInTheDocument();
  });

  it("puts a message back in the composer when its send fails, before anything typed since", async () => {
    const { actions, box, type } = setup(chat([USER]));
    let fail!: (error: Error) => void;
    actions.send.mockReturnValueOnce(new Promise((_, reject) => (fail = reject))).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    type("What can go?");
    fireEvent.keyDown(box, { key: "Enter" });
    flush();
    expect(box).toHaveValue("");
    type("And ~/Library?");
    fail(new Error("the plugin isn't running"));
    await settled();
    expect(box).toHaveValue("What can go?\n\nAnd ~/Library?");
    // A send that resolves to false fails too; one that resolves to anything else empties the box.
    type("Sum it up");
    fireEvent.keyDown(box, { key: "Enter" });
    await settled();
    expect(box).toHaveValue("Sum it up");
    fireEvent.keyDown(box, { key: "Enter" });
    await settled();
    expect(box).toHaveValue("");
    expect(actions.send.mock.calls).toEqual([["What can go?"], ["Sum it up"], ["Sum it up"]]);
  });

  it("puts a steered message back when steering fails", async () => {
    const { actions, box, type } = setup(chat([USER], { status: "running" }));
    actions.steer.mockImplementationOnce(() => {
      throw new Error("no turn to steer");
    });
    type("Skip ~/Downloads");
    fireEvent.keyDown(box, { key: "Enter" });
    await settled();
    expect(actions.steer).toHaveBeenCalledWith({ text: "Skip ~/Downloads" });
    expect(box).toHaveValue("Skip ~/Downloads");
  });

  it.each<[ChatStatus, string]>([
    ["waiting", "Starting…"],
    ["running", "Working…"],
    ["needs_you", "Waiting for you"],
  ])("while %s, says %s; Enter steers, ⌘↵ queues, and Esc stops", (status, words) => {
    const { actions, box, type } = setup(chat([USER], { status }));
    expect(screen.getByRole("status")).toHaveTextContent(words);
    type("Skip ~/Downloads");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(actions.steer).toHaveBeenCalledWith({ text: "Skip ~/Downloads" });
    type("Then sum it up");
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(actions.send).toHaveBeenCalledWith("Then sum it up");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(actions.stop).toHaveBeenCalledTimes(1);
  });

  it("while stopping, says so and turns Stop off", () => {
    const { actions, box } = setup(chat([USER], { status: "stopping" }));
    expect(screen.getByRole("status")).toHaveTextContent("Stopping…");
    expect(screen.getByRole("button", { name: "Stop" })).toBeDisabled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(actions.stop).not.toHaveBeenCalled();
  });

  it("points at the approvals and questions waiting, named as such, and the button moves the focus to the first", () => {
    const { setState } = setup(chat([USER, APPROVAL, QUESTION], { status: "needs_you" }));
    Element.prototype.scrollIntoView ??= () => {};
    fireEvent.click(screen.getByRole("button", { name: "1 approval and 1 question waiting" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Deny" }));
    const second = { ...APPROVAL, id: "p2" } as ChatItem;
    setState(chat([USER, APPROVAL, second], { status: "needs_you" }));
    flush();
    expect(screen.getByRole("button", { name: "2 approvals waiting" })).toBeInTheDocument();
    setState(chat([USER, QUESTION], { status: "needs_you" }));
    flush();
    expect(screen.getByRole("button", { name: "1 question waiting" })).toBeInTheDocument();
  });

  it("writes an MCP tool's name in a step as its server and the tool in words, the name kept in the tooltip", () => {
    setup(chat([USER, step("s1", "mcp__golem__experiment_new", "completed"), step("s2", "Called mcp__cua__get-window_state", "completed"), step("s3", "Read mcp__notes.txt", "completed")]));
    fireEvent.click(screen.getByRole("button", { name: /3 steps/ }));
    flush();
    const titles = [...document.querySelectorAll(".sc-step-title")];
    expect(titles.map((title) => title.textContent)).toEqual(["golem · experiment new", "Called cua · get window state", "Read mcp__notes.txt"]);
    expect(titles.map((title) => title.getAttribute("title"))).toEqual(["mcp__golem__experiment_new", "Called mcp__cua__get-window_state", null]);
  });

  it("shows the queue with Send now, Edit, and Remove, and a held queue with Resume", async () => {
    const { actions, setState } = setup(chat([USER], { status: "running", queue: [{ id: "m1", text: "Then sum it up" }] }));
    const queue = screen.getByRole("region", { name: "Queued messages" });
    expect(within(queue).queryByText(/Queue paused/)).toBeNull();
    fireEvent.click(within(queue).getByRole("button", { name: "Send now" }));
    expect(actions.steer).toHaveBeenCalledWith({ queued: "m1" });
    fireEvent.click(within(queue).getByRole("button", { name: "Remove" }));
    expect(actions.queueRemove).toHaveBeenCalledWith("m1");
    fireEvent.click(within(queue).getByRole("button", { name: "Edit" }));
    flush();
    fireEvent.input(within(queue).getByRole("textbox", { name: "Queued message" }), { target: { value: "Then sum it up in GB" } });
    flush();
    fireEvent.click(within(queue).getByRole("button", { name: /Save/ }));
    flush();
    expect(actions.queueEdit).toHaveBeenCalledWith("m1", "Then sum it up in GB");
    expect(within(queue).queryByRole("textbox")).toBeNull();
    setState(chat([USER, { kind: "ended", id: "e1", reason: "interrupted", error: null }], { queue: [{ id: "m1", text: "Then sum it up" }], queue_held: true }));
    flush();
    expect(within(queue).getByText(/Queue paused until you resume it/)).toBeInTheDocument();
    fireEvent.click(within(queue).getByRole("button", { name: "Resume" }));
    expect(actions.queueResume).toHaveBeenCalledTimes(1);
    expect(await axeViolations()).toEqual([]);
  });

  it("shows the empty slot without items", () => {
    setup(chat([]), { empty: <p>Ask what takes the space.</p> });
    expect(screen.getByRole("log", { name: "Conversation" })).toHaveTextContent("Ask what takes the space.");
  });

  it("refuses a format it doesn't read with an error, instead of misreading it", () => {
    const actions = { send: vi.fn(), steer: vi.fn(), stop: vi.fn(), answer: vi.fn(), queueEdit: vi.fn(), queueRemove: vi.fn(), queueResume: vi.fn() };
    render(() => <AgentChat state={{ ...chat([USER]), format: 2 }} actions={actions} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Can't show this chat: it's in format 2, and this page reads format 1. Update the page.");
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("agentChat.gen.ts", () => {
  // scripts/sync-chat-format.mjs copies eevee-chat's bindings at a commit under a header naming it
  // and the copied text's SHA-256; an edit by hand changes the text, not the SHA-256.
  it("is eevee-chat's chat-format.ts as copied at the commit its header names", () => {
    const [commit, from, sha, ...rest] = readFileSync("src/chat/agentChat.gen.ts", "utf8").split("\n");
    expect(commit).toMatch(/^\/\/ Copied from eevee's crates\/eevee-chat\/bindings\/chat-format\.ts at commit [0-9a-f]{40}$/);
    expect(from).toBe("// (github.com/mattliu-mygit/rust-eevee) by scripts/sync-chat-format.mjs; don't edit.");
    const recorded = /^\/\/ SHA-256 of the copied text below: ([0-9a-f]{64})$/.exec(sha)?.[1];
    expect(createHash("sha256").update(rest.join("\n")).digest("hex")).toBe(recorded);
  });
});

/** n user messages, "Message 1" the oldest, each its own row. */
const messages = (n: number, from = 1): ChatItem[] => Array.from({ length: n }, (_, index) => ({ kind: "user", id: `m${from + index}`, text: `Message ${from + index}`, at: Date.UTC(2026, 0, 5, 9, 0, index) }));
const drawnTexts = () => screen.queryAllByRole("article", { name: "Your message" }).map((article) => article.textContent);

describe("AgentChat's window", () => {
  it("draws the newest 80 rows, and 80 older ones at a time from Show older messages, until every row is drawn", async () => {
    setup(chat(messages(200)));
    expect(drawnTexts()).toHaveLength(80);
    expect(drawnTexts()[0]).toContain("Message 121");
    expect(drawnTexts().at(-1)).toContain("Message 200");
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    await settled();
    expect(drawnTexts()).toHaveLength(160);
    expect(drawnTexts()[0]).toContain("Message 41");
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    await settled();
    expect(drawnTexts()).toHaveLength(200);
    expect(screen.queryByRole("button", { name: "Show older messages" })).toBeNull();
  });

  it("draws windowSize rows at a time", () => {
    setup(chat(messages(30)), { windowSize: 10 });
    expect(drawnTexts()).toHaveLength(10);
    expect(drawnTexts()[0]).toContain("Message 21");
  });

  it("keeps the rows drawn while the reader reads above the end, as new ones arrive, and goes back to the newest at the end", () => {
    const { setState } = setup(chat(messages(100)), { windowSize: 10 });
    const scroller = screen.getByRole("log", { name: "Conversation" });
    let top = 500;
    Object.defineProperty(scroller, "scrollTop", { configurable: true, get: () => top, set: (value: number) => (top = value) });
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 200 });
    // The thread saw the end at 800; the reader scrolls up to 300.
    fireEvent.scroll(scroller);
    top = 300;
    fireEvent.scroll(scroller);
    flush();
    setState(chat(messages(105)));
    flush();
    expect(drawnTexts()).toHaveLength(15);
    expect(drawnTexts()[0]).toContain("Message 91");
    top = 800;
    fireEvent.scroll(scroller);
    flush();
    expect(drawnTexts()).toHaveLength(10);
    expect(drawnTexts()[0]).toContain("Message 96");
  });

  it("with hasOlder, asks onLoadOlder for older items once every item passed is drawn, and draws the ones it passed in front", async () => {
    let finish!: () => void;
    const onLoadOlder = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const [hasOlder, setHasOlder] = createSignal(true);
    const [state, setState] = createSignal(chat(messages(10, 101)));
    const actions = { send: vi.fn(), steer: vi.fn(), stop: vi.fn(), answer: vi.fn(), queueEdit: vi.fn(), queueRemove: vi.fn(), queueResume: vi.fn() };
    render(() => <AgentChat state={state()} actions={actions} windowSize={30} hasOlder={hasOlder()} onLoadOlder={onLoadOlder} />);
    expect(drawnTexts()).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    flush();
    expect(onLoadOlder).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Loading older messages…" })).toBeDisabled();
    // The page reads the 100 items before the oldest and passes them in front.
    setState(chat([...messages(100, 1), ...messages(10, 101)]));
    flush();
    // Until onLoadOlder ends, the items passed in front aren't drawn.
    expect(drawnTexts()).toHaveLength(10);
    finish();
    await settled();
    expect(drawnTexts()).toHaveLength(40);
    expect(drawnTexts()[0]).toContain("Message 71");
    // Older items held but not drawn come first, without asking the page.
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    await settled();
    expect(drawnTexts()).toHaveLength(70);
    expect(onLoadOlder).toHaveBeenCalledOnce();
    setHasOlder(false);
    for (const count of [100, 110]) {
      fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
      await settled();
      expect(drawnTexts()).toHaveLength(count);
    }
    expect(screen.queryByRole("button", { name: /older messages/ })).toBeNull();
  });

  it("draws older items that end with a step joining the run of steps it held first", async () => {
    let finish!: () => void;
    const onLoadOlder = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const [state, setState] = createSignal(chat([step("s11", "Read cache.go", "completed"), ...messages(9, 12)]));
    const actions = { send: vi.fn(), steer: vi.fn(), stop: vi.fn(), answer: vi.fn(), queueEdit: vi.fn(), queueRemove: vi.fn(), queueResume: vi.fn() };
    render(() => <AgentChat state={state()} actions={actions} windowSize={10} hasOlder onLoadOlder={onLoadOlder} />);
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    flush();
    // The batch ends with a step, which joins s11's run, now under s10's id.
    setState(chat([...messages(9, 1), step("s10", "Search cache", "completed"), step("s11", "Read cache.go", "completed"), ...messages(9, 12)]));
    finish();
    await settled();
    expect(drawnTexts()).toHaveLength(18);
    expect(drawnTexts()[0]).toContain("Message 1");
  });

  it("offers older items again after onLoadOlder fails", async () => {
    const onLoadOlder = vi.fn(() => Promise.reject(new Error("offline")));
    setup(chat(messages(5)), { hasOlder: true, onLoadOlder });
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    await settled();
    expect(screen.getByRole("button", { name: "Show older messages" })).toBeEnabled();
    expect(drawnTexts()).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show older messages" }));
    await settled();
    expect(onLoadOlder).toHaveBeenCalledTimes(2);
  });

  it("asks onLoadOlder as the top nears the view, and stops asking when a read passes no older items", async () => {
    const watched: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          watched.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const onLoadOlder = vi.fn(async () => {});
    setup(chat(messages(5)), { hasOlder: true, onLoadOlder });
    // jsdom lays nothing out, so the top of the conversation is at the view's top.
    watched.at(-1)!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    for (let frame = 0; frame < 5; frame += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onLoadOlder).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("draws a waiting request above the drawn rows, with every row after it, when the reader asks for it", () => {
    Element.prototype.scrollIntoView ??= () => {};
    setup(chat([APPROVAL, ...messages(100)]), { windowSize: 10 });
    expect(screen.queryByRole("button", { name: "Deny" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1 approval waiting" }));
    flush();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Deny" }));
    expect(drawnTexts()).toHaveLength(100);
  });
});
