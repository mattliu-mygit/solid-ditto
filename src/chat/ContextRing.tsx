import * as popover from "@zag-js/popover";
import { createUniqueId, For, Show } from "solid-js";
import { fitWindow } from "../Menu";
import { spread, useMachine } from "../zag";
import type { ContextTokens, Tokens } from "./agentChat.gen";
import { budgetSizes, formatTokens } from "./names";

export interface ContextRingProps {
  /**
   * How full the session's context is; null before any turn has reported it. Null hides the ring,
   * but with `budgets` and `onBudget` the ring is drawn empty, so "Compacts at" can be set before
   * the first turn.
   */
  context: ContextTokens | null | undefined;
  /**
   * The sizes, in tokens, the popover offers under "Compacts at", after "Default", such as
   * `CONTEXT_BUDGETS[choice.ai]`. Shown only with `onBudget`.
   */
  budgets?: readonly number[];
  /** The size chosen, the choice's `context_budget`; undefined is Default. */
  budget?: number;
  /**
   * The size Default compacts at, when the product knows it, such as 500k for a model whose window
   * is 1M: "Compacts at" then reads "Default (500k)". Without it, plain "Default".
   */
  defaultBudget?: number;
  /** The user chose a size, or Default (undefined). */
  onBudget?(size: number | undefined): void;
}

/** Fractions of the limit at which the ring turns from muted to the text color, and to the warning color. */
const NOTICED = 0.7;
const WARNED = 0.9;

/**
 * The gauge in its 16-unit box: a circle's outline, and inside it a wedge that fills clockwise from
 * 12 o'clock, drawn as the dash of a circle whose stroke is as wide as its diameter, so the dash
 * fills from the center out. A wedge rather than an arc, which at a low fill reads as a spinner.
 */
const OUTLINE = { r: 7, width: 1.25 };
const WEDGE = 2.75;

/** The ring's tooltip, and its name after "Context: ", while no turn has reported the context. */
const NO_TURN = "No turn has reported its context yet";

/** "312k of 500k tokens before it compacts", "312k of 1M tokens", or "312k tokens" with no limit known. */
function ringWords(context: ContextTokens) {
  const limit = context.compacts_at ?? context.window;
  if (!limit) return `${formatTokens(context.used)} tokens`;
  return `${formatTokens(context.used)} of ${formatTokens(limit)} tokens${context.compacts_at ? " before it compacts" : ""}`;
}

/** The popover's line: "312k of 500k before it compacts · window 1M", with what is known of the two. */
function summaryWords(context: ContextTokens) {
  const used = formatTokens(context.used);
  const window = context.window ? `window ${formatTokens(context.window)}` : "";
  if (context.compacts_at) return [`${used} of ${formatTokens(context.compacts_at)} before it compacts`, window].filter(Boolean).join(" · ");
  if (context.window) return `${used} of the ${formatTokens(context.window)} window`;
  return `${used} used`;
}

/**
 * The key under the bar: each part drawn, in words, with its tokens. Nothing while no limit is known,
 * when the bar has no parts.
 */
function legendParts(context: ContextTokens) {
  const limit = context.compacts_at ?? context.window;
  if (!limit) return [];
  const compacts = Math.max(context.used, limit);
  const parts = [
    { part: "used", words: "Used", tokens: context.used },
    { part: "left", words: context.compacts_at ? "Left before it compacts" : "Left in the window", tokens: compacts - context.used },
  ];
  if (context.compacts_at && context.window && context.window > compacts) parts.push({ part: "rest", words: "Rest of the window", tokens: context.window - compacts });
  return parts;
}

/** "290k read from cache · 18k new · 4k written to cache · 2k output". */
const turnWords = (turn: Tokens) =>
  `${formatTokens(turn.cache_read)} read from cache · ${formatTokens(turn.input)} new · ${formatTokens(turn.cache_write)} written to cache · ${formatTokens(turn.output)} output`;

/**
 * The bar's three parts as percents of the whole: used, the room left before it compacts, and the
 * rest of the window past that. The whole is the window, else the size it compacts at, and never
 * less than what is used.
 */
function barParts(context: ContextTokens) {
  const whole = Math.max(context.window ?? context.compacts_at ?? 0, context.used);
  if (whole <= 0) return { used: 0, left: 0, rest: 100 };
  const compacts = Math.max(context.used, context.compacts_at ?? whole);
  const percent = (tokens: number) => (100 * tokens) / whole;
  return { used: percent(context.used), left: percent(compacts - context.used), rest: percent(whole - compacts) };
}

