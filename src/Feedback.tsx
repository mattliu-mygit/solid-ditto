import { createSignal, onCleanup, Show } from "solid-js";
import { CallError } from "./plugin-page/protocol";

/** How long a call runs before its pending words add "still working". */
export const FEEDBACK_SLOW_MS = 10_000;

/** What a call did, as its line says it: what worked, with a follow-up such as Undo, and what failed and why, either or both. */
export interface FeedbackResult {
  text?: string;
  follow?: { label: string; run: () => void };
  failed?: string;
}

/** What a line says: its pending words while the call runs, then what the call did. */
export type FeedbackState = { pending: string; slow: boolean } | FeedbackResult;

/**
 * The words that say an action was pressed and then what it did, for FeedbackLine: `run` shows its
 * pending words the moment the click lands, "Queuing 4 reruns…", adds "still working" once the call
 * runs FEEDBACK_SLOW_MS, and replaces them with what the call did or why it threw. A Prompting Time
 * confirmation the user cancelled (a CallError at stage "cancelled") is no failure: the line says
 * the host's words without "Failed:". While one call runs, `run` refuses another, read from a plain
 * variable rather than the line, since Solid draws the line only at its next flush and a second
 * click can land before that.
 */
export function createFeedback() {
  const [line, setLine] = createSignal<FeedbackState | null>(null);
  let running = false;
  let words = "";
  let slow: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(slow));
  return {
    /** What FeedbackLine draws. */
    line,
    /** Whether a call runs, for the controls that start one. */
    pending: () => {
      const now = line();
      return now !== null && "pending" in now;
    },
    /** Whether a call runs, read at once, for a click handler. */
    busy: () => running,
    clear: () => setLine(null),
    /** Replaces the pending words of the call that runs, such as with how far it got, keeping its
     * "still working"; does nothing when no call runs. */
    progress(pending: string) {
      if (!running) return;
      words = pending;
      const now = line();
      setLine({ pending, slow: now !== null && "pending" in now && now.slow });
    },
    /** Shows pending, runs work, and shows what it says or why it threw; false, running nothing, while
     * another call runs. */
    async run(pending: string, work: () => Promise<FeedbackResult>): Promise<boolean> {
      if (running) return false;
      running = true;
      words = pending;
      setLine({ pending, slow: false });
      slow = setTimeout(() => setLine({ pending: words, slow: true }), FEEDBACK_SLOW_MS);
      let said: FeedbackResult;
      try {
        said = await work();
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        said = error instanceof CallError && error.failure.stage === "cancelled" ? { text: why } : { failed: why };
      }
      clearTimeout(slow);
      running = false;
      setLine(said.text || said.failed ? said : null);
      return true;
    },
  };
}

export interface FeedbackLineProps {
  /** A createFeedback's `line()`, or a line your app keeps, such as a word that outlives the item it came from. */
  line: FeedbackState | null;
  /** Turns the follow-up off, such as while another call on the same item runs. */
  held?: boolean;
  /** Shows Dismiss after what the call did; pass the feedback's `clear`. */
  onDismiss?: () => void;
}

/**
 * A call's line: its pending words, or what it did with its follow-up, and under it "Failed:" and
 * why, the reason's line breaks kept. The words are a status or an alert; the buttons sit outside them.
 * The status is drawn from the start, empty and out of the layout until it has words, and keeps the
 * same element as the pending words turn into what the call did: a screen reader may skip a status
 * that arrives together with its words.
 */
export function FeedbackLine(props: FeedbackLineProps) {
  const said = () => {
    const now = props.line;
    return now && !("pending" in now) ? now : null;
  };
  const words = () => {
    const now = props.line;
    if (now && "pending" in now) return now.slow ? `${now.pending} still working` : now.pending;
    return now?.text ?? "";
  };
  const dismiss = () => (
    <Show when={props.onDismiss}>
      <button type="button" class="pt-feedback-link" onClick={() => props.onDismiss?.()}>
        Dismiss
      </button>
    </Show>
  );
  return (
    <>
      <div class="pt-feedback" data-empty={words() ? undefined : ""}>
        <p role="status">{words()}</p>
        <Show when={said()?.text ? said()?.follow : undefined}>
          {(follow) => (
            <button type="button" class="pt-feedback-link" disabled={props.held} onClick={() => follow().run()}>
              {follow().label}
            </button>
          )}
        </Show>
        <Show when={said()?.text && !said()?.failed}>{dismiss()}</Show>
      </div>
      <Show when={said()?.failed}>
        {(failed) => (
          <div class="pt-feedback" data-failed="">
            <p role="alert">
              <strong>Failed:</strong> {failed()}
            </p>
            {dismiss()}
          </div>
        )}
      </Show>
    </>
  );
}
