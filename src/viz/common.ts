// What the view components share: scales, ticks, number words, tones, marker shapes, and the
// series palette. Ported from Golem's hill-climb charts (page/src/hillclimb/charts/common.ts).
import type { Metric, MetricDef, Order, Tone, View } from "./spec";

/** Maps [d0, d1] onto [r0, r1]. */
export const scale = (d0: number, d1: number, r0: number, r1: number) => (value: number) => r0 + ((value - d0) / (d1 - d0 || 1)) * (r1 - r0);

/** A step of 1, 2, or 5 × 10ⁿ that splits span into about count parts. */
export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count) || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

/**
 * An axis for these values: the metric's min and max when set, else the values' extent widened to
 * nice steps of about a fifth of it; and about `count` ticks. Fewer ticks (a compact chart) keep the
 * same ends, so scores from 1 to 5 still run from 1 to 5 with ticks at 2 and 4.
 */
export function axisFor(values: readonly number[], fixed: { min?: number; max?: number } = {}, count = 5): { min: number; max: number; ticks: number[] } {
  const finite = values.filter(Number.isFinite);
  let min = fixed.min ?? Math.min(...finite);
  let max = fixed.max ?? Math.max(...finite);
  if (!Number.isFinite(min) || !Number.isFinite(max)) [min, max] = [0, 1];
  if (min === max) [min, max] = [min - 1, max + 1];
  const ends = niceStep(max - min, Math.max(count, 5));
  if (fixed.min === undefined) min = Number((Math.floor(min / ends) * ends).toFixed(10));
  if (fixed.max === undefined) max = Number((Math.ceil(max / ends) * ends).toFixed(10));
  const step = niceStep(max - min, count);
  const ticks: number[] = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max + step / 1e6; tick += step) ticks.push(Number(tick.toFixed(10)));
  return { min, max, ticks };
}

/** An axis that may be logarithmic: its ends, its ticks, and whether it is log. */
export interface ScaleAxis {
  min: number;
  max: number;
  ticks: number[];
  log: boolean;
}

/** How far a fitted log axis reaches past the values, as a factor: an eighth of a power of ten. */
const LOG_PAD = 10 ** 0.125;

/**
 * A linear axis as axisFor, or a log axis for `scale: "log"`: fitted to the values, an eighth of a
 * power of ten past each end (or the fixed min and max), so times from 1.5 to 20 s run from about
 * 1.1 to 27, not 1 to 50. Ticks at 1, 2, and 5 times each power, or at 1 and 3, or at each power
 * only: the densest that keeps them to `count` + 1.
 */
export function scaleAxis(values: readonly number[], fixed: { min?: number; max?: number; scale?: "linear" | "log" } = {}, count = 5): ScaleAxis {
  if (fixed.scale !== "log") return { ...axisFor(values, fixed, count), log: false };
  const positive = values.filter((v) => Number.isFinite(v) && v > 0);
  let min = fixed.min ?? Math.min(...positive) / LOG_PAD;
  let max = fixed.max ?? Math.max(...positive) * LOG_PAD;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0) [min, max] = [1, 10];
  if (min >= max) max = min * 10;
  const ticksWith = (steps: number[]) => {
    const ticks: number[] = [];
    for (let power = Math.floor(Math.log10(min)); power <= Math.ceil(Math.log10(max)); power++)
      for (const step of steps) {
        const tick = Number((step * 10 ** power).toPrecision(6));
        if (tick >= min * (1 - 1e-9) && tick <= max * (1 + 1e-9)) ticks.push(tick);
      }
    return ticks;
  };
  const choices = [[1, 2, 5], [1, 3], [1]];
  // The densest choice with at most count + 1 ticks and at least two; a very narrow axis keeps the densest.
  const ticks = choices.map(ticksWith).find((t) => t.length <= count + 1 && t.length >= 2) ?? ticksWith(choices[0]);
  return { min, max, ticks, log: true };
}

/** Maps a value on the axis onto [r0, r1]. */
export const place = (axis: ScaleAxis, r0: number, r1: number) =>
  axis.log ? (value: number) => scale(Math.log10(axis.min), Math.log10(axis.max), r0, r1)(Math.log10(Math.max(value, axis.min / 1e6))) : scale(axis.min, axis.max, r0, r1);

