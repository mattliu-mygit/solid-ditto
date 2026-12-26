import { createMemo, For, Show } from "solid-js";
import { cellParts, formatNumber, place, rankText, scaleAxis, seriesColor, shapeOf, shapePath, shownText, sortByMetric, TONE_COLORS, toneWord, withUnit } from "./common";
import { firstRows, Frame, MoreInLarger, Pickers, PickButton, tickCount, ToneWord, useMetric, type CellModel, type TableModel, type ViewContext } from "./Frame";
import type { IntervalsView, Metric, MetricValue, RankingView, ValueRow } from "./spec";

const percent = (value: number) => `${Math.min(100, Math.max(0, value)).toFixed(2)}%`;

/** A small marker drawn at a percentage across a row's track, in its group's color or `color`. */
function Marker(props: { at: string; index: number; color?: string; size?: number; muted?: boolean }) {
  return (
    <svg x={props.at} y="50%" overflow="visible" class={{ "dt-marker": true, "dt-muted": props.muted }}>
      <path d={shapePath(shapeOf(props.index), 0, 0, props.size ?? 5)} fill={props.color ?? seriesColor(props.index)} />
    </svg>
  );
}

interface Entry {
  row: ValueRow;
  /** The rank counted from the best, the place in the given order (intervals), or null: not measured, or no direction. */
  rank: number | null;
}

/**
 * ranking and intervals: one row per thing, each a button with its rank (ranking) or place, its
 * label, its value as a mark on a shared axis with its range, the value in words, and its tone word.
 * ranking sorts best first by the metric's direction (highest first without one), and the order
 * button turns it worst first; rank 1 stays the best. intervals keeps the given order and draws the
 * reference as a dashed line. With `metrics`, the reader picks the metric, and the axis, the ranks,
 * the words, and the table follow it. Rows with a facet draw in one panel per facet on the same
 * axis. A click or Enter highlights a row, writes its values under the chart, and highlights the
 * same id in every other view the figure draws. Compact, the first 5 rows show (and the highlighted
 * one), and labels and word columns end in "…" with the whole text in the row's name and details.
 * A row's count, when it has one, shows in place of its value in both.
 */
