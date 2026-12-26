import { createSignal, omit, onSettled, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";

/** What a Thread lets its app do with the scroller, for apps that place the reading position themselves. */
export interface ThreadHandle {
  /** The scrolling element. */
  readonly element: HTMLDivElement | undefined;
  /** Whether the thread keeps the end in view: true until the reader scrolls up, again once they reach the end. */
  following(): boolean;
  /** Starts following again without scrolling, as before the app adds rows and scrolls itself. */
  follow(): void;
  /** Follows and scrolls to the end now. */
  scrollToEnd(): void;
  /** Scrolls to `top` without the move counting as the reader scrolling up, as when restoring a position. */
  scrollTo(top: number): void;
}

export interface ThreadProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "ref" | "children" | "onScroll"> {
  /** The scroller's accessible name, such as "Conversation". */
  label: string;
  children?: JSX.Element;
  /** Keep the end in view while the content grows and the reader is at the end. Default true. Turn it off when the app scrolls itself. Read once, when the thread mounts. */
  autoFollow?: boolean;
  /** Whether the thread starts following. Default true. */
  initialFollowing?: boolean;
  /** Called when following turns on or off, as when the reader scrolls up. */
  onFollowingChange?(following: boolean): void;
  /** The button that returns to the end. Default "Jump to latest". */
  jumpLabel?: string;
  /** A log, whose additions screen readers announce politely. Default true; false makes it a plain labeled region. */
  live?: boolean;
  /** Called after each scroll, after the thread decided whether it follows. */
  onScroll?(event: Event): void;
  /** The class of the element inside the scroller that holds the children, such as a centered column. */
  contentClass?: string;
  /**
   * Makes the controls in the Messages' `headerActions`, such as each message's Copy, one Tab stop
   * across the thread rather than one each, so crossing a long chat by Tab takes one press: Tab
   * reaches the newest message's, or the one used last, and ↑ and ↓ move between them, Home and End
   * to the first and the last. Other controls, such as a code block's Copy, keep their own stops.
   * Read once. Default false.
   */
  roveHeaderActions?: boolean;
  ref?: (handle: ThreadHandle) => void;
}

/** How near the end, in pixels, counts as at the end; a larger viewport can leave a pixel or two. */
const AT_END = 2;

/**
 * The scrolling conversation. It follows the end while the reader is at the end; scrolling up stops
 * following and shows Jump to latest; reaching the end again follows again.
 */
export function Thread(props: ThreadProps) {
  const rest = omit(props, "label", "children", "autoFollow", "initialFollowing", "onFollowingChange", "jumpLabel", "live", "onScroll", "contentClass", "roveHeaderActions", "ref", "class");
  const initial = untrack(() => props.initialFollowing ?? true);
  const [following, setFollowingSignal] = createSignal(initial);
  // Plain copies for event handlers and the observer: a signal's write reads back only after its flush.
  let followingNow = initial;
  let lastTop = 0;
  let scroller: HTMLDivElement | undefined;
  let content: HTMLDivElement | undefined;

  const setFollowing = (on: boolean) => {
    if (followingNow === on) return;
    followingNow = on;
    setFollowingSignal(on);
    props.onFollowingChange?.(on);
  };
  const toEnd = () => {
    if (!scroller) return;
    scroller.scrollTop = scroller.scrollHeight;
    lastTop = scroller.scrollTop;
  };
  const handle: ThreadHandle = {
    get element() {
      return scroller;
    },
    following: () => followingNow,
    follow: () => setFollowing(true),
    scrollToEnd() {
      setFollowing(true);
      toEnd();
    },
    scrollTo(top) {
      if (!scroller) return;
      scroller.scrollTop = top;
      lastTop = scroller.scrollTop;
    },
  };
  untrack(() => props.ref)?.(handle);

  // The observer reports the content's first size too, so a following thread opens at its end.
  onSettled(() => {
    if (!untrack(() => props.autoFollow ?? true) || !content || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (followingNow) toEnd();
    });
    observer.observe(content);
    return () => observer.disconnect();
  });

  onSettled(() => (untrack(() => props.roveHeaderActions) && content ? roveHeaderActions(content) : undefined));

  const onScroll = (event: Event) => {
    const box = event.currentTarget as HTMLDivElement;
    const movedUp = box.scrollTop < lastTop;
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight <= AT_END;
    if (atEnd) setFollowing(true);
    else if (movedUp) setFollowing(false);
    lastTop = box.scrollTop;
    props.onScroll?.(event);
  };

  return (
    <div class={["sc-thread", props.class]}>
      <div
        {...rest}
        ref={(element: HTMLDivElement) => (scroller = element)}
        class="sc-thread-scroll"
        role={props.live === false ? "region" : "log"}
        aria-label={props.label}
        tabindex={0}
        onScroll={onScroll}
      >
        <div ref={(element: HTMLDivElement) => (content = element)} class={["sc-thread-content", props.contentClass]}>
          {props.children}
        </div>
      </div>
      <Show when={!following()}>
        <button
          type="button"
          class="sc-button sc-thread-jump"
          onClick={() => {
            handle.scrollToEnd();
            // The button goes away; the focus goes to the conversation rather than the page.
            scroller?.focus({ preventScroll: true });
          }}
        >
          {props.jumpLabel ?? "Jump to latest"}
        </button>
      </Show>
    </div>
  );
}

/** The controls in a Message's header actions, such as its Copy. */
const HEADER_ACTION = ".sc-message-header-actions :is(button, a[href], input, select, textarea)";

/**
 * Makes the header actions of the Messages in `list` one Tab stop: the one used last, else the
 * newest, has tabindex 0 and the rest -1, kept as messages come and go; ↑ ↓ Home End move the
 * focus between them. Returns the cleanup.
 */
function roveHeaderActions(list: HTMLElement): () => void {
  let current: HTMLElement | null = null;
  const actions = () => [...list.querySelectorAll<HTMLElement>(HEADER_ACTION)];
  const sync = () => {
    const all = actions();
    const stop = current && all.includes(current) ? current : all.at(-1);
    for (const action of all) {
      const index = action === stop ? 0 : -1;
      if (action.tabIndex !== index) action.tabIndex = index;
    }
  };
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches(HEADER_ACTION) || target === current) return;
    current = target;
    sync();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches(HEADER_ACTION) || event.altKey || event.ctrlKey || event.metaKey) return;
    const all = actions();
    const index = all.indexOf(target);
    const next =
      event.key === "ArrowUp" ? all[Math.max(index - 1, 0)] : event.key === "ArrowDown" ? all[Math.min(index + 1, all.length - 1)] : event.key === "Home" ? all[0] : event.key === "End" ? all.at(-1) : undefined;
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  // Only added and removed elements matter; tabindex changes here would observe themselves.
  const observer = new MutationObserver(sync);
  observer.observe(list, { childList: true, subtree: true });
  list.addEventListener("focusin", onFocusIn);
  list.addEventListener("keydown", onKeyDown);
  sync();
  return () => {
    observer.disconnect();
    list.removeEventListener("focusin", onFocusIn);
    list.removeEventListener("keydown", onKeyDown);
  };
}
