import * as popover from "@zag-js/popover";
import { createUniqueId, For, Show } from "solid-js";
import { fitWindow } from "../Menu";
import { spread, useMachine } from "../zag";
import type { ContextTokens } from "./agentChat.gen";
import { budgetSizes, formatTokens } from "./names";

/** The tokens of one turn, or of a chat's turns together, by where they went. */
export interface TurnTokens {
  /** Input tokens the model read fresh, not from its cache. */
  input: number;
  /** Input tokens read from the cache. */
  cache_read: number;
  /** Input tokens written to the cache. */
  cache_write: number;
  /** Tokens the model wrote. */
  output: number;
}

/** What a turn's tokens went to: the last turn's, and the whole chat's when known. */
export interface ContextBreakdown {
  last_turn?: TurnTokens | null;
  turns_total?: TurnTokens | null;
}

/**
 * How full the session's context is, as eevee-chat's chat state gives it, with the last turn's
 * tokens and the chat's totals when the eevee-chat in use says them.
 */
export type ContextUsage = ContextTokens & ContextBreakdown;

export interface ContextRingProps {
  /** How full the session's context is; null hides the ring. */
  context: ContextUsage | null | undefined;
  /** The tokens the popover breaks down. Default: `context.last_turn` and `context.turns_total`. */
  breakdown?: ContextBreakdown;
  /**
   * The sizes, in tokens, the popover offers under "Compacts at", after "Default", such as
   * `CONTEXT_BUDGETS[choice.ai]`. Shown only with `onBudget`.
   */
  budgets?: readonly number[];
  /** The size chosen, the choice's `context_budget`; undefined is Default. */
  budget?: number;
  /** The user chose a size, or Default (undefined). */
  onBudget?(size: number | undefined): void;
  class?: string;
}

/** Fractions of the limit at which the ring turns from muted to the text color, and to the warning color. */
const NOTICED = 0.7;
const WARNED = 0.9;

/** The circle's radius in its 16-unit box, leaving room for the stroke. */
const RADIUS = 6;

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

/** "290k read from cache · 18k new · 4k written to cache · 2k output". */
const turnWords = (turn: TurnTokens) =>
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
 * A 16-pixel circle that fills as the agent's context nears the size at which it compacts, or the
 * model's window when the session set no budget: muted under 70%, the text color from 70%, and the
 * warning color from 90%. It is a button named "Context: 312k of 500k tokens before it compacts"
 * that opens a popover upward: the same in words with the window, a bar of the context used, the
 * room left before it compacts, and the rest of the window, the last turn's tokens and the chat's
 * when known, and, with `budgets` and `onBudget`, a "Compacts at" choice. Hidden only while
 * `context` is null; right after a compaction, `used` 0, it is an empty ring.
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
  const breakdown = () => props.breakdown ?? props.context ?? {};
  const sizes = () => (props.budgets && props.onBudget ? budgetSizes(props.budgets, props.budget) : undefined);
  return (
    <Show when={props.context}>
      {(context) => (
        <span class={["sc-context-root", props.class]}>
          <button
            ref={spread(() => api().getTriggerProps())}
            type="button"
            class="sc-context-ring"
            aria-label={`Context: ${ringWords(context())}`}
            title={ringWords(context())}
            data-level={fraction() >= WARNED ? "warning" : fraction() >= NOTICED ? "noticed" : undefined}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <circle class="sc-context-ring-track" cx="8" cy="8" r={RADIUS} />
              {/* pathLength 100 makes the dash's length the percent filled; it starts at 12 o'clock. */}
              <circle class="sc-context-ring-fill" cx="8" cy="8" r={RADIUS} pathLength="100" stroke-dasharray={`${fraction() * 100} 100`} transform="rotate(-90 8 8)" />
            </svg>
          </button>
          {/* Beside the button rather than in a portal, so it keeps the theme of the page part around it;
              fixed to the window, so a pane that scrolls or clips doesn't cut it. */}
          <div ref={spread(() => api().getPositionerProps())} class="pt-menu-positioner">
            <div ref={spread(() => api().getContentProps())} class="sc-context-popover">
              <div ref={spread(() => api().getTitleProps())} class="sc-context-title">
                Context
              </div>
              <p class="sc-context-summary">{summaryWords(context())}</p>
              <div class="sc-context-bar" aria-hidden="true">
                <span class="sc-context-bar-used" style={{ "inline-size": `${barParts(context()).used}%` }} />
                <span class="sc-context-bar-left" style={{ "inline-size": `${barParts(context()).left}%` }} />
                <span class="sc-context-bar-rest" style={{ "inline-size": `${barParts(context()).rest}%` }} />
              </div>
              <Show when={breakdown().last_turn}>{(turn) => <p class="sc-context-turn">Last turn: {turnWords(turn())}</p>}</Show>
              <Show when={breakdown().turns_total}>{(total) => <p class="sc-context-turn">This chat: {turnWords(total())}</p>}</Show>
              <Show when={sizes()}>
                {(shown) => (
                  <fieldset class="sc-context-budgets">
                    <legend class="sc-context-budgets-label">Compacts at</legend>
                    <div class="sc-context-segments">
                      <For each={[undefined, ...shown()]}>
                        {(size) => (
                          <label class="sc-context-segment">
                            <input type="radio" class="sc-visually-hidden" name={`${id}-budget`} checked={size === props.budget} onChange={() => props.onBudget?.(size)} />
                            {size === undefined ? "Default" : formatTokens(size)}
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
      )}
    </Show>
  );
}
