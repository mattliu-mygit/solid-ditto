import { createMemo, createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { IconButton, type IconButtonProps } from "../Button";
import { HistoryIcon, PlusIcon } from "../icons";
import { StatusDot } from "../StatusDot";
import { formatAgo } from "../time";
import type { ChatStatus } from "./AgentChat";
import type { ChatSummary as GenChatSummary } from "./agentChat.gen";
import { readableModel } from "./names";

/** One past chat, as eevee-chat's chat list returns it. */
export type ChatSummary = GenChatSummary;

export interface ChatHistoryProps {
  /** The chats loaded so far, in any order; the list draws them newest first. */
  chats: readonly ChatSummary[];
  /** The id of the chat on screen, marked in the list. */
  current?: string;
  /** The user picked a chat. The list closes and the focus goes back to its button. */
  onOpen(id: string): void;
  /** Called with the search box's text on each change; the caller passes the matching `chats`. Without it, the list matches titles itself. */
  onSearch?(query: string): void;
  /** Load the next page of older chats. Pass it only while there are more; the list shows "Load more" while it is set. */
  onMore?(): void;
  /** A search or a page is loading: the list says so and "Load more" waits. */
  loading?: boolean;
  /** The AIs' names, as AgentPicker takes them. Default: "Claude Code", "Codex", and "Devin" for claude, codex, and devin, and the id for another. */
  ais?: readonly { id: string; label: string }[];
  /** A chat's model in words, such as from the AI's model list. Default: the id in words, so claude-opus-5-5-medium reads "Claude Opus 5.5 Medium". */
  modelLabel?(ai: string, model: string): string;
  /** The button's and the list's accessible name. Default "Chat history". */
  label?: string;
  /** The search box's accessible name and placeholder, such as "Search requests" where a chat is a request. Default "Search chats". */
  searchLabel?: string;
  /** The list's accessible name. Default "Chats". */
  listLabel?: string;
  /** What the list says while a search or a page loads. Default "Loading chats…". */
  loadingLabel?: string;
  /** What the list says with no chats. Default "No chats yet.". */
  emptyLabel?: string;
  /** What the list says when no chat matches the search. Default "No chats match.". */
  noMatchLabel?: string;
  /** A chat's title while it has none. Default "New chat". */
  untitledLabel?: string;
  class?: string;
}

/** Statuses whose chat has a turn going: the list draws them with a dot and the words. */
const ACTIVE: Partial<Record<ChatStatus, { dot: "running" | "attention"; words: string }>> = {
  waiting: { dot: "running", words: "Starting" },
  running: { dot: "running", words: "Running" },
  stopping: { dot: "running", words: "Stopping" },
  needs_you: { dot: "attention", words: "Waiting for you" },
};

/** The AIs eevee-chat runs, by name, for when the caller passes no `ais`. */
const AI_NAMES: Record<string, string> = { claude: "Claude Code", codex: "Codex", devin: "Devin" };

/** Room left between the panel and the window's edges, in pixels. */
const EDGE = 8;
/** Room between the panel and its button, in pixels. */
const GAP = 4;
const px = (value: number | undefined) => (value === undefined ? undefined : `${value}px`);

/**
 * A clock button for a chat's header that opens the past chats: a search box over a list, newest
 * first, each with its title, how long ago it last spoke, its AI and model, and a dot and words
 * ("Running", "Waiting for you") while a turn runs. The focus stays in the search box: ↑ and ↓ move through the list, Enter opens the chat, and
 * Esc closes the list and gives the focus back to the button, as does a click outside it. The list
 * is fixed to the window, so a pane that scrolls or clips its content doesn't cut it: under the
 * button, or over it when there is more room above, no taller than the room, with the open chat in
 * view.
 */
export function ChatHistory(props: ChatHistoryProps) {
  const panelId = createUniqueId();
  const listId = createUniqueId();
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const [now, setNow] = createSignal(Date.now());
  const [place, setPlace] = createSignal<{ top?: number; bottom?: number; left: number; width: number; height: number }>({ top: 0, left: 0, width: 0, height: 0 });
  let root: HTMLSpanElement | undefined;
  let trigger: HTMLButtonElement | undefined;
  let search: HTMLInputElement | undefined;

  const label = () => props.label ?? "Chat history";
  const shown = createMemo(() => {
    const words = query().trim().toLowerCase();
    const matching = props.onSearch || !words ? props.chats : props.chats.filter((chat) => title(chat, props.untitledLabel).toLowerCase().includes(words));
    return [...matching].sort((a, b) => b.last_at - a.last_at);
  });
  const optionId = (index: number) => `${listId}-${index}`;
  const aiLabel = (ai: string) => props.ais?.find((known) => known.id === ai)?.label ?? AI_NAMES[ai] ?? ai;
  // The AI and the model, each when the chat's settings name it: " · Devin · Claude Opus 5.5 Medium".
  const runsOn = (chat: ChatSummary) => {
    const ai = chat.ai === null ? "" : ` · ${aiLabel(chat.ai)}`;
    const model = chat.model === null ? "" : ` · ${(chat.ai !== null && props.modelLabel?.(chat.ai, chat.model)) || readableModel(chat.model)}`;
    return ai + model;
  };

  // Under the button, or over it when there is more room above, its end edge on the button's, kept
  // inside the window: no taller than the room on its side, its list scrolling.
  const measure = () => {
    if (!trigger) return;
    const box = trigger.getBoundingClientRect();
    const width = Math.min(352, window.innerWidth - 2 * EDGE);
    const left = Math.min(Math.max(EDGE, box.right - width), window.innerWidth - EDGE - width);
    const [below, above] = [window.innerHeight - box.bottom - GAP - EDGE, box.top - GAP - EDGE];
    setPlace(below >= above ? { top: box.bottom + GAP, left, width, height: below } : { bottom: window.innerHeight - box.top + GAP, left, width, height: above });
  };
  const show = () => {
    measure();
    setNow(Date.now());
    const index = shown().findIndex((chat) => chat.id === props.current);
    setActive(Math.max(0, index));
    setOpen(true);
    requestAnimationFrame(() => {
      search?.focus();
      // The open chat, in view.
      document.getElementById(optionId(active()))?.scrollIntoView?.({ block: "nearest" });
    });
  };
  // Each opening starts from the whole list, so a search from before doesn't hide chats.
  const close = (refocus: boolean) => {
    setOpen(false);
    if (query()) {
      setQuery("");
      props.onSearch?.("");
    }
    if (refocus) trigger?.focus();
  };
  const pick = (chat: ChatSummary) => {
    close(true);
    props.onOpen(chat.id);
  };
  const move = (index: number) => {
    const count = shown().length;
    if (count === 0) return;
    const next = Math.min(Math.max(0, index), count - 1);
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView?.({ block: "nearest" });
  };

  // A press outside the button and the list closes it, leaving the focus where the press puts it;
  // the window resizing or a scroller moving puts it back under the button.
  onSettled(() => {
    const outside = (event: PointerEvent) => {
      if (open() && root && !root.contains(event.target as Node)) close(false);
    };
    const replace = () => open() && measure();
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", replace);
    window.addEventListener("scroll", replace, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", replace);
      window.removeEventListener("scroll", replace, true);
    };
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(active() + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chat = shown()[active()];
      if (chat) pick(chat);
    }
  };

  return (
    <span
      ref={(element: HTMLSpanElement) => (root = element)}
      class={["sc-history-root", props.class]}
      onFocusOut={(event) => {
        // Tab past the last control closes the list.
        const to = event.relatedTarget as Node | null;
        if (open() && to && root && !root.contains(to)) close(false);
      }}
    >
      <IconButton
        ref={(element: HTMLButtonElement) => (trigger = element)}
        label={label()}
        aria-haspopup="dialog"
        aria-expanded={open() ? "true" : "false"}
        aria-controls={open() ? panelId : undefined}
        onClick={() => (open() ? close(true) : show())}
      >
        <HistoryIcon />
      </IconButton>
      <Show when={open()}>
        <div
          id={panelId}
          role="dialog"
          aria-label={label()}
          class="sc-history"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.isComposing) return;
            event.preventDefault();
            close(true);
          }}
          style={{ top: px(place().top), bottom: px(place().bottom), left: `${place().left}px`, "inline-size": `${place().width}px`, "max-block-size": `${place().height}px` }}
        >
          <input
            ref={(element: HTMLInputElement) => (search = element)}
            type="search"
            class="sc-history-search"
            role="combobox"
            aria-label={props.searchLabel ?? "Search chats"}
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={shown().length > 0 ? optionId(active()) : undefined}
            placeholder={props.searchLabel ?? "Search chats"}
            value={query()}
            onInput={(event) => {
              const text = event.currentTarget.value;
              setQuery(text);
              setActive(0);
              props.onSearch?.(text);
            }}
            onKeyDown={onKeyDown}
          />
          <ul id={listId} role="listbox" aria-label={props.listLabel ?? "Chats"} class="sc-history-list">
            <For each={shown()} keyed={(chat) => chat.id}>
              {(chat, index) => {
                const running = () => ACTIVE[chat().status];
                return (
                  <li
                    id={optionId(index())}
                    role="option"
                    aria-selected={active() === index() ? "true" : "false"}
                    class="sc-history-item"
                    data-current={chat().id === props.current ? "" : undefined}
                    // The press keeps the focus in the search box, so the list stays a combobox's.
                    onPointerDown={(event) => event.preventDefault()}
                    onPointerMove={() => setActive(index())}
                    onClick={() => pick(chat())}
                  >
                    <span class="sc-history-title">
                      <Show when={running()}>{(on) => <StatusDot status={on().dot} />}</Show>
                      <span class="sc-history-name">{title(chat(), props.untitledLabel)}</span>
                      <Show when={chat().id === props.current}>
                        <span class="sc-history-current">Open</span>
                      </Show>
                    </span>
                    <span class="sc-history-meta">
                      {/* The dot's status in words too, so it isn't told by color alone. */}
                      <Show when={running()}>{(on) => <>{on().words} · </>}</Show>
                      <time datetime={new Date(chat().last_at).toISOString()}>{formatAgo(chat().last_at, now())}</time>
                      {runsOn(chat())}
                    </span>
                  </li>
                );
              }}
            </For>
          </ul>
          <Show when={shown().length === 0 && !props.loading}>
            <p class="sc-history-empty">{query().trim() ? (props.noMatchLabel ?? "No chats match.") : (props.emptyLabel ?? "No chats yet.")}</p>
          </Show>
          {/* On the page while empty, so the words it gets are announced. */}
          <p role="status" class="sc-history-status">
            {props.loading ? (props.loadingLabel ?? "Loading chats…") : ""}
          </p>
          <Show when={props.onMore}>
            {(more) => (
              <button type="button" class="sc-link sc-history-more" disabled={props.loading} onClick={() => more()()}>
                Load more
              </button>
            )}
          </Show>
        </div>
      </Show>
    </span>
  );
}

const title = (chat: ChatSummary, untitled = "New chat") => chat.title?.trim() || untitled;

export interface NewChatButtonProps extends Omit<IconButtonProps, "label" | "children"> {
  /** Default "New chat". */
  label?: string;
}

/** A plus button for a chat's header that starts a new chat; pass onClick. */
export function NewChatButton(props: NewChatButtonProps) {
  return (
    <IconButton {...props} label={props.label ?? "New chat"}>
      <PlusIcon />
    </IconButton>
  );
}
