import { createMemo, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Composer, type ComposerProps } from "./Composer";
import { Queue, type QueueProps } from "./Queue";
import { StatusLine, type StatusLineProps } from "./StatusLine";
import { Thread, type ThreadProps } from "./Thread";

/** The working line under the conversation. */
export interface ChatViewStatus extends Pick<StatusLineProps, "since" | "slowAfter" | "slowText" | "elapsed"> {
  /** What the agent is doing, such as "Codex is working…"; null while it does nothing. */
  label: JSX.Element | null;
  /** Something waiting for the user, maybe out of view, such as "2 requests waiting": a button that calls onJump. */
  attention?: { text: string; onJump(): void } | null;
}

/**
 * The composer's props sit on ChatView itself, each its own prop, so a keystroke changes `value`
 * alone: one `composer={{ … }}` object would be rebuilt on every keystroke, and with it every element
 * inside it, such as a notice that is an alert.
 */
export interface ChatViewProps extends Omit<ComposerProps, "class" | "id"> {
  /** The conversation: the app's messages, steps, and cards, in order. Draw a list with `<For keyed>`,
   * so a refresh that hands new copies keeps each item's element, its focus, and its open folds. */
  children?: JSX.Element;
  /** A row above the conversation, such as the chat's title, ChatHistory, and NewChatButton; its first child takes the room left. */
  header?: JSX.Element;
  status?: ChatViewStatus;
  /** The Queue under the conversation, shown only while it has items. */
  queue?: QueueProps<string>;
  /** The Thread's props; `label` defaults to "Conversation". */
  thread?: Omit<ThreadProps, "children" | "label"> & { label?: string };
  class?: string;
  id?: string;
}

/**
 * A whole chat: an optional header, the conversation, a working line with an optional button to what waits for the
 * user, the queue, and the composer. It holds no messages: the app passes its conversation and
 * handlers, and the handlers it passes turn features on, as onSteer and onQueue do for the composer.
 * `class` and `id` go to the root; the composer's props pass through to the Composer.
 */
export function ChatView(props: ChatViewProps) {
  const composer = omit(props, "children", "header", "status", "queue", "thread", "class", "id");
  // Each read of an object prop such as status={{ … }} builds the object anew, with any element in it,
  // so each is read once here and its fields are read from the kept object.
  const status = createMemo(() => props.status);
  const thread = createMemo(() => props.thread);
  const queue = createMemo(() => {
    const shown = props.queue;
    return shown && shown.items.length > 0 ? shown : undefined;
  });
  const docked = () => !!status()?.label || !!status()?.attention || !!queue();
  return (
    <div id={props.id} class={["sc-chat-view", props.class]}>
      <Show when={props.header}>{(header) => <div class="sc-chat-header">{header()}</div>}</Show>
      <Thread label="Conversation" {...thread()}>
        {props.children}
      </Thread>
      <Show when={docked()}>
        <div class="sc-chat-dock">
          <Show when={status()?.label || status()?.attention}>
            <div class="sc-chat-status">
              <Show when={status()?.label}>
                {(label) => (
                  <StatusLine label={label()} since={status()?.since} slowAfter={status()?.slowAfter} slowText={status()?.slowText} elapsed={status()?.elapsed} />
                )}
              </Show>
              <Show when={status()?.attention}>
                {(attention) => (
                  <button type="button" class="sc-button sc-chat-attention" onClick={() => attention().onJump()}>
                    {attention().text}
                  </button>
                )}
              </Show>
            </div>
          </Show>
          <Show when={queue()}>{(shown) => <Queue {...shown()} />}</Show>
        </div>
      </Show>
      <Composer {...composer} />
    </div>
  );
}
