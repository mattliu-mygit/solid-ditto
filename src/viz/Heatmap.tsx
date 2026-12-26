import { createMemo, createSignal, For, Show } from "solid-js";
import { axisFor, formatNumber, toneWord } from "./common";
import { COMPACT_ROWS, Frame, MoreInLarger, MoreRows, ToneWord, type TableModel, type ViewContext } from "./Frame";
import type { HeatCell, HeatmapView, Tone } from "./spec";

/** How strongly the heat color shows at its darkest, in percent; the cell text keeps 4.5:1 up to it. */
const DARKEST = 45;

const cellOf = (cell: HeatCell): { value: number | null; tone?: Tone; words?: string; n?: number; count?: string; extra?: Record<string, number | string | null> } => (cell !== null && typeof cell === "object" ? cell : { value: cell });

/**
 * heatmap: rows × columns, each cell's number written in it on a color that is stronger for higher
 * values (for better ones when metric.better is set). The first rows show, with "Show all" for the
 * rest. Every row name and cell is a button; the arrow keys, Home, and End move between them, and a
 * click or Enter writes the row's or the cell's values under the table. In matrix mode (a symmetric
 * matrix, such as agreement between judges) only the lower triangle draws, the diagonal is blank,
 * and the colors run from metric.min to metric.max, so a narrow spread doesn't look wide; a cell's
 * details add its n and extra values, such as exact agreement beside kappa. scale "data" colors
 * around the drawn cells' median instead, with a key above the table that says, in words, what
 * each color means; numbers "select" draws small square cells under column names turned 60
 * degrees, every row shown, and writes numbers only for the picked row. cell_label writes what one
 * cell holds above the table; row_label and column_label head the corner cell. A cell's count, when
 * it has one, is written in place of its value. numbered puts each row's number before its name and
 * heads the columns with the numbers, so a matrix of long names fits a side panel. Compact, the first
 * 5 rows show, and cell_label is left out.
 */
