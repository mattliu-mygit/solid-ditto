import { children, createEffect, createUniqueId, onSettled, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ArrowUpIcon, StopIcon } from "../icons";
import { Kbd } from "../Kbd";
import { isApple } from "../time";

export type SendKey = "enter" | "mod-enter";

/**
 * box: the text box and a row under it share one rounded box, as in a side panel's agent chat: the
 * toolbar on the left, and on the right toolbarEnd, then one icon button that sends and, while
 * `running` with onStop, stops. buttons (deprecated; a later breaking release makes box the default): the text box
 * alone, and a row of text buttons under it.
 */
export type ComposerLayout = "box" | "buttons";

export interface ComposerProps {
  /** The text in the box; the app keeps it. */
  value: string;
  /** Called with the box's text on each change. */
  onInput(value: string): void;
  /** Called when the user sends: the send button, or the send key. While `running` with onSteer or onQueue, those take the send key instead. */
  onSubmit(): void;
  /** The agent is working. With onSteer or onQueue, the send key and button steer or queue instead of sending. */
  running?: boolean;
  /** While running, send the text now, into the current turn. Alone, the send key and the send button call it. */
  onSteer?(): void;
  /** While running, queue the text to send after the turn. Alone, the send key and the send button call it. */
  onQueue?(): void;
  /**
   * With onSteer and onQueue, which one the send key and the send button do while running; the send key
   * with one more modifier does the other, from a second button beside it: ⌘/Ctrl+Enter for sendKey
   * enter, ⌘/Ctrl+Shift+Enter for mod-enter. Default "steer".
   */
  sendWhileRunning?: "steer" | "queue";
  /** The label of the button that steers. Default "Steer". */
  steerLabel?: JSX.Element;
  /** The Queue button's label. Default "Queue". */
  queueLabel?: JSX.Element;
  /** Under the box while running with text; it describes the box. Default "Enter steers · ⌘↵ queues · Esc stops", or the parts that apply. "" hides it. */
  runningHint?: JSX.Element;
  /** The composer's accessible name. Default "Message composer". */
  label?: string;
  /** The text box's accessible name. Default "Message". */
  fieldLabel?: string;
  placeholder?: string;
  /** See ComposerLayout. Read once, when the composer is drawn. Default "buttons", which is deprecated: pass "box". */
  layout?: ComposerLayout;
  /** The box's height in lines before it grows. Default 2, or 1 in the box layout. */
  rows?: number;
  /** enter: Enter sends, ⌘/Ctrl+Enter also sends. mod-enter: only ⌘/Ctrl+Enter sends. Shift+Enter is always a newline. Default "enter". */
  sendKey?: SendKey;
  /** Show the send key inside the send button. Default: on for mod-enter. The box layout's icon button shows none. */
  keyHint?: boolean;
  /** The send button's label, such as "Send" or "Ask". Default "Send". While it steers or queues, steerLabel or queueLabel replaces it. */
  submitLabel?: JSX.Element;
  /** Whether sending and steering are off. Default: when the box holds only spaces. Queueing needs only text. */
  submitDisabled?: boolean;
  /**
   * With onStop, a Stop button sits beside the send button; neither turns the other off. A click on it
   * puts the focus in the box. In the box layout, while `running` the send button becomes Stop, and
   * the button that steers or queues comes back beside it while the box holds text.
   */
  onStop?(): void;
  /** Default "Stop". */
  stopLabel?: JSX.Element;
  stopDisabled?: boolean;
  /** Esc in the box presses Stop while Stop shows and is on, and calls preventDefault(); the text stays. Default true. */
  escapeStops?: boolean;
  /** Turns the text box off, as while a send is in flight. */
  disabled?: boolean;
  /** Marks the composer busy for assistive technology. */
  busy?: boolean;
  /** Why the user can't send now, under the box; the box is described by it. */
  disabledReason?: JSX.Element;
  /** Above the box: a quote, chips, or a preview. */
  top?: JSX.Element;
  /** Under the box: errors and explanations. */
  notice?: JSX.Element;
  /** Controls before Stop and Send, such as selects; in the box layout, on the left of the box's bottom row, such as ComposerChips for how the agent runs. */
  toolbar?: JSX.Element;
  /** Controls just before Stop and Send, at the row's end, such as an AgentPicker with variant="compact"; in the box layout they shrink before the toolbar does. */
  toolbarEnd?: JSX.Element;
  /** Under everything, such as help text. */
  footer?: JSX.Element;
  /** Hide the text box, as while a preview shows in `top`. */
  fieldHidden?: boolean;
  /** Runs first on each key in the box; calling preventDefault() stops the composer's own handling, as a menu on the box does to take Esc. */
  onKeyDown?(event: KeyboardEvent): void;
  textareaRef?(element: HTMLTextAreaElement): void;
  /** Makes the whole composer inert, as while a dialog it opened is up. */
  inert?: boolean;
  class?: string;
  id?: string;
}

/** What the send key and the send button do. */
type SendAction = "submit" | "steer" | "queue";

