import { createEffect, createMemo, createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { metricDefs, metricLine, orderWords, toneWord } from "./common";
import type { Metric, MetricDef, Order, Tone, View } from "./spec";

/**
 * The reader's choices, kept by ViewFigure (or by the app, through its props) and shared by every
 * view it draws, an experiment's children included: the picked metric, the order, and the ids
 * highlighted.
 */
export interface Choice {
  /** The picked metric's id; undefined until the reader or the app picks one, so each view shows its default. */
  metric: () => string | undefined;
  setMetric: (id: string) => void;
  order: () => Order;
  setOrder: (order: Order) => void;
  highlight: () => string[];
  setHighlight: (ids: string[]) => void;
}

/** What a view's parts need from the page around it. */
export interface ViewContext {
  /** Maximize: shows the view in the app's own place for it, or the dialog. Unset inside the larger view. */
  openLarger?: () => void;
  /** Called with a picked mark's ref; without it, refs are ignored. */
  onPick?: (ref: string) => void;
  /** The words on the button that calls onPick. */
  pickLabel: string;
  /** How many rows tables and heatmaps show before "Show all". */
  rowLimit: number;
  /** compact: the first COMPACT_ROWS rows, fewer ticks, no secondary captions, controls in one row; full: everything. */
  mode: "compact" | "full";
  choice: Choice;
  /** Inside an experiment that lists metrics: its definitions. Its children follow its picker and draw none of their own. */
  parentMetrics?: MetricDef[];
  /** The app's key for remembering sections' open state; see ViewFigureProps.remember. */
  remember?: string;
  /** Inside a section, whose question and answer caption its charts: a chart's title draws quieter and its summary is read, not drawn. */
  inSection?: boolean;
  /** A series chart's height in pixels; see ViewFigureProps.chartHeight. Unset in the larger view. */
  chartHeight?: number;
}

/** One table cell: its text and, optionally, a tone word beside it. */
export interface CellModel {
  text: string;
  tone?: Tone;
  words?: string;
  numeric?: boolean;
}

/** A view's table form. The first cell of each row names the row. */
export interface TableModel {
  /** `range` marks a range's low or high column, which a compact table leaves to the details. */
  columns: { label: string; numeric?: boolean; range?: boolean }[];
  rows: CellModel[][];
}

/** How many rows, list entries, and table rows a compact view shows before "and N more". */
export const COMPACT_ROWS = 5;
/** About how many ticks an axis has: fewer in a compact view, whose chart is narrow. */
export const tickCount = (ctx: ViewContext) => (ctx.mode === "compact" ? 3 : 5);

/**
 * The items a view lists: all of them, or in a compact view the first COMPACT_ROWS and any after
 * them that `keep` says to show, such as the highlighted one, so a pick never disappears.
 */
export function firstRows<T>(items: readonly T[], ctx: ViewContext, keep: (item: T) => boolean = () => false): T[] {
  if (ctx.mode !== "compact" || items.length <= COMPACT_ROWS) return [...items];
  return items.filter((item, index) => index < COMPACT_ROWS || keep(item));
}

/** Under a compact list cut to its first rows: how many more there are, and where they are. */
export function MoreInLarger(props: { total: number; shown: number }) {
  return (
    <Show when={props.total > props.shown}>
      <p class="dt-more">And {props.total - props.shown} more; Maximize shows every one.</p>
    </Show>
  );
}

const MIN_HEIGHT = 96;
const MAX_HEIGHT = 2_000;
const KEY_STEP = 32;

/** A tone's word in its color, after a mark or a value. Renders nothing without a word. */
export function ToneWord(props: { tone?: Tone; words?: string }) {
  return (
    <Show when={toneWord(props.tone, props.words)}>
      {(word) => (
        <span class="dt-tone" data-tone={props.tone ?? "neutral"}>
          {word()}
        </span>
      )}
    </Show>
  );
}

/** A cell's text, and its tone word after it. */
function CellText(props: { cell: CellModel }) {
  return (
    <>
      {props.cell.text}
      <Show when={toneWord(props.cell.tone, props.cell.words)}>
        {" "}
        <ToneWord tone={props.cell.tone} words={props.cell.words} />
      </Show>
    </>
  );
}

/**
 * A table that shows its first `limit` rows and says how many there are, with a button that shows
 * every row and one that goes back. Nothing is cut without saying so.
 */
export function DataTable(props: { model: TableModel; limit: number; label: string; compact?: boolean }) {
  const [all, setAll] = createSignal(false);
  /** Compact, the range columns go: the details and each row's name still give the range. */
  const model = createMemo((): TableModel => {
    if (!props.compact) return props.model;
    const keep = props.model.columns.map((column) => !column.range);
    return { columns: props.model.columns.filter((_, i) => keep[i]), rows: props.model.rows.map((row) => row.filter((_, i) => keep[i])) };
  });
  const shown = () => (all() ? model().rows : model().rows.slice(0, props.limit));
  const total = () => model().rows.length;
  return (
    <>
      <table class="dt-table" aria-label={props.label}>
        <thead>
          <tr>
            <For each={model().columns}>
              {(column) => (
                <th scope="col" class={{ "dt-num": column.numeric }}>
                  {column.label}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={shown()}>
            {(row) => (
              <tr>
                <th scope="row">
                  <CellText cell={row[0]} />
                </th>
                <For each={row.slice(1)}>
                  {(cell) => (
                    <td class={{ "dt-num": cell.numeric }}>
                      <CellText cell={cell} />
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <MoreRows total={total()} limit={props.limit} all={all()} onToggle={() => setAll(!all())} />
    </>
  );
}

/** Under a table cut to its first rows: how many show, and a button for all of them or the first again. */
export function MoreRows(props: { total: number; limit: number; all: boolean; onToggle: () => void }) {
  return (
    <Show when={props.total > props.limit}>
      <p class="dt-more">
        <span>{props.all ? `All ${props.total} rows.` : `The first ${props.limit} of ${props.total} rows.`}</span>{" "}
        <button type="button" class="sc-link" onClick={() => props.onToggle()}>
          {props.all ? `Show the first ${props.limit}` : `Show all ${props.total} rows`}
        </button>
      </p>
    </Show>
  );
}

/** The app's button for a picked mark's ref, when the mark has one and the app takes picks. */
export function PickButton(props: { target?: string; ctx: ViewContext }) {
  return (
    <Show when={props.target && props.ctx.onPick}>
      {" "}
      <button type="button" class="sc-link" onClick={() => props.target && props.ctx.onPick?.(props.target)}>
        {props.ctx.pickLabel}
      </button>
    </Show>
  );
}

/**
 * The metric picker (a native select, when there are two or more metrics) and the order button,
 * whose text is the current order. A polite live region says what the list is sorted by after a
 * change; the focus stays on the control.
 */
export function Pickers(props: { metrics: MetricDef[]; active?: MetricDef; sortable: boolean; ctx: ViewContext; label: string }) {
  const id = createUniqueId();
  const [said, setSaid] = createSignal("");
  let select: HTMLSelectElement | undefined;
  // Keep the select on the picked metric when the app changes it.
  createEffect(
    () => props.active?.id,
    (active) => {
      if (select && active) select.value = active;
    },
  );
  // From the new choice, not the props: the change reaches them only after this handler returns.
  const say = (metricId: string | undefined, order: Order) => {
    const active = props.metrics.find((m) => m.id === metricId) ?? props.active;
    if (active) setSaid(props.sortable ? `Sorted by ${active.label}, ${orderWords(order, active).toLowerCase()}.` : `Showing ${active.label}.`);
  };
  return (
    <Show when={props.metrics.length > 1 || props.sortable}>
      <div class="dt-pickers" role="group" aria-label={`${props.label}: metric and order`}>
        <Show when={props.metrics.length > 1}>
          <label class={{ "dt-picker-label": true, "dt-sr-only": props.ctx.mode === "compact" }} for={`${id}-metric`}>
            Metric
          </label>
          <select
            ref={(element: HTMLSelectElement) => (select = element)}
            id={`${id}-metric`}
            class="dt-select"
            onChange={(event) => {
              const id = event.currentTarget.value;
              props.ctx.choice.setMetric(id);
              say(id, props.ctx.choice.order());
            }}
          >
            <For each={props.metrics}>
              {(metric) => (
                <option value={metric.id} selected={metric.id === props.active?.id}>
                  {metric.label}
                </option>
              )}
            </For>
          </select>
        </Show>
        <Show when={props.sortable}>
          <span class={{ "dt-picker-label": true, "dt-sr-only": props.ctx.mode === "compact" }} id={`${id}-order`}>
            Order
          </span>
          <button
            type="button"
            class="sc-button"
            id={`${id}-order-button`}
            aria-labelledby={`${id}-order ${id}-order-button`}
            onClick={() => {
              const next = props.ctx.choice.order() === "best_first" ? "worst_first" : "best_first";
              props.ctx.choice.setOrder(next);
              say(props.active?.id, next);
            }}
          >
            {orderWords(props.ctx.choice.order(), props.active)}
          </button>
        </Show>
        <span class={{ "dt-said": true, "dt-sr-only": props.ctx.mode === "compact" }} aria-live="polite">
          {said()}
        </span>
      </div>
    </Show>
  );
}

/** Maximize, in a compact view's action row beside its title: the app's larger place for the view, or the dialog. */
export function Maximize(props: { ctx: ViewContext }) {
  return (
    <Show when={props.ctx.openLarger}>
      <button type="button" class="sc-link dt-action" onClick={() => props.ctx.openLarger?.()}>
        Maximize
      </button>
    </Show>
  );
}

export interface FrameProps {
  view: View;
  ctx: ViewContext;
  /** The table form; without it there is no "Show as table" (the view is a table already). */
  table?: () => TableModel;
  /** Whether a mark is picked: details show, else the hint. */
  picked?: boolean;
  /** The picked mark's values. */
  details?: JSX.Element;
  /** What to do for details, while nothing is picked. */
  hint?: string;
  /** Above the chart, inside the figure, such as a ladder's known order. */
  top?: JSX.Element;
  /** The chart. */
  children: JSX.Element;
  /** The metric the chart shows now, for the caption; by default the view's metric. */
  metric?: Metric;
  /** The summary to show instead of the view's, such as the picked metric's own. */
  summary?: string;
  /** A line under the summary, such as "The summary describes rung pairs in order." */
  summaryNote?: string;
  /** Controls above the chart: the metric picker and the order button. */
  controls?: JSX.Element;
}

/**
 * Every chart view's frame: the title with one quiet row of actions beside it ("Table", which swaps
 * the chart for its table, and, compact, "Maximize") and the one-sentence summary above, the chart
 * in a box that scrolls and that a drag or the arrow keys make taller, then the picked mark's
 * details, and the note. The hint on how to pick a mark shows only while the keyboard focus is in
 * the view, so a panel of charts doesn't repeat it under each one. Compact, the metric line, the
 * summary's note, and the note under the chart are left out; the larger view has them.
 */
export function Frame(props: FrameProps) {
  const id = createUniqueId();
  const [asTable, setAsTable] = createSignal(false);
  // The height the reader chose; null keeps the default, which caps the box and scrolls the rest.
  const [height, setHeight] = createSignal<number | null>(null);
  const [measured, setMeasured] = createSignal(0);
  let box: HTMLDivElement | undefined;
  onSettled(() => {
    if (!box) return;
    const target = box;
    setMeasured(target.offsetHeight);
    const observer = new ResizeObserver(() => setMeasured(target.offsetHeight));
    observer.observe(target);
    return () => observer.disconnect();
  });
  const resizeTo = (next: number) => setHeight(Math.round(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, next))));
  const current = () => height() ?? measured();
  const start = () => height() ?? box?.offsetHeight ?? 0;
  const onResizeKey = (event: KeyboardEvent) => {
    const change = { ArrowDown: KEY_STEP, ArrowUp: -KEY_STEP, PageDown: KEY_STEP * 4, PageUp: -KEY_STEP * 4 }[event.key];
    if (event.key === "Home") setHeight(null);
    else if (change !== undefined) resizeTo(start() + change);
    else return;
    event.preventDefault();
  };
  const onResizePointer = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture?.(event.pointerId);
    const [startY, startHeight] = [event.clientY, start()];
    const move = (next: PointerEvent) => resizeTo(startHeight + next.clientY - startY);
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };
  const metricWords = () => metricLine(props.metric ?? props.view.metric);
  const compact = () => props.ctx.mode === "compact";
  return (
    <figure class="dt-view" data-kind={props.view.kind} data-mode={props.ctx.mode} aria-labelledby={`${id}-title`} aria-describedby={`${id}-summary`}>
      <figcaption class="dt-caption">
        <span class="dt-caption-head">
          <span class={{ "dt-title": true, "dt-title-quiet": props.ctx.inSection }} id={`${id}-title`}>
            {props.view.title}
          </span>
          <Show when={props.table || props.ctx.openLarger}>
            <span class="dt-actions">
              <Show when={props.table}>
                <button type="button" class="sc-link dt-action" aria-label={asTable() ? "Show as chart" : "Show as table"} onClick={() => setAsTable(!asTable())}>
                  {asTable() ? "Chart" : "Table"}
                </button>
              </Show>
              <Maximize ctx={props.ctx} />
            </span>
          </Show>
        </span>
        <span class={{ "dt-summary": true, "dt-sr-only": props.ctx.inSection }} id={`${id}-summary`}>
          {props.summary ?? props.view.summary}
        </span>
        <Show when={!compact() && props.summaryNote}>{(note) => <span class="dt-metric">{note()}</span>}</Show>
        <Show when={!compact() && metricWords()}>{(words) => <span class="dt-metric">{words()}</span>}</Show>
      </figcaption>
      {props.controls}
      {props.top}
      <div
        ref={(element: HTMLDivElement) => (box = element)}
        class="dt-box"
        data-sized={height() === null ? undefined : ""}
        style={{ "block-size": height() === null ? undefined : `${height()}px` }}
        tabindex={0}
        role="group"
        aria-label={`${props.view.title}: ${asTable() ? "table" : "chart"}`}
      >
        <Show when={asTable() && props.table} fallback={props.children}>
          {(table) => <DataTable model={table()()} limit={compact() ? COMPACT_ROWS : props.ctx.rowLimit} compact={compact()} label={`${props.view.title}, as a table`} />}
        </Show>
      </div>
      <div
        class="dt-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Resize ${props.view.title}`}
        aria-valuenow={Math.round(current())}
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={MAX_HEIGHT}
        aria-valuetext={`${Math.round(current())} pixels tall`}
        tabindex={0}
        onKeyDown={onResizeKey}
        onPointerDown={onResizePointer}
      />
      <Show when={!asTable() && props.hint}>
        <div class="dt-details" data-picked={props.picked ? "" : undefined} aria-live="polite">
          <Show when={props.picked} fallback={<span class="dt-hint">{props.hint}</span>}>
            {props.details}
          </Show>
        </div>
      </Show>
      <Show when={!compact() && props.view.note}>{(note) => <p class="dt-note">{note()}</p>}</Show>
    </figure>
  );
}

/**
 * The metric a view shows: the picked one when the view carries it, else its metric_default, else
 * its first; and the caption lines that go with it. Views without `metrics` get no active metric.
 */
export function useMetric(view: () => View, ctx: () => ViewContext) {
  const defs = createMemo(() => metricDefs(view(), ctx().parentMetrics));
  const fallback = () => defs().find((m) => m.id === view().metric_default) ?? defs()[0];
  const active = createMemo(() => defs().find((m) => m.id === ctx().choice.metric()) ?? fallback());
  /** The picked metric's own summary, if it has one; it describes a ranking, so other kinds keep theirs. */
  const ranked = () => view().kind === "ranking" || view().kind === "intervals";
  const summary = () => (ranked() ? active()?.summary : undefined);
  /** Under the summary: which metric it describes, and, in an experiment, that this view lacks the picked metric. */
  const summaryNote = () => {
    const [now, first] = [active(), fallback()];
    if (!now || !first) return undefined;
    const notes: string[] = [];
    const picked = ctx().choice.metric();
    const wanted = picked && !defs().some((m) => m.id === picked) ? ctx().parentMetrics?.find((m) => m.id === picked) : undefined;
    if (wanted) notes.push(`This view has no ${wanted.label}; it shows ${now.label}.`);
    if (now.id !== first.id && !summary()) notes.push(`The summary describes ${first.label}.`);
    return notes.join(" ") || undefined;
  };
  return { defs, active, summary, summaryNote };
}
