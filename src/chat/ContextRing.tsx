import { Show } from "solid-js";
import type { ContextTokens } from "./agentChat.gen";
import { formatTokens } from "./names";

export interface ContextRingProps {
  /** How full the session's context is, as eevee-chat's chat state gives it; null hides the ring. */
  context: ContextTokens | null | undefined;
  class?: string;
}

/** Fractions of the limit at which the ring turns from muted to the text color, and to the warning color. */
const NOTICED = 0.7;
const WARNED = 0.9;

/** The circle's radius in its 16-unit box, leaving room for the stroke. */
const RADIUS = 6;

/**
 * A 16-pixel circle that fills as the agent's context nears the size at which it compacts, or the
 * model's window when the session set no budget: muted under 70%, the text color from 70%, and the
 * warning color from 90%. Its tooltip and accessible name say "312k of 500k tokens before it
 * compacts", or "312k of 1M tokens" without a budget. Hidden while `context` is null, while `used`
 * is 0 (right after a compaction), and when neither limit is known.
 */
export function ContextRing(props: ContextRingProps) {
  const shown = () => {
    const context = props.context;
    const limit = context?.compacts_at ?? context?.window;
    if (!context || context.used <= 0 || !limit) return undefined;
    const words = `${formatTokens(context.used)} of ${formatTokens(limit)} tokens${context.compacts_at ? " before it compacts" : ""}`;
    return { words, fraction: Math.min(1, context.used / limit) };
  };
  return (
    <Show when={shown()}>
      {(ring) => (
        <span
          role="img"
          class={["sc-context-ring", props.class]}
          aria-label={ring().words}
          title={ring().words}
          data-level={ring().fraction >= WARNED ? "warning" : ring().fraction >= NOTICED ? "noticed" : undefined}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle class="sc-context-ring-track" cx="8" cy="8" r={RADIUS} />
            {/* pathLength 100 makes the dash's length the percent filled; it starts at 12 o'clock. */}
            <circle
              class="sc-context-ring-fill"
              cx="8"
              cy="8"
              r={RADIUS}
              pathLength="100"
              stroke-dasharray={`${ring().fraction * 100} 100`}
              transform="rotate(-90 8 8)"
            />
          </svg>
        </span>
      )}
    </Show>
  );
}
