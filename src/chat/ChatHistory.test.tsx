import { fireEvent, screen, waitFor } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { ChatHistory, NewChatButton, type ChatHistoryProps, type ChatSummary } from "./ChatHistory";
import { axeViolations, cleanup, render } from "../test/render";

const NOW = Date.now();
const ago = (minutes: number) => NOW - minutes * 60_000;
const summary = (id: string, title: string | null, minutes: number, more: Partial<ChatSummary> = {}): ChatSummary => ({
  id,
  title,
  started_at: ago(minutes + 30),
  last_at: ago(minutes),
  ai: "devin",
  model: "opus-medium",
  status: "idle",
  messages: 4,
  ...more,
});

/** Out of order on purpose: the list sorts them newest first. */
const CHATS = [
  summary("c2", "What fills ~/Library?", 180, { ai: "claude", model: null }),
  summary("c1", "Clean the cargo targets", 5, { status: "running" }),
  summary("c3", null, 3 * 24 * 60),
];

function setup(more: Partial<ChatHistoryProps> = {}) {
  const onOpen = vi.fn();
  render(() => <ChatHistory chats={CHATS} current="c2" onOpen={onOpen} ais={[{ id: "devin", label: "Devin" }, { id: "claude", label: "Claude Code" }]} {...more} />);
  const trigger = screen.getByRole("button", { name: "Chat history" });
  const open = async () => {
    fireEvent.click(trigger);
    flush();
    const search = screen.getByRole("combobox", { name: "Search chats" });
    await waitFor(() => expect(search).toHaveFocus());
    return search;
  };
  /** A key in the search box, and the update it makes. */
  const press = (search: HTMLElement, key: string) => {
    fireEvent.keyDown(search, { key });
    flush();
  };
  const options = () => screen.getAllByRole("option");
  const active = () => screen.getAllByRole("option").find((option) => option.getAttribute("aria-selected") === "true");
  return { onOpen, trigger, open, press, options, active };
}