/**
 * The message box under a conversation. The box grows with the text up to 30% of the window's
 * height, then scrolls. Stop and Send sit side by side, so a message can be queued while an answer
 * runs, and Esc in the box stops. `layout="box"` draws them as icon buttons inside the box. While `running`, onSteer and onQueue turn on steering and
 * queueing: with both, Enter steers and ⌘↵ queues, as in Devin Desktop. docs/keyboard-research.md
 * says which harnesses do what.
 */
export function Composer(props: ComposerProps) {
  const reasonId = createUniqueId();
  const hintId = createUniqueId();
  let field: HTMLTextAreaElement | undefined;
  const sendKey = () => props.sendKey ?? "enter";
  const hasText = () => !!props.value.trim();
  const steers = () => !!props.running && !!props.onSteer;
  const queues = () => !!props.running && !!props.onQueue;
  const both = () => steers() && queues();
  const primary = (): SendAction => (both() ? (props.sendWhileRunning ?? "steer") : steers() ? "steer" : queues() ? "queue" : "submit");
  // The action on the send key with one more modifier, and on the second button: the other of steer and queue.
  const secondary = (): SendAction => (primary() === "steer" ? "queue" : "steer");
  const allowed = (action: SendAction) => !props.disabled && (action === "queue" ? hasText() : !(props.submitDisabled ?? !hasText()));
  const stops = () => (props.escapeStops ?? true) && !!props.onStop && !props.stopDisabled;
  const keyWord = () => (sendKey() === "enter" ? "Enter" : isApple() ? "⌘↵" : "Ctrl+Enter");
  const secondaryKeyWord = () => (sendKey() === "enter" ? (isApple() ? "⌘↵" : "Ctrl+Enter") : isApple() ? "⌘⇧↵" : "Ctrl+Shift+Enter");
  const verb = (action: SendAction) => (action === "steer" ? "steers" : "queues");
  // Read once each and kept: they are read in a condition or an attribute too, and each read of a JSX
  // prop builds it anew.
  const reason = children(() => props.disabledReason);
  const customHint = children(() => props.runningHint);
  const runningHint = () =>
    customHint() ??
    [`${keyWord()} ${verb(primary())}`, both() && `${secondaryKeyWord()} ${verb(secondary())}`, stops() && "Esc stops"].filter(Boolean).join(" · ");
  const showsHint = () => (steers() || queues()) && hasText() && !!runningHint();
  const hint = () => (props.keyHint ?? sendKey() === "mod-enter") ? (sendKey() === "enter" ? "↵" : isApple() ? "⌘↵" : "Ctrl ↵") : null;

  // The height that fits the text: the content height plus the borders. Shrinking needs "auto"
  // first, or scrollHeight stays at the old height.
  function fit() {
    if (!field) return;
    field.style.height = "auto";
    const style = window.getComputedStyle(field);
    const borders = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    field.style.height = `${field.scrollHeight + borders}px`;
  }
  createEffect(
    () => props.value,
    () => fit(),
  );
  // A narrower box wraps more lines. Fit in the next frame, not in the observer's callback, so the
  // height change can't report to the observer again in the same frame.
  onSettled(() => {
    if (!field || typeof ResizeObserver === "undefined") return;
    let width = field.clientWidth;
    let frame: number | null = null;
    const observer = new ResizeObserver(() => {
      if (!field || field.clientWidth === width) return;
      width = field.clientWidth;
      if (frame === null)
        frame = requestAnimationFrame(() => {
          frame = null;
          fit();
        });
    });
    observer.observe(field);
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  });

  const label = (action: SendAction) =>
    action === "steer" ? (props.steerLabel ?? "Steer") : action === "queue" ? (props.queueLabel ?? "Queue") : (props.submitLabel ?? "Send");
  const send = (action: SendAction) => {
    if (!allowed(action)) return;
    if (action === "steer") props.onSteer?.();
    else if (action === "queue") props.onQueue?.();
    else props.onSubmit();
  };
  // Stop and the second button go away when the turn ends; a click on either leaves the focus in the
  // box, where the user redirects the agent, rather than on a button about to vanish.
  const refocus = () => {
    if (field && !field.hidden && !field.disabled) field.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    props.onKeyDown?.(event);
    if (event.defaultPrevented || event.altKey) return;
    // An IME confirms its text with Enter and cancels it with Esc; neither key is the composer's.
    if (event.isComposing || event.keyCode === 229) return;
    const mod = event.metaKey || event.ctrlKey;
    if (event.key === "Escape") {
      if (mod || event.shiftKey || !stops()) return;
      // Marked handled, so a panel's own Esc (such as one that closes the panel) leaves it.
      event.preventDefault();
      if (!event.repeat) props.onStop?.();
      return;
    }
    if (event.key !== "Enter") return;
    // The other of steer and queue: the send key with one more modifier, ⌘/Ctrl+Enter under enter and
    // ⌘/Ctrl+Shift+Enter under mod-enter.
    const second = both() && mod && (sendKey() === "enter" ? !event.shiftKey : event.shiftKey);
    // Shift+Enter otherwise types a newline, with or without ⌘, as native editing expects.
    if (!second && (event.shiftKey || !(mod || sendKey() === "enter"))) return;
    event.preventDefault();
    // A held key repeats; one press sends once.
    if (!event.repeat) send(second ? secondary() : primary());
  };

  const box = untrack(() => props.layout) === "box";
  const textBox = () => (
    <textarea
      ref={(element: HTMLTextAreaElement) => {
        field = element;
        untrack(() => props.textareaRef)?.(element);
      }}
      class="sc-composer-field"
      hidden={props.fieldHidden}
      aria-label={props.fieldLabel ?? "Message"}
      aria-describedby={[reason() && reasonId, showsHint() && hintId].filter(Boolean).join(" ") || undefined}
      rows={props.rows ?? (box ? 1 : 2)}
      placeholder={props.placeholder}
      value={props.value}
      disabled={props.disabled}
      onInput={(event) => {
        fit();
        props.onInput(event.currentTarget.value);
      }}
      onKeyDown={onKeyDown}
    />
  );
  const notes = () => (
    <>
      <Show when={showsHint()}>
        <p id={hintId} class="sc-composer-hint">
          {runningHint()}
        </p>
      </Show>
      <Show when={reason()}>
        <p id={reasonId} class="sc-composer-reason">
          {reason()}
        </p>
      </Show>
      <Show when={props.notice}>{(notice) => <div class="sc-composer-notice">{notice()}</div>}</Show>
    </>
  );
  const stop = (content: JSX.Element, icon?: boolean) => (
    <button
      type="button"
      class={["sc-button", { "sc-composer-icon": icon }]}
      disabled={props.stopDisabled}
      onClick={() => {
        props.onStop?.();
        refocus();
      }}
    >
      {content}
    </button>
  );
  // In the box layout, while running with onStop the send button is Stop; the button that steers or
  // queues comes back beside it once the box holds text, so a mouse can still do either.
  const stopping = () => !!props.running && !!props.onStop;
  const end = () => <Show when={props.toolbarEnd}>{(controls) => <div class="sc-composer-toolbar-end">{controls()}</div>}</Show>;
  const sends = () => !stopping() || ((steers() || queues()) && hasText());

  return (
    <section
      id={props.id}
      class={["sc-composer", props.class]}
      data-layout={box ? "box" : undefined}
      aria-label={props.label ?? "Message composer"}
      aria-busy={props.busy ? "true" : "false"}
      inert={props.inert}
    >
      <form
        class="sc-composer-form"
        onSubmit={(event) => {
          event.preventDefault();
          send(primary());
        }}
      >
        <Show when={props.top}>{(top) => <div class="sc-composer-top">{top()}</div>}</Show>
        <Show
          when={box}
          fallback={
            <>
              {textBox()}
              {notes()}
              <div class="sc-composer-actions">
                <Show when={props.toolbar}>{(toolbar) => <div class="sc-composer-toolbar">{toolbar()}</div>}</Show>
                {end()}
                <div class="sc-composer-send">
                  <Show when={props.onStop}>{stop(props.stopLabel ?? "Stop")}</Show>
                  <Show when={both()}>
                    <button
                      type="button"
                      class="sc-button"
                      disabled={!allowed(secondary())}
                      onClick={() => {
                        send(secondary());
                        refocus();
                      }}
                    >
                      {label(secondary())}
                    </button>
                  </Show>
                  <button type="submit" class="sc-button" data-variant="primary" disabled={!allowed(primary())}>
                    {label(primary())}
                    <Show when={hint()}>
                      {(key) => (
                        <>
                          {" "}
                          <Kbd>{key()}</Kbd>
                        </>
                      )}
                    </Show>
                  </button>
                </div>
              </div>
            </>
          }
        >
          {/* A click on the box's empty space, around the text box and its buttons, puts the focus in the text box. */}
          <div
            class="sc-composer-box"
            onClick={(event) => {
              if (!(event.target as Element).closest("button, a, input, select, textarea, [role]")) refocus();
            }}
          >
            {textBox()}
            <div class="sc-composer-bar">
              <Show when={props.toolbar}>{(toolbar) => <div class="sc-composer-toolbar">{toolbar()}</div>}</Show>
              {end()}
              <div class="sc-composer-send">
                <Show when={sends()}>
                  <button type="submit" class="sc-button sc-composer-icon" data-variant="primary" disabled={!allowed(primary())}>
                    <ArrowUpIcon />
                    <span class="sc-visually-hidden">{label(primary())}</span>
                  </button>
                </Show>
                <Show when={stopping()}>
                  {stop(
                    <>
                      <StopIcon />
                      <span class="sc-visually-hidden">{props.stopLabel ?? "Stop"}</span>
                    </>,
                    true,
                  )}
                </Show>
              </div>
            </div>
          </div>
          {notes()}
        </Show>
        <Show when={props.footer}>{(footer) => <div class="sc-composer-footer">{footer()}</div>}</Show>
      </form>
    </section>
  );
}