export function Rows(props: { view: RankingView | IntervalsView; ctx: ViewContext }) {
  const m = useMetric(
    () => props.view,
    () => props.ctx,
  );
  const ranking = () => props.view.kind === "ranking";
  const multi = () => m.defs().length > 0;
  /** The metric the chart shows: the picked one, or the view's single metric. */
  const metric = (): Metric | undefined => m.active() ?? props.view.metric;
  const reference = () => (props.view.kind === "intervals" ? props.view.data.reference : undefined);
  const cell = (row: ValueRow): MetricValue =>
    multi() ? cellParts(row.by_metric?.[m.active()!.id]) : { value: row.value ?? null, lo: row.lo, hi: row.hi, n: row.n, count: row.count, rank_range: row.rank_range, tone: row.tone, words: row.words };
  /** With metrics, a metric with no good direction has no tones: its words show in gray. */
  const toned = (c: MetricValue) => (multi() && !metric()?.better ? { tone: "neutral" as const, words: toneWord(c.tone, c.words) || undefined } : { tone: c.tone, words: c.words });
  const entries = createMemo((): Entry[] => {
    const rows = props.view.data.rows;
    if (!ranking()) return rows.map((row, index) => ({ row, rank: index + 1 }));
    // A metric picked from several ranks only with a direction; a single metric ranks as it always has.
    const ranked = !multi() || metric()?.better !== undefined;
    return sortByMetric(rows, (row) => cell(row).value, metric(), props.ctx.choice.order()).map(({ item, rank }) => ({ row: item, rank: ranked ? rank : null }));
  });
  const compact = () => props.ctx.mode === "compact";
  const on = (row: ValueRow) => props.ctx.choice.highlight().includes(row.id);
  /** The rows drawn: every one, or compact the first ones and the highlighted one. */
  const drawn = createMemo(() => firstRows(entries(), props.ctx, (entry) => on(entry.row)));
  const facets = createMemo(() => {
    const names = [...new Set(drawn().map((entry) => entry.row.facet))];
    return names.length === 1 && names[0] === undefined ? [{ name: undefined, entries: drawn() }] : names.map((name) => ({ name: name ?? "Other", entries: drawn().filter((entry) => entry.row.facet === name) }));
  });
  const groups = createMemo(() => [...new Set(props.view.data.rows.flatMap((row) => (row.group ? [row.group] : [])))]);
  const groupIndex = (row: ValueRow) => (row.group ? groups().indexOf(row.group) : 0);
  /**
   * A mark's color: its group's when rows have groups; else its tone's, beside the tone's word (such
   * as the leader in green with "first"); else gray, since one color for every row means nothing.
   */
  const markColor = (row: ValueRow) => {
    if (groups().length) return seriesColor(groupIndex(row));
    const tone = toned(cell(row)).tone;
    return tone && tone !== "neutral" && toneWord(tone, toned(cell(row)).words) ? TONE_COLORS[tone] : TONE_COLORS.neutral;
  };
  const axis = createMemo(() => {
    const values = props.view.data.rows.flatMap((row) => {
      const c = cell(row);
      return c.value === null ? [] : [c.value, c.lo ?? c.value, c.hi ?? c.value];
    });
    return scaleAxis([...values, ...(reference() ? [reference()!.value] : [])], metric() ?? {}, tickCount(props.ctx));
  });
  const x = (value: number) => percent(place(axis(), 0, 100)(value));
  const decimals = () => metric()?.decimals;
  const placeWord = (entry: Entry) => (ranking() ? (entry.rank === null && !cell(entry.row).rank_range ? "Unranked" : `Rank ${rankText(entry.rank, cell(entry.row).rank_range)}`) : `${entry.rank}`);
  const words = (row: ValueRow) => {
    const c = cell(row);
    const extras = rowExtras().map((key) => `${key} ${extraText(row, key)}`);
    const label = metric() ? ` ${metric()!.label}` : "";
    const parts = [c.value === null ? `not measured${label}` : `${withUnit(c.value, metric())}${label}${c.count ? ` (${c.count})` : ""}`];
    if (c.lo !== undefined && c.hi !== undefined) parts.push(`range ${formatNumber(c.lo, decimals())} to ${formatNumber(c.hi, decimals())}`);
    if (c.n !== undefined) parts.push(`n ${c.n}`);
    if (row.group) parts.push(`group ${row.group}`);
    if (row.facet) parts.push(`${props.view.data.facet_label ?? "facet"} ${row.facet}`);
    const tone = toneWord(c.tone, c.words);
    if (tone) parts.push(tone);
    return [...parts, ...extras].join(", ");
  };
  /** With show_extra "row": the extra values' names, each a column beside the value. */
  const rowExtras = createMemo(() => (props.view.data.show_extra === "row" ? [...new Set(props.view.data.rows.flatMap((row) => Object.keys(row.extra ?? {})))] : []));
  const extraText = (row: ValueRow, key: string) => {
    const value = row.extra?.[key];
    return typeof value === "string" ? value : formatNumber(value);
  };
  /** Extra values in words, such as a name, get a 12rem column aligned to the start; the value column and the track give up the room. */
  const wordy = createMemo(() => rowExtras().some((key) => props.view.data.rows.some((row) => typeof row.extra?.[key] === "string")));
  /** Compact, the rank column is wide enough for "1–14" and the value column for a tone word only when a row has one. */
  const rankRanges = createMemo(() => props.view.data.rows.some((row) => cell(row).rank_range));
  /** A count such as "12 of 18" takes the value's place and needs a wider compact column. */
  const counts = createMemo(() => props.view.data.rows.some((row) => cell(row).count));
  const toneWords = createMemo(() => props.view.data.rows.some((row) => toneWord(toned(cell(row)).tone, toned(cell(row)).words)));
  const gridStyle = () => ({
    ...(compact() && { "--dt-value-compact": `${(toneWords() ? 3.75 : 0) + (counts() ? 4 : 2.75)}rem`, "--dt-rank-compact": rankRanges() ? "2.25rem" : "1.5rem" }),
    ...(rowExtras().length && { "--dt-extras": String(rowExtras().length), ...(wordy() ? { "--dt-extra-min": "12rem", "--dt-extra-max": "12rem", "--dt-value-max": "4.5rem", "--dt-track-min": "7rem" } : {}) }),
  });
  const anyOn = () => props.view.data.rows.some(on);
  const toggle = (row: ValueRow) => props.ctx.choice.setHighlight(on(row) ? [] : [row.id]);
  const picked = () => entries().find((entry) => on(entry.row)) ?? null;
  const table = (): TableModel => {
    const list = entries();
    const cells = list.map((entry) => cell(entry.row));
    const has = (key: keyof MetricValue) => cells.some((c) => c[key] !== undefined);
    const extras = [...new Set(list.flatMap((entry) => Object.keys(entry.row.extra ?? {})))];
    const others = m.defs().filter((def) => def.id !== m.active()?.id);
    const faceted = list.some((entry) => entry.row.facet !== undefined);
    const valueCell = (c: MetricValue, d?: number): CellModel => ({ text: formatNumber(c.value, d), ...toned(c), numeric: true });
    return {
      columns: [
        { label: "Name" },
        ...(ranking() ? [{ label: "Rank", numeric: true }] : []),
        { label: metric() ? metric()!.label + (metric()!.unit ? ` (${metric()!.unit})` : "") : "Value", numeric: true },
        ...(has("count") ? [{ label: "Count", numeric: true }] : []),
        ...(has("lo") ? [{ label: "Low", numeric: true, range: true }, { label: "High", numeric: true, range: true }] : []),
        ...(has("n") ? [{ label: "n", numeric: true }] : []),
        ...others.map((def) => ({ label: def.label + (def.unit ? ` (${def.unit})` : ""), numeric: true })),
        ...(faceted ? [{ label: props.view.data.facet_label ?? "Facet" }] : []),
        ...(groups().length ? [{ label: "Group" }] : []),
        ...extras.map((label) => ({ label, numeric: true })),
      ],
      rows: list.map((entry, index) => {
        const c = cells[index];
        return [
          { text: entry.row.label },
          ...(ranking() ? [{ text: rankText(entry.rank, c.rank_range), numeric: true }] : []),
          valueCell(c, decimals()),
          ...(has("count") ? [{ text: c.count ?? "", numeric: true }] : []),
          ...(has("lo") ? [{ text: formatNumber(c.lo, decimals()), numeric: true }, { text: formatNumber(c.hi, decimals()), numeric: true }] : []),
          ...(has("n") ? [{ text: formatNumber(c.n), numeric: true }] : []),
          ...others.map((def) => {
            const other = cellParts(entry.row.by_metric?.[def.id]);
            return { text: formatNumber(other.value, def.decimals), numeric: true, ...(def.better ? { tone: other.tone, words: other.words } : { tone: "neutral" as const, words: toneWord(other.tone, other.words) || undefined }) };
          }),
          ...(faceted ? [{ text: entry.row.facet ?? "" }] : []),
          ...(groups().length ? [{ text: entry.row.group ?? "" }] : []),
          ...extras.map((key) => {
            const value = entry.row.extra?.[key];
            return { text: typeof value === "string" ? value : formatNumber(value), numeric: true };
          }),
        ];
      }),
    };
  };
  return (
    <Frame
      view={props.view}
      ctx={props.ctx}
      table={table}
      metric={metric()}
      summary={m.summary()}
      summaryNote={m.summaryNote()}
      controls={props.ctx.parentMetrics ? undefined : <Pickers metrics={m.defs()} active={m.active() ?? (metric() ? { id: "", ...metric()! } : undefined)} sortable={ranking()} ctx={props.ctx} label={props.view.title} />}
      hint="Click a row, or focus it and press Enter, for its values."
      top={
        <Show when={groups().length > 1}>
          <ul class="dt-key" aria-label="Groups">
            <For each={groups()}>
              {(group, index) => (
                <li>
                  <svg class="dt-swatch" viewBox="-7 -7 14 14" aria-hidden="true">
                    <path d={shapePath(shapeOf(index()), 0, 0, 5)} fill={seriesColor(index())} />
                  </svg>
                  {group}
                </li>
              )}
            </For>
          </ul>
        </Show>
      }
      picked={picked() !== null}
      details={
        <Show when={picked()}>
          {(found) => (
            <p>
              <strong>
                {placeWord(found())}. {found().row.label}
              </strong>
              : {words(found().row)}
              <For each={rowExtras().length ? [] : Object.entries(found().row.extra ?? {})}>{([key, value]) => <>, {key} {typeof value === "string" ? value : formatNumber(value)}</>}</For>
              .<PickButton target={found().row.ref} ctx={props.ctx} />
            </p>
          )}
        </Show>
      }
    >
      <div class="dt-rows">
        <div class={{ "dt-rowgrid": true, "dt-rows-axis": true, "dt-rowgrid-extra": rowExtras().length > 0 }} style={gridStyle()} aria-hidden="true">
          <span />
          {/* An axis fitted to the values says it doesn't start at 0, so a short distance isn't read as a small value. */}
          <span class="dt-axis-start">{!axis().log && axis().min > 0 ? `Axis starts at ${formatNumber(axis().min)}, not 0` : ""}</span>
          <svg class="dt-track" overflow="visible">
            <For each={axis().ticks}>
              {(tick, index) => (
                // Past 5 ticks, every other one is labeled, so labels don't run together on a narrow track; compact, only the ends.
                <Show when={compact() ? index() === 0 || index() === axis().ticks.length - 1 : axis().ticks.length <= 5 || index() % 2 === 0}>
                  <text x={x(tick)} y="70%" text-anchor={index() === 0 ? "start" : index() === axis().ticks.length - 1 ? "end" : "middle"}>
                    {formatNumber(tick)}
                  </text>
                </Show>
              )}
            </For>
          </svg>
          <span />
          <For each={rowExtras()}>{(key) => <span class={{ "dt-extra-head": true, "dt-extra-words": wordy() }}>{key}</span>}</For>
        </div>
        <For each={facets()}>
          {(facet) => (
            <>
              <Show when={facet.name}>{(name) => <p class="dt-facet-title">{props.view.data.facet_label ? `${props.view.data.facet_label}: ${name()}` : name()}</p>}</Show>
              <ol class="dt-rows-list" aria-label={facet.name}>
                <For each={facet.entries}>
                  {(entry) => {
                    const c = () => cell(entry.row);
                    return (
                      <li>
                        <button
                          type="button"
                          class={{ "dt-rowgrid": true, "dt-row": true, "dt-rowgrid-extra": rowExtras().length > 0 }}
                          style={gridStyle()}
                          aria-pressed={on(entry.row) ? "true" : "false"}
                          aria-label={`${shownText([ranking() ? rankText(entry.rank, c().rank_range) : entry.rank, entry.row.label, c().count ?? formatNumber(c().value, decimals()), toneWord(toned(c()).tone, toned(c()).words), ...rowExtras().map((key) => extraText(entry.row, key))])}: ${ranking() ? `${placeWord(entry)}, ` : ""}${words(entry.row)}`}
                          onClick={() => toggle(entry.row)}
                        >
                          <span class="dt-rank">{ranking() ? rankText(entry.rank, c().rank_range) : entry.rank}</span>{" "}
                          <span class="dt-label">{entry.row.label}</span>{" "}
                          <svg class="dt-track" overflow="visible" aria-hidden="true">
                            <For each={axis().ticks}>{(tick) => <line class="dt-grid" x1={x(tick)} x2={x(tick)} y1="0" y2="100%" />}</For>
                            <Show when={reference()}>{(ref) => <line class="dt-reference" x1={x(ref().value)} x2={x(ref().value)} y1="0" y2="100%" />}</Show>
                            <Show when={c().value !== null && c().lo !== undefined && c().hi !== undefined}>
                              <line class={{ "dt-range": true, "dt-muted": anyOn() && !on(entry.row) }} x1={x(c().lo!)} x2={x(c().hi!)} y1="50%" y2="50%" stroke={markColor(entry.row)} />
                            </Show>
                            <Show when={c().value !== null}>
                              <Marker at={x(c().value!)} index={groupIndex(entry.row)} color={markColor(entry.row)} size={on(entry.row) ? 8 : 6} muted={anyOn() && !on(entry.row)} />
                            </Show>
                          </svg>{" "}
                          <span class="dt-value">
                            {/* A count such as "4 of 6" stands in for its value: from few items, it says more than 0.67. The value stays in the row's name, its details, and the table. */}
                            {c().count ?? formatNumber(c().value, decimals())}{" "}
                            <ToneWord tone={toned(c()).tone} words={toned(c()).words} />
                          </span>
                          <For each={rowExtras()}>{(key) => <>{" "}<span class={{ "dt-extra": true, "dt-extra-words": wordy() }}>{extraText(entry.row, key)}</span></>}</For>
                        </button>
                      </li>
                    );
                  }}
                </For>
              </ol>
            </>
          )}
        </For>
        <MoreInLarger total={entries().length} shown={drawn().length} />
        <Show when={reference()}>
          {(ref) => (
            <p class="dt-axis-note">
              Dashed line: {ref().label} ({formatNumber(ref().value, decimals())}).
            </p>
          )}
        </Show>
      </div>
    </Frame>
  );
}
