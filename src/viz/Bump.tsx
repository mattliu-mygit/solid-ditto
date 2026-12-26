import { createMemo, For, Show } from "solid-js";
import { formatNumber, place, scaleAxis, seriesColor, sortByMetric, spreadApart, toneWord } from "./common";
import { Frame, PickButton, tickCount, type TableModel, type ViewContext } from "./Frame";
import { Legend, Mark, YAxis } from "./parts";
import type { BumpRow, BumpView } from "./spec";

const TOP = 36;
const BOTTOM = 16;
const ROW_GAP = 22;
const COLUMN_GAP = 180;
const LABEL_GAP = 13;
/** Room for a name beside the first and last column, from its length; long names are cut with "…" in the drawing only. */
const CHAR = 6.4;
const MAX_LABEL = 26;

const short = (text: string) => (text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text);

/**
 * bump: each row's rank (or value) in each of several ordered columns, such as two metrics or a run
 * of hill climbs, joined by a line; with two columns it is a slope chart. Rank 1 is at the top and
 * counts from the best by each column's direction. Lines that cross another line, rows that change
 * places, keep their color; rows that keep their place against every other are lighter. Names sit
 * beside the first and last column. The legend picks a row, which highlights it in every view the
 * figure draws.
 */
export function Bump(props: { view: BumpView; ctx: ViewContext }) {
  const data = () => props.view.data;
  const showRank = () => (data().show ?? "rank") === "rank";
  const better = (column: number) => data().better?.[column] ?? "higher";
  /** ranks[row][column]: the competition rank from the best, or null where not measured. */
  const ranks = createMemo(() => {
    const table = data().rows.map(() => data().columns.map(() => null as number | null));
    data().columns.forEach((_, column) => {
      const indexed = data().rows.map((row, index) => ({ row, index }));
      for (const { item, rank } of sortByMetric(indexed, (entry) => entry.row.values[column], { label: "", better: better(column) }, "best_first")) table[item.index][column] = rank;
    });
    return table;
  });
  const valueAxis = createMemo(() => scaleAxis(data().rows.flatMap((row) => row.values.filter((v): v is number => v !== null)), props.view.metric ?? {}, tickCount(props.ctx)));
  const most = () => Math.max(1, ...ranks().flat().filter((r): r is number => r !== null));
  const height = () => TOP + BOTTOM + Math.max(4, data().rows.length) * ROW_GAP;
  const labelRoom = () => Math.min(MAX_LABEL, Math.max(8, ...data().rows.map((row) => row.label.length))) * CHAR + 34;
  const left = () => labelRoom() + (showRank() ? 0 : 40);
  const width = () => left() + Math.max(1, data().columns.length - 1) * COLUMN_GAP + labelRoom();
  const x = (column: number) => left() + column * COLUMN_GAP;
  /** Where a row sits in a column: by rank, or by value. */
  const position = (row: number, column: number) => {
    if (showRank()) {
      const rank = ranks()[row][column];
      return rank === null ? null : TOP + ((rank - 1) / Math.max(1, most() - 1)) * (height() - TOP - BOTTOM - ROW_GAP) + ROW_GAP / 2;
    }
    const value = data().rows[row].values[column];
    return value === null ? null : place(valueAxis(), height() - BOTTOM, TOP)(value);
  };
  /** How many other lines each row's line crosses: pairs whose order flips between neighbouring columns. */
  const crossings = createMemo(() =>
    data().rows.map((_, a) => {
      let count = 0;
      data().rows.forEach((__, b) => {
        if (a === b) return;
        for (let column = 0; column + 1 < data().columns.length; column++) {
          const [a0, b0, a1, b1] = [position(a, column), position(b, column), position(a, column + 1), position(b, column + 1)];
          if (a0 !== null && b0 !== null && a1 !== null && b1 !== null && (a0 - b0) * (a1 - b1) < 0) {
            count++;
            break;
          }
        }
      });
      return count;
    }),
  );
  const path = (row: number) =>
    data()
      .columns.map((_, column) => position(row, column))
      .reduce((d: string, at, column, all) => (at === null ? d : `${d}${column && all[column - 1] !== null ? "L" : "M"}${x(column).toFixed(1)},${at.toFixed(1)}`), "");
  const ends = createMemo(() => {
    const last = data().columns.length - 1;
    const side = (column: number) => spreadApart(data().rows.map((_, row) => position(row, column) ?? height() / 2), LABEL_GAP, TOP, height() - BOTTOM);
    return { left: side(0), right: side(last), last };
  });
  const on = (row: BumpRow) => props.ctx.choice.highlight().includes(row.id);
  const anyOn = () => data().rows.some(on);
  const picked = () => {
    const index = data().rows.findIndex(on);
    return index < 0 ? null : index;
  };
  const cellWords = (row: number, column: number) => {
    const value = data().rows[row].values[column];
    if (value === null) return `${data().columns[column]} not measured`;
    const rank = ranks()[row][column];
    return `${data().columns[column]} rank ${rank} (${formatNumber(value, props.view.metric?.decimals)})`;
  };
  const words = (index: number) => {
    const row = data().rows[index];
    const tone = toneWord(row.tone, row.words);
    const crossed = crossings()[index];
    return `${row.label}: ${data()
      .columns.map((_, column) => cellWords(index, column))
      .join(", ")}; ${crossed ? `crosses ${crossed} ${crossed === 1 ? "line" : "lines"}` : "keeps its place"}${tone ? `; ${tone}` : ""}`;
  };
  const changed = () => crossings().filter(Boolean).length;
  const table = (): TableModel => ({
    columns: [{ label: "Name" }, ...data().columns.flatMap((column) => [{ label: `${column}: rank`, numeric: true }, { label: column, numeric: true }]), { label: "Crosses", numeric: true }],
    rows: data().rows.map((row, index) => [
      { text: row.label, tone: row.tone, words: row.words },
      ...data().columns.flatMap((_, column) => [
        { text: formatNumber(ranks()[index][column]), numeric: true },
        { text: formatNumber(row.values[column], props.view.metric?.decimals), numeric: true },
      ]),
      { text: String(crossings()[index]), numeric: true },
    ]),
  });
  // The legend lists rows by their rank in the first column.
  const listed = createMemo(() =>
    data()
      .rows.map((row, index) => ({ row, index }))
      .sort((a, b) => (ranks()[a.index][0] ?? Infinity) - (ranks()[b.index][0] ?? Infinity)),
  );
  return (
    <Frame
      view={props.view}
      ctx={props.ctx}
      table={table}
      hint="Pick a row in the list for its ranks."
      picked={picked() !== null}
      details={
        <Show when={picked() !== null && data().rows[picked()!]}>
          {(row) => (
            <p>
              <strong>{row().label}</strong>: {words(picked()!).slice(row().label.length + 2)}.<PickButton target={row().ref} ctx={props.ctx} />
            </p>
          )}
        </Show>
      }
    >
      <svg class="dt-svg" viewBox={`0 0 ${width()} ${height()}`} style={{ "min-inline-size": props.ctx.mode === "compact" ? undefined : `${Math.round(width() * 0.7)}px` }} aria-hidden="true">
        <Show when={!showRank()}>
          <YAxis ticks={valueAxis().ticks} y={(value) => place(valueAxis(), height() - BOTTOM, TOP)(value)} left={left() - 8} right={x(data().columns.length - 1)} />
        </Show>
        <For each={data().columns}>
          {(column, index) => (
            <>
              <line class="dt-grid" x1={x(index())} x2={x(index())} y1={TOP - 6} y2={height() - BOTTOM} />
              <text class="dt-axis-text dt-column-head" x={x(index())} y={14} text-anchor={data().columns.length > 1 && index() === 0 ? "end" : index() === data().columns.length - 1 && index() > 0 ? "start" : "middle"}>
                {column}
              </text>
            </>
          )}
        </For>
        {/* The picked row draws last, so it is on top. */}
        <For each={data().rows.map((row, index) => ({ row, index })).sort((a, b) => Number(on(a.row)) - Number(on(b.row)))}>
          {({ row, index }) => (
            <g
              class={{ "dt-line-group": true, "dt-steady": !crossings()[index] && !on(row), "dt-dim": anyOn() && !on(row), "dt-picked": on(row) }}
              onClick={() => props.ctx.choice.setHighlight(on(row) ? [] : [row.id])}
            >
              <path class="dt-line" d={path(index)} stroke={seriesColor(index)} />
              <For each={data().columns}>
                {(_, column) => (
                  <Show when={position(index, column())}>
                    {(at) => <Mark index={index} x={x(column())} y={at()} />}
                  </Show>
                )}
              </For>
              <Show when={position(index, 0) !== null}>
                <text class="dt-bump-label" x={x(0) - 10} y={ends().left[index] + 4} text-anchor="end">
                  {showRank() ? `${ranks()[index][0]}. ` : ""}
                  {short(row.label)}
                  {/* A cut name's tooltip has it whole; the legend gives it to a screen reader. */}
                  <Show when={short(row.label) !== row.label}>
                    <title>{row.label}</title>
                  </Show>
                </text>
              </Show>
              <Show when={ends().last > 0 && position(index, ends().last) !== null}>
                <text class="dt-bump-label" x={x(ends().last) + 10} y={ends().right[index] + 4}>
                  {showRank() ? `${ranks()[index][ends().last]}. ` : ""}
                  {short(row.label)}
                  {/* A cut name's tooltip has it whole; the legend gives it to a screen reader. */}
                  <Show when={short(row.label) !== row.label}>
                    <title>{row.label}</title>
                  </Show>
                </text>
              </Show>
            </g>
          )}
        </For>
      </svg>
      <Legend
        label="Rows"
        picked={picked() === null ? null : data().rows[picked()!].id}
        onPick={(id) => props.ctx.choice.setHighlight(id === null ? [] : [id])}
        items={listed().map(({ row, index }) => ({ id: row.id, index, label: row.label, tone: row.tone, words: row.words, aria: `${index + 1}. ${words(index)}` }))}
      />
      <p class="dt-axis-note" hidden={props.ctx.mode === "compact"}>
        {showRank() ? "Rank 1 is at the top, counted from the best in each column. " : ""}
        {changed()} of {data().rows.length} rows change places against another; their lines keep full color, the others are lighter.
      </p>
    </Frame>
  );
}
