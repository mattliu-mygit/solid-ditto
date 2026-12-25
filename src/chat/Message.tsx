import { children, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { toMillis, type TimeInput } from "../time";

export type MessageRole = "user" | "assistant" | "system";

export interface MessageProps extends Omit<JSX.HTMLAttributes<HTMLElement>, "role" | "children"> {
  /** Who wrote it: the user, the agent, or the app (a notice, a failure, progress). */
  role: MessageRole;
  /** The author line, such as "You" or "Codex · Auth refactor". */
  author?: JSX.Element;
  /** Small words after the author, such as "AI: Claude Code". */
  meta?: JSX.Element;
  /** When it was written; drawn as a short time in a <time> element. */
  time?: TimeInput;
  /** The article's accessible name. Default "Your message", "Assistant message", or "Notice". */
  label?: string;
  /** Above the body, such as the quote a question is about. */
  context?: JSX.Element;
  /** At the end of the author line, such as an icon Copy. */
  headerActions?: JSX.Element;
  /** A row under the body; each control keeps its whole label and the row wraps. */
  actions?: JSX.Element;
  /** The body: the app's own renderer, such as its Markdown. */
  children?: JSX.Element;
}

const LABELS: Record<MessageRole, string> = { user: "Your message", assistant: "Assistant message", system: "Notice" };

/** The formats of shortTime, made once: each toLocale* call builds its formatter anew, which a long chat pays for per message. */
let formats: { time: Intl.DateTimeFormat; day: Intl.DateTimeFormat } | undefined;

/** "3:12 PM" today, "Nov 24" on another day. */
function shortTime(ms: number, now = new Date()): string {
  formats ??= { time: new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }), day: new Intl.DateTimeFormat([], { month: "short", day: "numeric" }) };
  const date = new Date(ms);
  const today = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  return (today ? formats.time : formats.day).format(date);
}

/** One message in a conversation. The user's sits at the end in a filled box; the agent's is unboxed. */
export function Message(props: MessageProps) {
  const rest = omit(props, "role", "author", "meta", "time", "label", "context", "headerActions", "actions", "children", "class");
  const ms = () => toMillis(props.time);
  // Read once each and kept: the header's condition reads them again, and each read of a JSX prop builds it anew.
  const author = children(() => props.author);
  const meta = children(() => props.meta);
  const headerActions = children(() => props.headerActions);
  return (
    <article {...rest} class={["sc-message", props.class]} data-role={props.role} aria-label={props.label ?? LABELS[props.role]}>
      <Show when={author() || meta() || ms() !== undefined || headerActions()}>
        <header class="sc-message-header">
          <Show when={author()}>
            <span class="sc-message-author">{author()}</span>
          </Show>
          <Show when={meta()}>
            <span class="sc-message-meta">{meta()}</span>
          </Show>
          <Show when={ms()}>
            {(at) => (
              <time class="sc-message-meta" datetime={new Date(at()).toISOString()}>
                {shortTime(at())}
              </time>
            )}
          </Show>
          <Show when={headerActions()}>
            <span class="sc-message-header-actions">{headerActions()}</span>
          </Show>
        </header>
      </Show>
      <Show when={props.context}>{(context) => <div class="sc-message-context">{context()}</div>}</Show>
      <div class="sc-message-body">{props.children}</div>
      <Show when={props.actions}>{(actions) => <div class="sc-actions sc-message-actions">{actions()}</div>}</Show>
    </article>
  );
}
