import { fireEvent, screen, within } from "@testing-library/dom";
import { createSignal, flush, For } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { ChatView, type ChatViewStatus } from "./ChatView";
import { Message } from "./Message";
import { axeViolations, render } from "../test/render";
import type { ThreadHandle } from "./Thread";

type Item = { id: number; role: "user" | "assistant"; text: string };

const QUESTION: Item = { id: 1, role: "user", text: "Why does the TTL default to 18?" };
const ANSWER: Item = { id: 2, role: "assistant", text: "It matches the proxy." };

/** The composer's required props, for tests about the rest. */
const composer = { value: "", onInput: () => {}, onSubmit: () => {} };

describe("ChatView", () => {
  it("draws the conversation the app passes in a log named Conversation", async () => {
    const [items, setItems] = createSignal<Item[]>([]);
    render(() => (
      <ChatView {...composer}>
        <For each={items()} keyed={(item) => item.id} fallback={<p>No messages yet.</p>}>
          {(item) => (
            <Message role={item().role}>
              <p class="sc-plain">{item().text}</p>
            </Message>
          )}
        </For>
      </ChatView>
    ));
    const log = screen.getByRole("log", { name: "Conversation" });
    expect(within(log).getByText("No messages yet.")).toBeInTheDocument();
    setItems([QUESTION, ANSWER]);
    flush();
    expect(screen.queryByText("No messages yet.")).toBeNull();
    expect(within(log).getAllByRole("article")).toHaveLength(2);
    expect(await axeViolations()).toEqual([]);
  });

  it("names the conversation and hands the app the thread's handle", () => {
    let thread: ThreadHandle | undefined;
    render(() => <ChatView thread={{ label: "Auth refactor", ref: (handle) => (thread = handle) }} {...composer} />);
    expect(thread?.element).toBe(screen.getByRole("log", { name: "Auth refactor" }));
  });

  it("shows the status words, and a button to what waits for the user that calls onJump", async () => {
    const onJump = vi.fn();
    const [status, setStatus] = createSignal<ChatViewStatus>({ label: "Codex is working…" });
    render(() => <ChatView status={status()} {...composer} />);
    expect(screen.getByRole("status")).toHaveTextContent("Codex is working…");
    expect(screen.queryByRole("button", { name: /waiting/ })).toBeNull();
    setStatus({ label: "Needs you", attention: { text: "2 requests waiting", onJump } });
    flush();
    expect(screen.getByRole("status")).toHaveTextContent("Needs you");
    fireEvent.click(screen.getByRole("button", { name: "2 requests waiting" }));
    expect(onJump).toHaveBeenCalledTimes(1);
    expect(await axeViolations()).toEqual([]);
    setStatus({ label: null });
    flush();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("button", { name: "2 requests waiting" })).toBeNull();
  });

  it("shows the queue only while it has items, with Send now and Remove", () => {
    const [queued, setQueued] = createSignal<{ id: string; text: string }[]>([]);
    const onSendNow = vi.fn();
    const onRemove = vi.fn();
    render(() => (
      <ChatView
        queue={{ items: queued(), onSendNow, onRemove, editing: null, onEdit: () => {}, onSaveEdit: () => {}, onCancelEdit: () => {} }}
        {...composer}
      />
    ));
    expect(screen.queryByRole("region", { name: "Queued messages" })).toBeNull();
    setQueued([{ id: "q7", text: "Does a test read it?" }]);
    flush();
    const queue = screen.getByRole("region", { name: "Queued messages" });
    expect(within(queue).getByText("Queued · 1")).toBeInTheDocument();
    fireEvent.click(within(queue).getByRole("button", { name: "Send now" }));
    fireEvent.click(within(queue).getByRole("button", { name: "Remove" }));
    expect(onSendNow).toHaveBeenCalledWith("q7");
    expect(onRemove).toHaveBeenCalledWith("q7");
    setQueued([]);
    flush();
    expect(screen.queryByRole("region", { name: "Queued messages" })).toBeNull();
  });

  it("passes the composer's props through: Enter sends while idle, and while running Enter steers, ⌘↵ queues, and Esc stops", () => {
    const [draft, setDraft] = createSignal("");
    const [running, setRunning] = createSignal(false);
    const onSubmit = vi.fn();
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const onStop = vi.fn();
    render(() => (
      <ChatView
        value={draft()}
        onInput={setDraft}
        onSubmit={onSubmit}
        running={running()}
        onSteer={onSteer}
        onQueue={onQueue}
        onStop={running() ? onStop : undefined}
        fieldLabel="Question"
      />
    ));
    const box = screen.getByRole("textbox", { name: "Question" });
    fireEvent.input(box, { target: { value: "Use the cache" } });
    flush();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    setRunning(true);
    flush();
    expect(screen.getByRole("button", { name: "Steer" })).toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSteer).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(box, { key: "Tab" })).toBe(true);
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Esc in a queued message's editor cancels the edit and doesn't stop; Esc in the box then stops, and a panel's Esc skips both", async () => {
    const [editing, setEditing] = createSignal<string | null>("q7");
    const onStop = vi.fn();
    const panelEsc = vi.fn();
    render(() => (
      <div onKeyDown={(event) => event.key === "Escape" && !event.defaultPrevented && panelEsc()}>
        <ChatView
          queue={{ items: [{ id: "q7", text: "Then the docs" }], onRemove: () => {}, editing: editing(), onEdit: setEditing, onSaveEdit: () => {}, onCancelEdit: () => setEditing(null) }}
          {...composer}
          value="Wait"
          running
          onStop={onStop}
        />
      </div>
    ));
    const editor = screen.getByRole("textbox", { name: "Queued message" });
    fireEvent.keyDown(editor, { key: "Escape" });
    flush();
    expect(screen.queryByRole("textbox", { name: "Queued message" })).toBeNull();
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Message" }), { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(panelEsc).not.toHaveBeenCalled();
  });
});
