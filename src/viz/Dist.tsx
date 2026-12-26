import { createMemo, For, Show } from "solid-js";
import { formatNumber, place, scaleAxis, seriesColor, shownText, toneWord } from "./common";
import { firstRows, Frame, MoreInLarger, PickButton, tickCount, ToneWord, type TableModel, type ViewContext } from "./Frame";
import type { DistMode, DistRow, DistView } from "./spec";

/** Under this many values per row, auto draws every value; up to RAINCLOUD_MAX, a raincloud; above, a box. */
const POINTS_BELOW = 20;
const RAINCLOUD_MAX = 200;
/** Whole numbers with at most this many distinct values count as discrete scores. */
const DISCRETE_LEVELS = 10;
const DOT = 3.2;
const DOT_STEP = 7.5;
/**
 * With stack "across": each dot's radius, the distance between dots side by side (and between
 * lines of them), the row's height, and how many equal values sit side by side before the next
 * line. Compact, dots are larger and apart, so their colors stay distinct on a narrow track.
 */
const ACROSS = {
  full: { radius: 2.56, step: 4, height: 16, perLine: Infinity },
  compact: { radius: 4, step: 9, height: 22, perLine: 6 },
};
/** Values closer than this share of the axis stack as one, in points mode. */
const STACK_BIN = 1 / 80;
/** The darkest and lightest count segment, as heat percentages; the text keeps 4.5:1 up to the darkest, as in the heatmap. */
const LIGHTEST = 8;
const DARKEST = 45;
const DENSITY_STEPS = 60;

type Drawn = Exclude<DistMode, "auto">;

const measured = (row: DistRow) => row.values.filter((v): v is number => v !== null);

/** A row's measured values with each one's group, if the row has groups. */
const measuredWithGroups = (row: DistRow) => row.values.flatMap((value, i) => (value === null ? [] : [{ value, group: row.groups?.[i] }]));

/** The value at share q of sorted values, interpolating between neighbours (the usual "type 7" rule). */
function quantile(sorted: readonly number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + ((sorted[Math.min(low + 1, sorted.length - 1)] ?? sorted[low]) - sorted[low]) * (at - low);
}

/** What a box draws: the ends, the quartiles, and the median. Drawing needs them; the producer passes nothing else. */
function fiveNumbers(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return { min: sorted[0], q1: quantile(sorted, 0.25), median: quantile(sorted, 0.5), q3: quantile(sorted, 0.75), max: sorted[sorted.length - 1] };
}

/**
 * The raincloud's outline: a Gaussian kernel density over the axis, with Silverman's bandwidth,
 * scaled so its peak is 1. Only drawn for 20 or more values, where a smooth outline doesn't invent
 * much between them.
 */
function density(values: readonly number[], min: number, max: number): { at: number; height: number }[] {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  const { q1, q3 } = fiveNumbers(values);
  const spread = Math.min(sd, (q3 - q1) / 1.34) || sd || (max - min) / 50;
  const bandwidth = 0.9 * spread * n ** -0.2 || (max - min) / 50;
  const points = Array.from({ length: DENSITY_STEPS + 1 }, (_, i) => {
    const at = min + ((max - min) * i) / DENSITY_STEPS;
    return { at, height: values.reduce((sum, v) => sum + Math.exp(-0.5 * ((at - v) / bandwidth) ** 2), 0) };
  });
  const peak = Math.max(...points.map((p) => p.height)) || 1;
  return points.map((p) => ({ at: p.at, height: p.height / peak }));
}

/** auto's choice: counts for discrete scores, points under 20 values a row, raincloud up to 200, box above. */
export function distMode(data: DistView["data"]): Drawn {
  if (data.mode && data.mode !== "auto") return data.mode;
  const all = data.rows.flatMap(measured);
  if (data.levels || (all.every(Number.isInteger) && new Set(all).size <= DISCRETE_LEVELS)) return "counts";
  const most = Math.max(0, ...data.rows.map((row) => measured(row).length));
  return most < POINTS_BELOW ? "points" : most <= RAINCLOUD_MAX ? "raincloud" : "box";
}