/** A number as text: `decimals` digits, or up to 2 without trailing zeros (2 significant digits under 0.1); "—" for none. */
export function formatNumber(value: number | null | undefined, decimals?: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (decimals !== undefined) return value.toFixed(decimals);
  // Two significant digits under 0.1, so a cost of 0.011 doesn't read as 0.01.
  if (value !== 0 && Math.abs(value) < 0.1) return String(Number(value.toPrecision(2)));
  return String(Number(value.toFixed(Math.abs(value) >= 100 ? 0 : 2)));
}

/** "0.91 points", with the metric's unit and decimals. */
export const withUnit = (value: number | null | undefined, metric?: Metric) => {
  const text = formatNumber(value, metric?.decimals);
  return metric?.unit && text !== "—" ? `${text} ${metric.unit}` : text;
};

/** "higher is better", "closest to 0 is better", or "" when the metric doesn't say. */
export const betterWords = (metric?: Metric) => (metric?.better === "target" ? `closest to ${formatNumber(metric.target)} is better` : metric?.better ? `${metric.better} is better` : "");

/** A metric's name with its unit, its good direction, its scale, and what its ranges are, for the caption. */
export function metricLine(metric?: Metric): string {
  if (!metric) return "";
  const interval = metric.interval ? `ranges: ${formatNumber(metric.interval.level * 100)}% from ${metric.interval.method}` : "";
  return [metric.label + (metric.unit ? ` (${metric.unit})` : ""), betterWords(metric), metric.scale === "log" ? "log scale" : "", interval].filter(Boolean).join(", ");
}

export { cellParts } from "./spec";

/** The metrics a view carries: its own definitions, or the experiment's that its ids name. */
export function metricDefs(view: View, parent?: readonly MetricDef[]): MetricDef[] {
  if (!view.metrics?.length) return [];
  if (typeof view.metrics[0] === "string") return (view.metrics as string[]).flatMap((id) => parent?.filter((m) => m.id === id) ?? []);
  return view.metrics as MetricDef[];
}

/** How good a value is, smaller first: by the metric's direction, or highest first when it has none. */
export const goodness = (value: number, metric?: Metric) =>
  metric?.better === "lower" ? value : metric?.better === "target" ? Math.abs(value - (metric.target ?? 0)) : -value;

/**
 * Items sorted by a value, best first (or highest first when the metric has no direction), reversed
 * for worst first; items without a value go last either way. Each gets its competition rank counted
 * from the best (1, 2, 2, 4), or null without a value.
 */
export function sortByMetric<T>(items: readonly T[], valueOf: (item: T) => number | null | undefined, metric: Metric | undefined, order: Order): { item: T; rank: number | null }[] {
  const measured = items.filter((item) => typeof valueOf(item) === "number").sort((a, b) => goodness(valueOf(a)!, metric) - goodness(valueOf(b)!, metric));
  const keys = measured.map((item) => goodness(valueOf(item)!, metric));
  const ranked = measured.map((item, i) => ({ item, rank: keys.indexOf(keys[i]) + 1 as number | null }));
  if (order === "worst_first") ranked.reverse();
  return [...ranked, ...items.filter((item) => typeof valueOf(item) !== "number").map((item) => ({ item, rank: null }))];
}

/** The order button's text: "Best first" or "Worst first", or "Highest first" and "Lowest first" for a metric with no direction. */
export const orderWords = (order: Order, metric?: Metric) => (metric?.better ? (order === "best_first" ? "Best first" : "Worst first") : order === "best_first" ? "Highest first" : "Lowest first");

/** A rank as text: "3", or the app's rank range "1–4". */
export const rankText = (rank: number | null, range?: [number, number]) => (range ? (range[0] === range[1] ? String(range[0]) : `${range[0]}–${range[1]}`) : rank === null ? "—" : String(rank));

const TONE_WORDS: Record<Tone, string> = { good: "better", bad: "worse", warn: "check", neutral: "" };

