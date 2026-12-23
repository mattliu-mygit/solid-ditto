import { createSignal, For, omit, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Kbd } from "../Kbd";
import { isApple } from "../time";

export interface QueueItem<Id extends string | number = string | number> {
  id: Id;
  text: string;
}

export interface QueueProps<Id extends string | number = string | number> extends Omit<JSX.HTMLAttributes<HTMLElement>, "children"> {
  items: readonly QueueItem<Id>[];
  /** The section's accessible name. Default "Queued messages". */
  label?: string;
  /** The heading over the rows. Default "Queued · 2". */
  heading?: (count: number) => JSX.Element;
  /** Set while the queue waits for Resume, with the reason when there is one. */
  paused?: { reason?: string };
  /** The paused line without a reason. Default "Queue paused after a failure". */
  pausedText?: string;
  /** Before a pause's reason. Default "Queue paused:". */
  pausedPrefix?: string;
  onResume?(): void;
  onClear?(): void;
  /** Sends this one next. Without it, rows have no Send now. */
  onSendNow?(id: Id): void;
  sendNowDisabled?: boolean;
  onRemove(id: Id): void;
  /** The row whose editor is open; the app keeps it, as its queue may wait while one is edited. */
  editing?: Id | null;
  onEdit(id: Id): void;
  onSaveEdit(id: Id, text: string): void;
  onCancelEdit(): void;
  /** The editor's accessible name. Default "Queued message". */
  editLabel?: string;
  /** Under the rows, such as the app's feedback line. */
  footer?: JSX.Element;
}

/**
 * Messages waiting to send, under the conversation: "Queued · 2", each row cut to two lines until a
 * click shows it whole, with Send now, Edit, and Remove. A paused queue says why, with Resume and Clear.
 */
export function Queue<Id extends string | number>(props: QueueProps<Id>) {
  const rest = omit(props, "items", "label", "heading", "paused", "pausedText", "pausedPrefix", "onResume", "onClear", "onSendNow", "sendNowDisabled", "onRemove", "editing", "onEdit", "onSaveEdit", "onCancelEdit", "editLabel", "footer", "class");
  const [whole, setWhole] = createSignal<ReadonlySet<Id>>(new Set());
  const toggle = (id: Id) =>
    setWhole((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <section {...rest} class={["sc-queue", props.class]} aria-label={props.label ?? "Queued messages"}>
      <p class="sc-queue-head">{props.heading ? props.heading(props.items.length) : `Queued · ${props.items.length}`}</p>
      <Show when={props.paused}>
        <p class="sc-queue-paused">
          <Show when={props.paused?.reason} fallback={props.pausedText ?? "Queue paused after a failure"}>
            {(why) => (
              <>
                <strong class="sc-danger">{props.pausedPrefix ?? "Queue paused:"}</strong> {why()}
              </>
            )}
          </Show>
          <Show when={props.onResume}>
            {" · "}
            <button type="button" class="sc-link" onClick={() => props.onResume?.()}>
              Resume
            </button>
          </Show>
          <Show when={props.onClear}>
            {" · "}
            <button type="button" class="sc-link" onClick={() => props.onClear?.()}>
              Clear
            </button>
          </Show>
        </p>
      </Show>
      <ol class="sc-queue-items">
        {/* By id, so a new copy of the queue keeps an open editor and what was typed in it. */}
        <For each={props.items} keyed={(item) => item.id}>
          {(item) => (
            <li class="sc-queued">
              <Show
                when={props.editing !== null && props.editing !== undefined && props.editing === item().id}
                fallback={
                  <>
                    <button type="button" class="sc-queued-text" aria-expanded={whole().has(item().id) ? "true" : "false"} onClick={() => toggle(item().id)}>
                      <span class="sc-queued-words">{item().text}</span>
                    </button>
                    <div class="sc-queued-actions">
                      <Show when={props.onSendNow}>
                        <button type="button" class="sc-link" disabled={props.sendNowDisabled} onClick={() => props.onSendNow?.(item().id)}>
                          Send now
                        </button>
                      </Show>
                      <button type="button" class="sc-link" onClick={() => props.onEdit(item().id)}>
                        Edit
                      </button>
                      <button type="button" class="sc-link" onClick={() => props.onRemove(item().id)}>
                        Remove
                      </button>
                    </div>
                  </>
                }
              >
                <QueuedEditor
                  text={item().text}
                  label={props.editLabel ?? "Queued message"}
                  save={(text) => props.onSaveEdit(item().id, text)}
                  cancel={() => props.onCancelEdit()}
                />
              </Show>
            </li>
          )}
        </For>
      </ol>
      <Show when={props.footer}>{(footer) => <>{footer()}</>}</Show>
    </section>
  );
}

/** The editor of a queued message: ⌘↵ or Save keeps the new text, Esc or Cancel the old. */
function QueuedEditor(props: { text: string; label: string; save: (text: string) => void; cancel: () => void }) {
  const [text, setText] = createSignal(untrack(() => props.text));
  const save = () => {
    const now = text().trim();
    if (now) props.save(now);
  };
  return (
    <div class="sc-queued-edit">
      <textarea
        class="sc-composer-field"
        aria-label={props.label}
        rows={2}
        value={text()}
        ref={(element: HTMLTextAreaElement) =>
          requestAnimationFrame(() => {
            element.focus();
            element.setSelectionRange(element.value.length, element.value.length);
          })
        }
        onInput={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          // An IME confirms its text with Enter and cancels it with Esc; neither key is the editor's.
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          } else if (event.key === "Escape") {
            // Marked handled, so a panel's Esc (such as one that stops the running answer) leaves it.
            event.preventDefault();
            props.cancel();
          }
        }}
      />
      <div class="sc-actions">
        <button type="button" class="sc-button" disabled={!text().trim()} onClick={save}>
          Save <Kbd>{isApple() ? "⌘↵" : "Ctrl ↵"}</Kbd>
        </button>
        <button type="button" class="sc-button" onClick={() => props.cancel()}>
          Cancel
        </button>
      </div>
    </div>
  );
}
