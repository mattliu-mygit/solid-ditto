// SVG and list pieces the line charts (ladder, series) and scatter share.
import { For, Show } from "solid-js";
import { formatNumber, seriesColor, shapeOf, shapePath, shownText, toneWord } from "./common";
import { firstRows, MoreInLarger, ToneWord, type ViewContext } from "./Frame";
import type { Tone } from "./spec";

/** A marker of the item at index: its color and its shape. */
export function Mark(props: { index: number; x: number; y: number; r?: number; class?: string }) {
  return <path class={props.class} d={shapePath(shapeOf(props.index), props.x, props.y, props.r ?? 4)} fill={seriesColor(props.index)} />;
}

/** The marker alone, for a legend or a key. */
export function Swatch(props: { index: number }) {
  return (
    <svg class="dt-swatch" viewBox="-7 -7 14 14" aria-hidden="true">
      <path d={shapePath(shapeOf(props.index), 0, 0, 5)} fill={seriesColor(props.index)} />
    </svg>
  );
}

/** Horizontal grid lines with their values at the left, and the axis's name rotated beside them. */
export function YAxis(props: { ticks: number[]; y: (value: number) => number; left: number; right: number; label?: string }) {
  return (
    <g class="dt-axis">
      <For each={props.ticks}>
        {(tick) => (
          <>
            <line class="dt-grid" x1={props.left} x2={props.right} y1={props.y(tick)} y2={props.y(tick)} />
            <text x={props.left - 6} y={props.y(tick) + 4} text-anchor="end">
              {formatNumber(tick)}
            </text>
          </>
        )}
      </For>
    </g>
  );
}

export interface LegendItem {
  id: string;
  index: number;
  label: string;
  /** After the label, such as the member's metric value. */
  value?: string;
  tone?: Tone;
  words?: string;
  /** The button's whole meaning, for its accessible name; one that doesn't start with the item's visible text gets it in front. */
  aria: string;
}

/** Lower case, with no stops or commas and single spaces, to compare a name with a mark's visible text. */
const plain = (text: string) => text.toLowerCase().replace(/[.,:;!?]/g, "").replace(/\s+/g, " ").trim();

/**
 * A legend item's name: its `aria` when that starts with the item's visible text, else the visible
 * text, then the rest of `aria` past its own "1. label" at the start.
 */
function legendName(item: LegendItem) {
  const shown = shownText([item.index + 1, item.label, item.value, toneWord(item.tone, item.words)]);
  if (plain(item.aria).startsWith(plain(shown))) return item.aria;
  const own = `${item.index + 1}. ${item.label}`;
  const rest = item.aria.startsWith(own) ? item.aria.slice(own.length).replace(/^[:,;.]?\s*/, "") : item.aria;
  return rest ? `${shown}: ${rest}` : shown;
}

/**
 * The key to a chart's lines or groups: each item's marker, number, and label, as a button that
 * picks it (and picks it off again). It is the keyboard's way to every line. With `ctx` and compact,
 * it lists the first 5 items and the picked one, and says how many more Maximize shows.
 */
export function Legend(props: { label: string; items: LegendItem[]; picked: string | null; onPick: (id: string | null) => void; ctx?: ViewContext }) {
  const shown = () => (props.ctx ? firstRows(props.items, props.ctx, (item) => item.id === props.picked) : props.items);
  return (
    <>
    <ol class="dt-legend" aria-label={props.label}>
      <For each={shown()}>
        {(item) => (
          <li>
            <button type="button" class="dt-legend-item" aria-pressed={props.picked === item.id ? "true" : "false"} aria-label={legendName(item)} onClick={() => props.onPick(props.picked === item.id ? null : item.id)}>
              <Swatch index={item.index} />
              <span class="dt-legend-number">{item.index + 1}</span>{" "}
              <span class="dt-label">{item.label}</span>
              <Show when={item.value}>
                {" "}
                <span class="dt-value">{item.value}</span>
              </Show>
              {" "}
              <ToneWord tone={item.tone} words={item.words} />
            </button>
          </li>
        )}
      </For>
    </ol>
    <MoreInLarger total={props.items.length} shown={shown().length} />
    </>
  );
}