/**
 * A mark's visible text, its parts as drawn and joined by spaces, which its name starts with, so
 * that a person who says what they see, as with voice control, names the mark (WCAG 2.5.3, axe's
 * "label-content-name-mismatch"). The mark's DOM has a space between the same parts.
 */
export const shownText = (parts: readonly (string | number | null | undefined | false)[]) =>
  parts.filter((part): part is string | number => part !== null && part !== undefined && part !== false && String(part).trim() !== "").join(" ");

/** The word written beside a mark: its own words, else its tone's default. */
export const toneWord = (tone?: Tone, words?: string) => words ?? (tone ? TONE_WORDS[tone] : "");

/** The color a tone's mark and word are drawn in, from Sigil's chart tokens. */
export const TONE_COLORS: Record<Tone, string> = {
  good: "var(--s-chart-positive)",
  bad: "var(--s-chart-negative)",
  warn: "var(--s-chart-warning)",
  neutral: "var(--s-chart-neutral)",
};

/** How many colors the series palette has: --s-chart-series-1 … --s-chart-series-16. */
export const SERIES_COLORS = 16;

/** The color of the item at index (from 0); the palette repeats after 16 with other shapes. */
export const seriesColor = (index: number) => `var(--s-chart-series-${(index % SERIES_COLORS) + 1})`;

/** Marker shapes, so color is never the only key: the item at index draws SHAPES[index % 6]. */
export const SHAPES = ["circle", "square", "triangle", "diamond", "triangle-down", "cross"] as const;
export type Shape = (typeof SHAPES)[number];
export const shapeOf = (index: number): Shape => SHAPES[index % SHAPES.length];

