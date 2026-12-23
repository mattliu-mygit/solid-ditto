import { createUniqueId, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Button } from "./Button";

export interface BulkProgressProps {
  /** What the run is doing, such as "Cleaning 1 of 2". */
  title: string;
  /** The item being worked on now, such as its path. */
  item?: string;
  /**
   * How much of the current item is done, of `max`, as the work reports it. Leave it out when the
   * work doesn't report progress: the bar then says it is working without a fill, rather than
   * showing progress nobody measured.
   */
  value?: number;
  /** Default 1. */
  max?: number;
  /** The progress in your words, such as "61 of 150 GiB freed", beside the bar and as its value for screen readers. */
  detail?: string;
  /** Shows a Stop button that calls it. */
  onStop?: () => void;
  /** Stop was pressed and the run is ending: the button reads "Stopping…" and is off. */
  stopping?: boolean;
  /**
   * The run is over: these words, such as "2 deleted · 1 failed: permission denied on
   * …/target/debug", replace the progress and stay until Dismiss. Failures read as words, not color.
   */
  summary?: JSX.Element;
  /** Dismiss's handler; clear `summary` in it. */
  onDismiss?: () => void;
  class?: string;
}

/**
 * The live row of a long bulk action: what it is doing, the current item with a bar of real
 * progress, and Stop. When you pass `summary`, the run's end replaces them and stays until Dismiss;
 * a status element announces it. The bar draws `value` as given, so keep it from going back.
 */
export function BulkProgress(props: BulkProgressProps) {
  const id = createUniqueId();
  const max = () => props.max ?? 1;
  const value = () => (props.value === undefined ? undefined : Math.min(max(), Math.max(0, props.value)));
  return (
    <div class={["pt-bulk", props.class]} data-done={props.summary !== undefined ? "" : undefined}>
      <Show when={props.summary === undefined}>
        <div class="pt-bulk-head">
          <span class="pt-bulk-title">{props.title}</span>
          <Show when={props.item}>
            <code id={`${id}-item`} class="pt-bulk-item">
              {props.item}
            </code>
          </Show>
          <Show when={props.detail}>
            <span class="pt-bulk-detail">{props.detail}</span>
          </Show>
          <Show when={props.onStop}>
            <Button class="pt-bulk-stop" disabled={props.stopping} onClick={() => props.onStop?.()}>
              {props.stopping ? "Stopping…" : "Stop"}
            </Button>
          </Show>
        </div>
        <div
          class="pt-bulk-bar"
          role="progressbar"
          aria-label={props.item ? undefined : props.title}
          aria-labelledby={props.item ? `${id}-item` : undefined}
          aria-valuemin={0}
          aria-valuemax={max()}
          aria-valuenow={value()}
          aria-valuetext={value() === undefined ? undefined : props.detail}
          data-indeterminate={value() === undefined ? "" : undefined}
        >
          <Show when={value() !== undefined}>
            <i class="pt-bulk-fill" style={{ "inline-size": `${(value()! / max()) * 100}%` }} />
          </Show>
        </div>
      </Show>
      <div class="pt-bulk-end">
        {/* Always on the page, so a screen reader announces the summary when it arrives. */}
        <p class="pt-bulk-summary" role="status">
          {props.summary}
        </p>
        <Show when={props.summary !== undefined}>
          <Button onClick={() => props.onDismiss?.()}>Dismiss</Button>
        </Show>
      </div>
    </div>
  );
}