const pct = (share: number) => `${(Math.min(1, Math.max(0, share)) * 100).toFixed(2)}%`;

/**
 * dist: each row's raw values, one row per member on a shared axis. points: every value as a dot,
 * equal values stacked, with a median tick (under 20 values a row). counts: a bar per row split into
 * one segment per discrete score, each segment saying its score and count (scores such as 1 to 5).
 * box: the middle half as a box, the median as a line, whiskers to the ends. raincloud: a half
 * density, a thin box, and every value as a dot. mode "auto" picks one by the data. Rows with a
 * facet draw in one panel per facet; the same id in two facets is the same member, and a click or
 * Enter highlights it in every panel and every view the figure draws. In points mode, rows'
 * `groups` color each dot by its group with a key above, and stack "across" puts equal values
 * side by side in group order, so a row stays one dot tall. Compact, the first 5 rows show (and the
 * highlighted one), with fewer ticks and no note under the chart.
 */
export function Dist(props: { view: DistView; ctx: ViewContext }) {
  const data = () => props.view.data;
  const mode = createMemo(() => distMode(data()));
  const metric = () => props.view.metric;
  const across = () => data().stack === "across";
  const levels = createMemo(() => data().levels ?? [...new Set(data().rows.flatMap(measured))].sort((a, b) => a - b));
  const axis = createMemo(() => {
    const values = data().rows.flatMap(measured);
    return scaleAxis(data().levels ? [...values, ...data().levels!] : values, metric() ?? {}, tickCount(props.ctx));
  });
  // With stack "across", the axis ends sit 10% in, so a cluster of dots at either end stays on the track.
  const x = (value: number) => (across() ? place(axis(), 0.1, 0.9) : place(axis(), 0, 1))(value);
  const on = (row: DistRow) => props.ctx.choice.highlight().includes(row.id);
  const compact = () => props.ctx.mode === "compact";
  const sized = () => ACROSS[props.ctx.mode];
  /** The rows drawn: every one, or compact the first ones and the highlighted one. */
  const drawn = createMemo(() => firstRows(data().rows, props.ctx, on));
  const facets = createMemo(() => {
    const names = [...new Set(drawn().map((row) => row.facet))];
    return names.length === 1 && names[0] === undefined ? [{ name: undefined, rows: drawn() }] : names.map((name) => ({ name: name ?? "Other", rows: drawn().filter((row) => row.facet === name) }));
  });
  const anyOn = () => data().rows.some(on);
  const toggle = (row: DistRow) => props.ctx.choice.setHighlight(on(row) ? [] : [row.id]);
  const picked = () => data().rows.find(on) ?? null;
  /** The groups the rows' values belong to, in the order they first appear; each one's index is its color. */
  const groups = createMemo(() => [...new Set(data().rows.flatMap((row) => row.groups ?? []))]);
  const counts = (row: DistRow) => levels().map((level) => ({ level, count: measured(row).filter((v) => v === level).length }));
  const decimals = () => metric()?.decimals;
  const words = (row: DistRow) => {
    const values = measured(row);
    const missing = row.values.length - values.length;
    const parts: string[] = [`${values.length} ${values.length === 1 ? "value" : "values"}${missing ? ` (${missing} not measured)` : ""}`];
    if (values.length) {
      const five = fiveNumbers(values);
      if (mode() === "counts")
        parts.push(
          counts(row)
            .map(({ level, count }) => `${formatNumber(level, decimals())}: ${count}`)
            .join(", "),
        );
      else if (mode() === "points") {
        const pairs = measuredWithGroups(row);
        const listed = groups().length
          ? groups()
              .filter((group) => pairs.some((pair) => pair.group === group))
              .map((group) => `${group} ${pairs.filter((pair) => pair.group === group).map((pair) => formatNumber(pair.value, decimals())).join(", ")}`)
              .join("; ")
          : values.map((v) => formatNumber(v, decimals())).join(", ");
        parts.push(listed, `median ${formatNumber(five.median, decimals())}`);
      }
      else parts.push(`median ${formatNumber(five.median, decimals())}`, `middle half ${formatNumber(five.q1, decimals())} to ${formatNumber(five.q3, decimals())}`, `range ${formatNumber(five.min, decimals())} to ${formatNumber(five.max, decimals())}`);
    }
    if (row.facet) parts.push(`${data().facet_label ?? "facet"} ${row.facet}`);
    const tone = toneWord(row.tone, row.words);
    if (tone) parts.push(tone);
    return parts.join("; ");
  };
  const table = (): TableModel => {
    const faceted = data().rows.some((row) => row.facet !== undefined);
    const name = metric()?.label ?? "value";
    const head = [{ label: "Name" }, ...(faceted ? [{ label: data().facet_label ?? "Facet" }] : []), { label: "n", numeric: true }];
    const lead = (row: DistRow) => [{ text: row.label, tone: row.tone, words: row.words }, ...(faceted ? [{ text: row.facet ?? "" }] : []), { text: String(measured(row).length), numeric: true }];
    if (mode() === "counts")
      return {
        columns: [...head, ...levels().map((level) => ({ label: `${name} ${formatNumber(level, decimals())}`, numeric: true }))],
        rows: data().rows.map((row) => [...lead(row), ...counts(row).map(({ count }) => ({ text: String(count), numeric: true }))]),
      };
    const stats = ["min", "q1", "median", "q3", "max"] as const;
    const labels = { min: "Min", q1: "Lower quartile", median: "Median", q3: "Upper quartile", max: "Max" };
    return {
      columns: [...head, ...stats.map((stat) => ({ label: labels[stat], numeric: true })), ...(mode() === "points" ? [{ label: "Values" }] : [])],
      rows: data().rows.map((row) => {
        const values = measured(row);
        const five = values.length ? fiveNumbers(values) : null;
        return [
          ...lead(row),
          ...stats.map((stat) => ({ text: formatNumber(five?.[stat], decimals()), numeric: true })),
          ...(mode() === "points" ? [{ text: values.map((v) => formatNumber(v, decimals())).join(", ") }] : []),
        ];
      }),
    };
  };
  /**
   * The dots of points mode: equal values stacked upward from the baseline (level), or with stack
   * "across" side by side in group order, centered on the value (offset, in pixels).
   */
  const stacks = (row: DistRow) => {
    const order = (group: string | undefined) => (group === undefined ? -1 : groups().indexOf(group));
    const pairs = measuredWithGroups(row)
      .sort((a, b) => (across() ? order(a.group) - order(b.group) : 0))
      .map((pair) => ({ ...pair, bin: Math.round(x(pair.value) / STACK_BIN) }));
    const sizes = new Map<number, number>();
    for (const { bin } of pairs) sizes.set(bin, (sizes.get(bin) ?? 0) + 1);
    const seen = new Map<number, number>();
    // Compact, a run of equal values wraps after a few dots, so it stays narrow on a narrow track.
    const { perLine, step } = sized();
    return pairs.map(({ value, group, bin }) => {
      const level = seen.get(bin) ?? 0;
      seen.set(bin, level + 1);
      const inLine = Math.min(perLine, sizes.get(bin)!);
      return {
        value,
        level: across() ? Math.floor(level / perLine) : level,
        offset: across() ? ((level % perLine) - (inLine - 1) / 2) * step : 0,
        color: group === undefined ? undefined : seriesColor(order(group)),
      };
    });
  };
  const trackHeight = (row: DistRow) => {
    if (mode() === "points" && across()) return sized().height + sized().step * Math.max(0, ...stacks(row).map((dot) => dot.level));
    if (mode() === "points") return Math.max(24, 8 + DOT_STEP * Math.max(1, ...stacks(row).map((dot) => dot.level + 1)));
    return mode() === "raincloud" ? 64 : 28;
  };
  /** What each row's track draws, worked out once per change: the read happens here, the JSX only places it. */
  const drawings = createMemo(
    () =>
      new Map(
        data().rows.map((row) => {
          const values = measured(row);
          const height = trackHeight(row);
          const five = values.length ? fiveNumbers(values) : null;
          const total = Math.max(1, values.length);
          let start = 0;
          // Count segments are counts mode's drawing; the other modes draw the values themselves.
          const segments = (mode() === "counts" ? counts(row) : [])
            .filter((c) => c.count > 0)
            .map((c) => {
              const from = start;
              start += c.count / total;
              return { ...c, from, share: c.count / total, heat: LIGHTEST + ((DARKEST - LIGHTEST) * levels().indexOf(c.level)) / Math.max(1, levels().length - 1) };
            });
          const mid = mode() === "box" ? height / 2 : height * 0.62;
          const half = mode() === "box" ? 8 : 4;
          const cloud =
            mode() === "raincloud" && values.length
              ? `M${x(axis().min)},1${density(values, axis().min, axis().max)
                  .map((p) => `L${x(p.at).toFixed(4)},${(1 - p.height * 0.95).toFixed(4)}`)
                  .join("")}L${x(axis().max)},1Z`
              : "";
          return [row, { values, height, five, segments, mid, half, cloud, dots: mode() === "points" ? stacks(row) : [] }] as const;
        }),
      ),
  );
  /** The counts written on a counts-mode track, in order, which the row's name starts with after its label. */
  const countWords = (row: DistRow) => drawings().get(row)!.segments.filter((c) => c.share >= 0.08).map((c) => `${formatNumber(c.level, decimals())}: ${c.count}`);
  const Track = (row: DistRow) => {
    const d = () => drawings().get(row)!;
    return (
      <svg class={{ "dt-dist-track": true, "dt-muted": anyOn() && !on(row) }} style={{ "block-size": `${d().height}px` }} overflow="visible" aria-hidden="true">
        <For each={axis().ticks}>{(tick) => <line class="dt-grid" x1={pct(x(tick))} x2={pct(x(tick))} y1="0" y2="100%" />}</For>
        <For each={d().segments}>
          {(c) => (
            <>
              <rect class="dt-count-segment" x={pct(c.from)} width={pct(c.share)} y="2" height={d().height - 4} style={{ fill: `color-mix(in srgb, var(--s-chart-heat) ${c.heat}%, var(--s-background))` }} />
              <Show when={c.share >= 0.08}>
                {" "}
                <text class="dt-count-text" x={pct(c.from + c.share / 2)} y={d().height / 2 + 4} text-anchor="middle">
                  {formatNumber(c.level, decimals())}: {c.count}
                </text>
              </Show>
            </>
          )}
        </For>
        <Show when={mode() === "points" && d().five}>
          {(f) => <line class="dt-median dt-median-behind" x1={pct(x(f().median))} x2={pct(x(f().median))} y1="0" y2="100%" />}
        </Show>
        <For each={d().dots}>
          {(dot) => (
            <svg x={pct(x(dot.value))} y={across() ? sized().height / 2 + dot.level * sized().step : d().height - 4 - DOT - dot.level * DOT_STEP} overflow="visible">
              <circle class="dt-dist-dot" cx={dot.offset} r={across() ? sized().radius : DOT} style={dot.color ? { fill: dot.color } : undefined} />
            </svg>
          )}
        </For>
        <Show when={d().cloud}>
          <svg x="0" y="0" width="100%" height={d().mid - 2} viewBox="0 0 1 1" preserveAspectRatio="none" overflow="visible">
            <path class="dt-density" vector-effect="non-scaling-stroke" d={d().cloud} />
          </svg>
        </Show>
        <Show when={(mode() === "box" || mode() === "raincloud") && d().five}>
          {(f) => (
            <>
              <line class="dt-whisker" x1={pct(x(f().min))} x2={pct(x(f().q1))} y1={d().mid} y2={d().mid} />
              <line class="dt-whisker" x1={pct(x(f().q3))} x2={pct(x(f().max))} y1={d().mid} y2={d().mid} />
              <rect class="dt-box-iqr" x={pct(x(f().q1))} width={pct(x(f().q3) - x(f().q1))} y={d().mid - d().half} height={d().half * 2} />
              <line class="dt-median" x1={pct(x(f().median))} x2={pct(x(f().median))} y1={d().mid - d().half} y2={d().mid + d().half} />
            </>
          )}
        </Show>
        <Show when={mode() === "raincloud"}>
          <For each={d().values}>
            {(value, i) => (
              <svg x={pct(x(value))} y={d().mid + d().half + 4 + ((i() * 7) % 11) * 1.1} overflow="visible">
                <circle class="dt-dist-dot dt-rain" r={1.8} />
              </svg>
            )}
          </For>
        </Show>
      </svg>
    );
  };
  const summaryText = (row: DistRow) => {
    const values = measured(row);
    if (!values.length) return "—";
    const five = fiveNumbers(values);
    if (mode() === "counts") return `n ${values.length}`;
    // Compact, the median alone; the row's name and details give n.
    return compact() ? `median ${formatNumber(five.median, decimals())}` : `median ${formatNumber(five.median, decimals())}, n ${values.length}`;
  };
  return (
    <Frame
      view={props.view}
      ctx={props.ctx}
      table={table}
      hint="Click a row, or focus it and press Enter, for its values."
      top={
        <>
        <Show when={mode() === "points" && groups().length > 0}>
          <ul class="dt-key" aria-label={data().group_label ?? "Groups"}>
            <Show when={data().group_label}>{(label) => <li class="dt-key-name">{label()}:</li>}</Show>
            <For each={groups()}>
              {(group, index) => (
                <li>
                  <svg class="dt-swatch" viewBox="-7 -7 14 14" aria-hidden="true">
                    <circle r="5" fill={seriesColor(index())} />
                  </svg>
                  {group}
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={!compact() && mode() === "counts"}>
          <p class="dt-order">
            Each bar splits a row's values by {metric()?.label ?? "score"}, {formatNumber(levels()[0], decimals())} at the left to {formatNumber(levels().at(-1), decimals())} at the right, darker for higher; a segment says its{" "}
            {metric()?.label ?? "score"} and count.
          </p>
        </Show>
        </>
      }
      picked={picked() !== null}
      details={
        <Show when={picked()}>
          {(row) => (
            <p>
              <strong>{row().label}</strong>: {words(row())}.<PickButton target={row().ref} ctx={props.ctx} />
            </p>
          )}
        </Show>
      }
    >
      <div class="dt-rows" data-mode={mode()}>
        <Show when={mode() !== "counts"}>
          <div class="dt-distgrid dt-rows-axis" aria-hidden="true">
            <span />
            <svg class="dt-track" overflow="visible">
              <For each={axis().ticks}>
                {(tick, index) => (
                  <text x={pct(x(tick))} y="70%" text-anchor={index() === 0 ? "start" : index() === axis().ticks.length - 1 ? "end" : "middle"}>
                    {formatNumber(tick)}
                  </text>
                )}
              </For>
            </svg>
            <span />
          </div>
        </Show>
        <For each={facets()}>
          {(facet) => (
            <>
              <Show when={facet.name}>{(name) => <p class="dt-facet-title">{data().facet_label ? `${data().facet_label}: ${name()}` : name()}</p>}</Show>
              <ul class="dt-rows-list" aria-label={facet.name}>
                <For each={facet.rows}>
                  {(row) => (
                    <li>
                      <button type="button" class="dt-distgrid dt-row" aria-pressed={on(row) ? "true" : "false"} aria-label={`${shownText([row.label, ...countWords(row), summaryText(row), toneWord(row.tone, row.words)])}: ${words(row)}`} onClick={() => toggle(row)}>
                        <span class="dt-label">{row.label}</span>{" "}
                        {Track(row)}{" "}
                        <span class="dt-value">
                          {summaryText(row)} <ToneWord tone={row.tone} words={row.words} />
                        </span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </>
          )}
        </For>
        <MoreInLarger total={data().rows.length} shown={drawn().length} />
        <Show when={!compact() && (mode() === "points" || mode() === "box" || mode() === "raincloud")}>
          <p class="dt-axis-note">
            {mode() === "points"
              ? across()
                ? `One dot per value, equal values side by side${groups().length ? ` in ${data().group_label ?? "group"} order` : ""}; the line is the median.`
                : "One dot per value, equal values stacked; the line is the median."
              : `The box is the middle half, the line in it the median, the whiskers reach the lowest and highest values${mode() === "raincloud" ? "; above, the values' density; below, every value" : ""}.`}
          </p>
        </Show>
      </div>
    </Frame>
  );
}