/** The SVG path of a marker centred on (x, y) with radius r. */
export function shapePath(shape: Shape, x: number, y: number, r: number): string {
  const p = (dx: number, dy: number) => `${(x + dx).toFixed(1)},${(y + dy).toFixed(1)}`;
  switch (shape) {
    case "circle":
      return `M${p(-r, 0)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
    case "square":
      return `M${p(-r * 0.85, -r * 0.85)}H${(x + r * 0.85).toFixed(1)}V${(y + r * 0.85).toFixed(1)}H${(x - r * 0.85).toFixed(1)}Z`;
    case "triangle":
      return `M${p(0, -r * 1.1)}L${p(r, r * 0.8)}L${p(-r, r * 0.8)}Z`;
    case "triangle-down":
      return `M${p(0, r * 1.1)}L${p(r, -r * 0.8)}L${p(-r, -r * 0.8)}Z`;
    case "diamond":
      return `M${p(0, -r * 1.2)}L${p(r, 0)}L${p(0, r * 1.2)}L${p(-r, 0)}Z`;
    case "cross": {
      const t = r * 0.4;
      return `M${p(-t, -r)}H${(x + t).toFixed(1)}V${(y - t).toFixed(1)}H${(x + r).toFixed(1)}V${(y + t).toFixed(1)}H${(x + t).toFixed(1)}V${(y + r).toFixed(1)}H${(x - t).toFixed(1)}V${(y + t).toFixed(1)}H${(x - r).toFixed(1)}V${(y - t).toFixed(1)}H${(x - t).toFixed(1)}Z`;
    }
  }
}

/** Competition ranks for values sorted best first: equal values share a rank (1, 2, 2, 4). */
export function ranks(sorted: readonly number[]): number[] {
  return sorted.map((value) => sorted.indexOf(value) + 1);
}

/** The best value so far at each point, by which way is better. */
export function bestSoFar(values: readonly number[], better: Metric["better"] = "higher"): number[] {
  let best = Number.NaN;
  return values.map((value) => (best = Number.isNaN(best) || (better === "lower" ? value < best : value > best) ? value : best));
}

/**
 * Moves label positions apart so no two are closer than gap, keeping their order, each as near its
 * mark as it can and inside [min, max] when the stack fits. Two sweeps, enough for the few dozen end
 * labels a chart has.
 */
export function spreadApart(positions: readonly number[], gap: number, min = -Infinity, max = Infinity): number[] {
  const order = positions.map((at, index) => ({ at: Math.min(max, Math.max(min, at)), index })).sort((a, b) => a.at - b.at);
  for (let i = 1; i < order.length; i++) order[i].at = Math.max(order[i].at, order[i - 1].at + gap);
  if (order.length && order[order.length - 1].at > max) {
    order[order.length - 1].at = max;
    for (let i = order.length - 2; i >= 0; i--) order[i].at = Math.min(order[i].at, order[i + 1].at - gap);
  }
  const result: number[] = [];
  for (const item of order) result[item.index] = item.at;
  return result;
}

/** Enter or Space on a focused SVG mark acts as its click, as on a button. */
export const pressKeys = (act: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  act();
};

const MINUTE = 60_000;
const DAY_MINUTES = 1_440;
/** The steps between time ticks, in minutes: the smallest that keeps an axis to `count` ticks wins. */
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, DAY_MINUTES, 2 * DAY_MINUTES, 7 * DAY_MINUTES, 14 * DAY_MINUTES];

/** A time's calendar fields in the reader's time zone, or in UTC; `at` makes a time from them again, carrying any field past its range (minute 75 is 1:15). */
const zone = (utc: boolean) =>
  utc
    ? { fields: (d: Date) => [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()], at: (y: number, mo: number, d: number, h: number, mi: number) => Date.UTC(y, mo, d, h, mi) }
    : { fields: (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], at: (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi).getTime() };

/**
 * Ticks for a time axis from min to max (milliseconds), at most `count`, on round clock times or
 * midnights in the reader's time zone (or UTC): every 15 minutes, every 6 hours, every 2 days. Steps
 * of a day or more start at min's midnight; past two weeks they are whole weeks.
 */
export function timeTicks(min: number, max: number, count: number, utc = false): { ticks: number[]; step: number } {
  const span = (max - min) / MINUTE;
  const step = TIME_STEPS.find((minutes) => span / minutes <= Math.max(1, count - 1)) ?? 7 * DAY_MINUTES * Math.ceil(span / Math.max(1, count - 1) / (7 * DAY_MINUTES));
  const { fields, at } = zone(utc);
  const [y, mo, d, h, mi] = fields(new Date(min));
  // Walk on the calendar, not in milliseconds, so ticks stay on the hour, or at midnight, across a daylight saving change.
  const tick =
    step < 60 ? (i: number) => at(y, mo, d, h, Math.floor(mi / step) * step + i * step)
    : step < DAY_MINUTES ? (i: number) => at(y, mo, d, Math.floor(h / (step / 60)) * (step / 60) + (i * step) / 60, 0)
    : (i: number) => at(y, mo, d + (i * step) / DAY_MINUTES, 0, 0);
  const ticks: number[] = [];
  // A time the clocks skip, such as 2 AM when they spring forward, comes out as the next tick's; draw it once.
  for (let i = 0; tick(i) <= max; i++) if (tick(i) >= min && tick(i) > (ticks.at(-1) ?? -Infinity)) ticks.push(tick(i));
  return { ticks, step: step * MINUTE };
}

/**
 * A time as an axis or a point names it, in the reader's time zone and locale ("9:52 AM", "Dec 23",
 * "Dec 23, 9:52 AM"), or in UTC ("17:52 UTC", "Dec 23", "Dec 23, 17:52 UTC"). `as`: `clock` for the
 * time of day, `date` for the day, `both` for a point.
 */
export function timeText(value: number, as: "clock" | "date" | "both", utc = false): string {
  const date = new Date(value);
  const day = date.toLocaleDateString(utc ? "en" : undefined, { month: "short", day: "numeric", ...(utc ? { timeZone: "UTC" } : {}) });
  const clock = utc ? `${date.toISOString().slice(11, 16)} UTC` : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return as === "clock" ? clock : as === "date" ? day : `${day}, ${clock}`;
}

/** A time tick's label: its day when the ticks are a day or more apart or it falls on midnight, so an axis over two days names each; else its clock time. */
export function timeTickText(value: number, step: number, utc = false): string {
  const [, , , hours, minutes] = zone(utc).fields(new Date(value));
  return timeText(value, step >= DAY_MINUTES * MINUTE || (hours === 0 && minutes === 0) ? "date" : "clock", utc);
}