describe("ChatHistory", () => {
  it("opens from its clock button: newest first, each with its title, time, AI and model, a dot and words while running", async () => {
    const { trigger, open, options } = setup();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();
    await open();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "Chat history" })).toBeInTheDocument();
    expect(options().map((option) => option.textContent)).toEqual([
      "Clean the cargo targetsRunning · 5 min · Devin · Opus Medium",
      "What fills ~/Library?Open3 h · Claude Code",
      "New chat3 d · Devin · Opus Medium",
    ]);
    // The dot says nothing the words beside it don't.
    expect(options()[0].querySelector(".pt-status-dot")).toHaveAttribute("aria-hidden", "true");
    expect(options()[1].querySelector(".pt-status-dot")).toBeNull();
    expect(await axeViolations()).toEqual([]);
  });

  it("starts on the current chat; ↑ and ↓ move, Enter opens and gives the focus back to the button", async () => {
    const { trigger, open, press, active, onOpen } = setup();
    const search = await open();
    expect(active()).toHaveTextContent("What fills ~/Library?");
    expect(search).toHaveAttribute("aria-activedescendant", active()!.id);
    press(search, "ArrowDown");
    expect(active()).toHaveTextContent("New chat");
    press(search, "ArrowDown");
    expect(active()).toHaveTextContent("New chat");
    press(search, "ArrowUp");
    press(search, "ArrowUp");
    expect(active()).toHaveTextContent("Clean the cargo targets");
    press(search, "Enter");
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("c1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("closes on Esc, and on a press outside, without opening a chat; it opens again with the search cleared", async () => {
    const { trigger, open, press, options, onOpen } = setup();
    const search = await open();
    fireEvent.input(search, { target: { value: "library" } });
    flush();
    press(search, "Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(await open()).toHaveValue("");
    expect(options()).toHaveLength(3);
    fireEvent.pointerDown(document.body);
    flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("without onSearch, matches titles itself; a click opens a chat", async () => {
    const { open, options, onOpen } = setup();
    const search = await open();
    fireEvent.input(search, { target: { value: "library" } });
    flush();
    expect(options().map((option) => option.textContent)).toEqual(["What fills ~/Library?Open3 h · Claude Code"]);
    fireEvent.input(search, { target: { value: "nothing like it" } });
    flush();
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(screen.getByText("No chats match.")).toBeInTheDocument();
    fireEvent.input(search, { target: { value: "" } });
    flush();
    fireEvent.click(options()[2]);
    flush();
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("c3");
  });

  it("with onSearch, hands it the query and draws the chats it is given; Load more pages while not loading", async () => {
    const [chats, setChats] = createSignal(CHATS);
    const [loading, setLoading] = createSignal(false);
    const onSearch = vi.fn((query: string) => {
      setLoading(true);
      setChats(CHATS.filter((chat) => chat.id === "c3"));
      return query;
    });
    const onMore = vi.fn();
    const { open, options } = setup({
      get chats() {
        return chats();
      },
      get loading() {
        return loading();
      },
      onSearch,
      onMore,
    });
    const search = await open();
    fireEvent.input(search, { target: { value: "cargo" } });
    flush();
    expect(onSearch).toHaveBeenCalledExactlyOnceWith("cargo");
    // The caller's list stands, even where its titles don't hold the words.
    expect(options().map((option) => option.textContent)).toEqual(["New chat3 d · Devin · Opus Medium"]);
    expect(screen.getByRole("status")).toHaveTextContent("Loading chats…");
    const more = screen.getByRole("button", { name: "Load more" });
    expect(more).toBeDisabled();
    setLoading(false);
    flush();
    fireEvent.click(more);
    expect(onMore).toHaveBeenCalledOnce();
  });

  it("names the AIs and models in words: eevee-chat's AIs and the model ids by default, or modelLabel's words", async () => {
    const chats = [
      summary("m1", "One", 1, { ai: "codex", model: "gpt-6-sol-high-priority" }),
      summary("m2", "Two", 2, { ai: "claude", model: "claude-opus-5-5-medium-fast" }),
      summary("m3", "Three", 3, { ai: "goose", model: "o3" }),
    ];
    const { open, options } = setup({ chats, ais: undefined });
    await open();
    expect(options().map((option) => option.textContent)).toEqual(["One1 min · Codex · GPT-6 Sol High Priority", "Two2 min · Claude Code · Claude Opus 5.5 Medium Fast", "Three3 min · goose · O3"]);
    cleanup();
    const modelLabel = vi.fn((ai: string, model: string) => `${model} on ${ai}`);
    const again = setup({ chats: chats.slice(0, 1), modelLabel });
    await again.open();
    expect(again.options()[0]).toHaveTextContent("One1 min · Codex · gpt-6-sol-high-priority on codex");
  });

  it("opens under its button or over it, whichever has more room, no taller than that room, the open chat in view", async () => {
    const shown = vi.fn();
    // jsdom lays nothing out and has no scrollIntoView.
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      shown(this.textContent);
    };
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(600);
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(800);
    const place = (top: number) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ x: 700, y: top, width: 28, height: 28 }));
    try {
      // A button at the top of a 600-pixel window: under it, 600 − 48 − 4 − 8 = 540 pixels.
      place(20);
      const first = setup();
      await first.open();
      const panel = screen.getByRole("dialog");
      expect([panel.style.top, panel.style.bottom, panel.style.maxBlockSize]).toEqual(["52px", "", "540px"]);
      await waitFor(() => expect(shown).toHaveBeenCalledWith(expect.stringMatching(/^What fills ~\/Library\?Open/)));
      cleanup();
      // Near the bottom, over it: 500 − 4 − 8 = 488 pixels, its bottom 4 pixels over the button's top.
      place(500);
      await setup().open();
      const over = screen.getByRole("dialog");
      expect([over.style.top, over.style.bottom, over.style.maxBlockSize]).toEqual(["", "104px", "488px"]);
    } finally {
      vi.restoreAllMocks();
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  it("names its search box searchLabel, such as for a product whose chats are requests", async () => {
    render(() => <ChatHistory chats={CHATS} onOpen={() => {}} label="Your requests" searchLabel="Search requests" />);
    fireEvent.click(screen.getByRole("button", { name: "Your requests" }));
    flush();
    const search = screen.getByRole("combobox", { name: "Search requests" });
    expect(search).toHaveAttribute("placeholder", "Search requests");
  });

  it("takes its other words as props, for a product whose chats are requests", () => {
    const [loading, setLoading] = createSignal(true);
    const [chats, setChats] = createSignal<ChatSummary[]>([]);
    render(() => (
      <ChatHistory
        chats={chats()}
        loading={loading()}
        onOpen={() => {}}
        label="Your requests"
        listLabel="Requests"
        loadingLabel="Loading requests…"
        emptyLabel="No requests yet."
        noMatchLabel="No requests match."
        untitledLabel="New request"
      />
    ));
    fireEvent.click(screen.getByRole("button", { name: "Your requests" }));
    flush();
    expect(screen.getByRole("listbox", { name: "Requests" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading requests…");
    setLoading(false);
    flush();
    expect(screen.getByText("No requests yet.")).toBeInTheDocument();
    fireEvent.input(screen.getByRole("combobox"), { target: { value: "disk" } });
    flush();
    expect(screen.getByText("No requests match.")).toBeInTheDocument();
    fireEvent.input(screen.getByRole("combobox"), { target: { value: "" } });
    setChats([summary("r1", null, 3)]);
    flush();
    expect(screen.getByRole("option")).toHaveTextContent("New request");
  });

  it("NewChatButton is a plus button named New chat", async () => {
    const onClick = vi.fn();
    render(() => <NewChatButton onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });
});