/**
 * A 16-pixel gauge, a circle whose wedge fills as the agent's context nears the size at which it
 * compacts, or the model's window when the session set no budget: muted under 70%, the text color
 * from 70%, and the warning color from 90%. It is a button named "Context: 312k of 500k tokens
 * before it compacts" that opens a popover upward: the same in words with the window; a bar of the
 * context used, the room left before it compacts, and the rest of the window, with a key naming
 * each and its tokens; the last turn's tokens and the chat's when known; and, with `budgets` and
 * `onBudget`, a "Compacts at" choice. While `context` is null, before any turn has reported it,
 * it is hidden, or, with `budgets` and `onBudget`, an empty circle named "Context: no turn has
 * reported yet" whose popover says so and offers "Compacts at". Right after a compaction, `used`
 * 0, it is an empty circle too.
 */
export function ContextRing(props: ContextRingProps) {
  const id = createUniqueId();
  const positioning = fitWindow("top-end", "fixed");
  const api = useMachine(popover.machine, () => ({ id, positioning, portalled: false }), popover.connect);
  const fraction = () => {
    const context = props.context;
    const limit = context?.compacts_at ?? context?.window;
    return context && limit ? Math.min(1, context.used / limit) : 0;
  };
  const sizes = () => (props.budgets && props.onBudget ? budgetSizes(props.budgets, props.budget) : undefined);
  return (
    // Kept while the context arrives, so the first turn's usage fills the same ring, its popover open.
    <Show when={props.context || sizes()}>
      <span class="sc-context-root">
        <button
          ref={spread(() => api().getTriggerProps())}
          type="button"
          class="sc-context-ring"
          aria-label={props.context ? `Context: ${ringWords(props.context)}` : "Context: no turn has reported yet"}
          title={props.context ? ringWords(props.context) : NO_TURN}
          data-level={fraction() >= WARNED ? "warning" : fraction() >= NOTICED ? "noticed" : undefined}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle class="sc-context-ring-track" cx="8" cy="8" r={OUTLINE.r} stroke-width={OUTLINE.width} />
            {/* pathLength 100 makes the dash's length the percent filled; it starts at 12 o'clock. */}
            <circle
              class="sc-context-ring-fill"
              cx="8"
              cy="8"
              r={WEDGE}
              stroke-width={2 * WEDGE}
              pathLength="100"
              stroke-dasharray={`${fraction() * 100} 100`}
              transform="rotate(-90 8 8)"
            />
          </svg>
        </button>
        {/* Beside the button rather than in a portal, so it keeps the theme of the page part around it;
            fixed to the window, so a pane that scrolls or clips doesn't cut it. */}
        <div ref={spread(() => api().getPositionerProps())} class="pt-menu-positioner">
          <div ref={spread(() => api().getContentProps())} class="sc-context-popover">
            <div ref={spread(() => api().getTitleProps())} class="sc-context-title">
              Context
            </div>
            <Show when={props.context} fallback={<p class="sc-context-summary">{NO_TURN}.</p>}>
              {(context) => (
                <>
                  <p class="sc-context-summary">{summaryWords(context())}</p>
                  <div class="sc-context-bar" aria-hidden="true">
                    <span class="sc-context-bar-used" style={{ "inline-size": `${barParts(context()).used}%` }} />
                    <span class="sc-context-bar-left" style={{ "inline-size": `${barParts(context()).left}%` }} />
                    <span class="sc-context-bar-rest" style={{ "inline-size": `${barParts(context()).rest}%` }} />
                  </div>
                  <Show when={legendParts(context()).length}>
                    <ul class="sc-context-legend">
                      <For each={legendParts(context())}>
                        {(entry) => (
                          <li>
                            <i class={`sc-context-swatch sc-context-bar-${entry.part}`} aria-hidden="true" />
                            {entry.words} <span class="sc-context-legend-tokens">{formatTokens(entry.tokens)}</span>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                  {/* Until a turn says its usage, last_turn is null and turns_total all zeros, so neither shows. */}
                  <Show when={context().last_turn}>
                    {(turn) => (
                      <>
                        <p class="sc-context-turn">Last turn: {turnWords(turn())}</p>
                        <p class="sc-context-turn">This chat: {turnWords(context().turns_total)}</p>
                      </>
                    )}
                  </Show>
                </>
              )}
            </Show>
            <Show when={sizes()}>
              {(shown) => (
                <fieldset class="sc-context-budgets">
                  <legend class="sc-context-budgets-label">Compacts at</legend>
                  <div class="sc-context-segments">
                    <For each={[undefined, ...shown()]}>
                      {(size) => (
                        <label class="sc-context-segment">
                          <input type="radio" class="sc-visually-hidden" name={`${id}-budget`} checked={size === props.budget} onChange={() => props.onBudget?.(size)} />
                          {size === undefined ? (props.defaultBudget ? `Default (${formatTokens(props.defaultBudget)})` : "Default") : formatTokens(size)}
                        </label>
                      )}
                    </For>
                  </div>
                </fieldset>
              )}
            </Show>
          </div>
        </div>
      </span>
    </Show>
  );
}