export function Heatmap(props: { view: HeatmapView; ctx: ViewContext }) {
  const [picked, setPicked] = createSignal<{ row: number; column: number | null } | null>(null);
  const [all, setAll] = createSignal(false);
  // The one button the Tab key reaches: column 0 is the row's name, then the cells.
  const [active, setActive] = createSignal({ row: 0, column: 0 });
  let table: HTMLTableElement | undefined;
  const data = () => props.view.data;
  const matrix = () => data().mode === "matrix" || data().symmetric === true;
  /** In a matrix, a row's cells stop before the diagonal. */
  const drawn = (row: number, column: number) => !matrix() || column < row;
  /** A matrix draws a column only while a shown row has a cell in it below the diagonal: never its last, and not past the shown rows. */
  const shownColumns = () => (matrix() ? data().columns.slice(0, shown().length - 1) : data().columns);
  const numbers = () => data().numbers ?? "all";
  /** Small square cells, turned column names, and every row: when cells don't all write their number. */
  const small = () => numbers() !== "all";
  const compactView = () => props.ctx.mode === "compact";
  const total = () => data().rows.length;
  // Compact, the first 5 rows and "and N more"; small cells show every row; else the row limit and "Show all".
  const limit = () => (compactView() ? COMPACT_ROWS : small() ? total() : props.ctx.rowLimit);
  const shown = () => (all() && !compactView() ? data().rows : data().rows.slice(0, limit()));
  const range = createMemo(() => axisFor(data().cells.flat().map((cell) => cellOf(cell).value ?? Number.NaN), props.view.metric ?? {}));
  /** With scale "data": the drawn cells' median and extremes (a matrix's lower triangle only). */
  const spread = createMemo(() => {
    const values = data()
      .cells.flatMap((row, i) => row.filter((_, j) => drawn(i, j)).map((cell) => cellOf(cell).value))
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b);
    const middle = values.length ? (values[Math.floor((values.length - 1) / 2)] + values[Math.ceil((values.length - 1) / 2)]) / 2 : 0;
    return { min: values[0] ?? 0, median: middle, max: values[values.length - 1] ?? 0 };
  });
  const byData = () => data().scale === "data";
  /** How tall the turned column names stand: the longest name's run at 60 degrees, in ch. */
  const headSize = () => `${(Math.max(...shownColumns().map((column) => column.length)) * 0.8 + 1).toFixed(1)}ch`;
  /** How far the turned names run past the table's end: the farthest, from each name's run (in the table's ch, larger than the names') less the columns after it (1.25rem each). */
  const tailSize = () => `max(${shownColumns().map((column, index, all) => `${(column.length * 0.38 + 1.5).toFixed(1)}ch - ${(all.length - 1 - index) * 1.25}rem`).join(", ")})`;
  /** A cell's background: toward --s-chart-heat for higher (better) values; with scale "data", toward --s-chart-warning below the median and --s-chart-heat above it. */
  const fill = (value: number | null) => {
    if (value === null) return "transparent";
    if (byData()) {
      const { min, median, max } = spread();
      const low = value < median;
      const share = low ? (median - value) / (median - min || 1) : (value - median) / (max - median || 1);
      // The square root, so a cell one step from the median still shows its color.
      return `color-mix(in srgb, var(${low ? "--s-chart-warning" : "--s-chart-heat"}) ${Math.round(DARKEST * Math.sqrt(Math.min(1, Math.max(0, share))))}%, transparent)`;
    }
    const share = (value - range().min) / (range().max - range().min || 1);
    return `color-mix(in srgb, var(--s-chart-heat) ${Math.round(DARKEST * Math.min(1, Math.max(0, props.view.metric?.better === "lower" ? 1 - share : share)))}%, transparent)`;
  };
  /** Whether a cell writes its number: always with numbers "all"; with "select", the picked row's (a matrix's picked member's row and column) and the picked cell. */
  const writes = (row: number, column: number) => {
    if (numbers() === "all") return true;
    const at = picked();
    if (!at) return false;
    if (at.column !== null) return at.row === row && at.column === column;
    return at.row === row || (matrix() && column === at.row);
  };
  const valueText = (value: number | null) => formatNumber(value, props.view.metric?.decimals);
  /** What a cell writes: its count when it has one, else its value. */
  const cellText = (cell: ReturnType<typeof cellOf>) => cell.count ?? valueText(cell.value);
  const numbered = () => data().numbered === true;
  /** A column's heading: its row's number when numbered, else its name. */
  const columnHead = (column: string, index: number) => (numbered() ? String(index + 1) : column);
  const cellWords = (row: number, column: number, more = false) => {
    const cell = cellOf(data().cells[row][column]);
    const tone = toneWord(cell.tone, cell.words);
    const label = matrix() && props.view.metric ? ` ${props.view.metric.label}` : "";
    const extras = more ? [...Object.entries(cell.extra ?? {}).map(([key, value]) => `${key} ${typeof value === "string" ? value : formatNumber(value)}`), ...(cell.n !== undefined ? [`n ${cell.n}`] : [])] : [];
    const name = matrix() ? `${data().rows[row]} × ${data().columns[column]}` : `${data().rows[row]}, ${data().columns[column]}`;
    const counted = cell.count !== undefined && cell.value !== null ? ` (${cell.count})` : "";
    return `${name}: ${cell.value === null ? "not measured" : valueText(cell.value) + label + counted}${tone ? `, ${tone}` : ""}${extras.length ? `; ${extras.join(", ")}` : ""}`;
  };
  const rowWords = (row: number) =>
    `${data().rows[row]}: ${data()
      .columns.flatMap((column, index) => (matrix() && index === row ? [] : [`${column} ${valueText(cellOf(data().cells[row][index]).value)}`]))
      .join(", ")}`;
  const move = (event: KeyboardEvent) => {
    // From the focused button, not the signal: keys can arrive before the signal's write applies.
    const at = (event.target as HTMLElement).dataset.cell?.split(":").map(Number);
    if (!at) return;
    const [row, column] = at;
    const last = { row: shown().length - 1, column: shownColumns().length };
    // The last button in a row: in a matrix, the cell before the diagonal.
    const end = (r: number) => (matrix() ? Math.min(last.column, r) : last.column);
    const target = {
      ArrowRight: { row, column: Math.min(end(row), column + 1) },
      ArrowLeft: { row, column: Math.max(0, column - 1) },
      ArrowDown: { row: Math.min(last.row, row + 1), column },
      ArrowUp: { row: Math.max(0, row - 1), column },
      Home: { row: event.ctrlKey ? 0 : row, column: 0 },
      End: { row: event.ctrlKey ? last.row : row, column: end(event.ctrlKey ? last.row : row) },
    }[event.key];
    if (!target) return;
    const next = { row: target.row, column: Math.min(target.column, end(target.row)) };
    event.preventDefault();
    setActive(next);
    table?.querySelector<HTMLElement>(`[data-cell="${next.row}:${next.column}"]`)?.focus();
  };
  const pick = (row: number, column: number | null) => {
    setActive({ row, column: column === null ? 0 : column + 1 });
    const now = picked();
    setPicked(now && now.row === row && now.column === column ? null : { row, column });
  };
  const isActive = (row: number, column: number) => {
    const at = active();
    // A row hidden by Show the first ones can't hold the Tab stop.
    return (at.row < shown().length ? at.row : 0) === row && at.column === column;
  };
  const tableModel = (): TableModel => ({
    columns: [{ label: data().row_label ?? "Row" }, ...data().columns.map((label) => ({ label, numeric: true }))],
    rows: data().rows.map((label, row) => [
      { text: label },
      ...data().columns.map((_, column) => {
        const cell = cellOf(data().cells[row][column]);
        return matrix() && row === column ? { text: "", numeric: true } : { text: valueText(cell.value) + (cell.count !== undefined && cell.value !== null ? ` (${cell.count})` : ""), tone: cell.tone, words: cell.words, numeric: true };
      }),
    ]),
  });
  return (
    <Frame
      view={props.view}
      ctx={props.ctx}
      table={tableModel}
      hint={
        (numbers() === "select" ? "A row's numbers show when you click its name. " : "") +
        (matrix()
          ? "Each pair shows once, below the blank diagonal. Click a cell or a row, or move with the arrow keys and press Enter, for its values. — is not measured."
          : "Click a row or a cell, or move with the arrow keys and press Enter, for its values. — is not measured.")
      }
      picked={picked() !== null}
      details={
        <Show when={picked()}>
          {(at) => <p>{at().column === null ? rowWords(at().row) : cellWords(at().row, at().column!, true)}.</p>}
        </Show>
      }
    >
      <table ref={(element: HTMLTableElement) => (table = element)} class={{ "dt-heat": true, "dt-heat-compact": small() }}
        style={small() ? { "--dt-heat-head": headSize(), "--dt-heat-tail": tailSize() } : undefined}
        aria-label={props.view.title}
        onKeyDown={move}
      >
        <Show when={(!compactView() && data().cell_label) || byData()}>
          <caption class="dt-heat-caption">
            <Show when={!compactView() && data().cell_label}>{(label) => <span class="dt-heat-what">Each cell: {label()}.</span>}</Show>
            <Show when={byData()}>
              <span>
                <span class="dt-heat-swatch" style={{ "background-color": fill(spread().min) }} aria-hidden="true" /> Orange: lower than the typical {matrix() ? "pair" : "cell"} (the median,{" "}
                {valueText(spread().median)}), down to {valueText(spread().min)}. <span class="dt-heat-swatch" style={{ "background-color": fill(spread().max) }} aria-hidden="true" /> Blue: higher,
                up to {valueText(spread().max)}. No color: at the median.
              </span>
            </Show>
          </caption>
        </Show>
        <thead>
          <tr>
            <th scope="col" class="dt-heat-corner">
              <Show when={data().column_label} fallback={data().row_label ?? ""}>
                {(column) => (
                  <>
                    <span class="dt-heat-axis">Columns: {column()} {small() ? "↗" : "→"}</span>
                    <span class="dt-heat-axis">Rows: {data().row_label ?? "row"} ↓</span>
                  </>
                )}
              </Show>
            </th>
            <For each={shownColumns()}>
              {(column, index) => (
                <th scope="col" class={small() ? "dt-heat-name" : undefined} abbr={numbered() ? column : undefined}>
                  {small() ? <span>{columnHead(column, index())}</span> : columnHead(column, index())}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={shown()}>
            {(label, row) => (
              <tr data-picked={picked()?.row === row() && picked()?.column === null ? "" : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    class="dt-heat-row"
                    data-cell={`${row()}:0`}
                    tabindex={isActive(row(), 0) ? 0 : -1}
                    aria-label={`${numbered() ? `${row() + 1} ` : ""}${label}: all values`}
                    aria-pressed={picked()?.row === row() && picked()?.column === null ? "true" : "false"}
                    onClick={() => pick(row(), null)}
                  >
                    <Show when={numbered()}>
                      <span class="dt-heat-number">{row() + 1}</span>{" "}
                    </Show>
                    {label}
                  </button>
                </th>
                <For each={shownColumns()}>
                  {(_, column) => {
                    const cell = () => cellOf(data().cells[row()][column()]);
                    return (
                      <Show when={drawn(row(), column())} fallback={<td class="dt-heat-blank" />}>
                        <td style={{ "background-color": fill(cell().value) }}>
                          <button
                            type="button"
                            class="dt-heat-cell"
                            data-cell={`${row()}:${column() + 1}`}
                            tabindex={isActive(row(), column() + 1) ? 0 : -1}
                            aria-label={cellWords(row(), column())}
                            aria-pressed={picked()?.row === row() && picked()?.column === column() ? "true" : "false"}
                            onClick={() => pick(row(), column())}
                          >
                            {writes(row(), column()) ? (small() ? cellText(cell()).replace(/^(-?)0\./, "$1.") : cellText(cell())) : ""}
                            <Show when={!small() && toneWord(cell().tone, cell().words)}>
                              <span class="dt-heat-word">
                                <ToneWord tone={cell().tone} words={cell().words} />
                              </span>
                            </Show>
                          </button>
                        </td>
                      </Show>
                    );
                  }}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <Show when={compactView()} fallback={<MoreRows total={total()} limit={limit()} all={all()} onToggle={() => setAll(!all())} />}>
        <MoreInLarger total={total()} shown={shown().length} />
      </Show>
    </Frame>
  );
}
