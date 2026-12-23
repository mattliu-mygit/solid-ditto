import * as dialog from "@zag-js/dialog";
import { createMemo, createSignal, createUniqueId, Errored, For, Match, omit, onSettled, Show, Switch, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { spread, useMachine } from "../zag";
import { Bump } from "./Bump";
import { formatNumber, metricDefs } from "./common";
import { Dist } from "./Dist";
import { COMPACT_ROWS, DataTable, Frame, Maximize, Pickers, type Choice, type TableModel, type ViewContext } from "./Frame";
import { Heatmap } from "./Heatmap";
import { Items } from "./Items";
import { Ladder } from "./Ladder";
import { Outcomes } from "./Outcomes";
import { rememberedOpen } from "./remember";
import { Rows } from "./Rows";
import { Scatter } from "./Scatter";
import { Series } from "./Series";
import { MAX_VIEW_BYTES, validateView, type ExperimentView, type Line, type Order, type SectionView, type TableView, type View } from "./spec";

export interface ViewFigureProps {
  /** A view validateView accepted. */
  view: View;
  /**
   * compact (default) for a chat message or a narrow panel: the first 5 rows and "and N more",
   * shorter labels, fewer ticks, no secondary captions, one row of controls, an experiment's views
   * listed, and "Maximize". full: everything drawn, no "Maximize". A full figure narrower than
   * 560px draws compact, with "Maximize", until it is wide enough again.
   */
  mode?: "compact" | "full";
  /** Shows the view in the app's own larger place. Without it, "Maximize" opens a dialog that draws it full. */
  onOpenLarger?: (view: View) => void;
  /** Called with a picked mark's ref, from a button in the mark's details. Without it, refs are ignored. */
  onPick?: (ref: string) => void;
  /** The words on that button. Default "Open". */
  pickLabel?: string;
  /** How many rows full tables and heatmaps show before "Show all". Default 12. */
  rowLimit?: number;
  /** The picked metric's id, for a view (or experiment) with `metrics`. Without it, the figure keeps the reader's pick while it is on screen. */
  metric?: string;
  /** Called with the metric the reader picks. */
  onMetricChange?: (id: string) => void;
  /** best_first (default) or worst_first, for the lists that sort. */
  order?: Order;
  onOrderChange?: (order: Order) => void;
  /** The ids drawn highlighted, in every view the figure draws (an experiment's children included). Default: the view's `highlight`. */
  highlight?: string[];
  /** Called with the ids the reader highlights: one id, or none when the reader picks it off again. */
  onHighlightChange?: (ids: string[]) => void;
  /**
   * A key, such as "golem.results.exp-42", under which the figure remembers each section's open
   * state in localStorage (as "<remember>.<section id>"), so a section stays as the reader left it
   * and a "first_visit" section opens only the first time. Without it, sections keep their state
   * while on screen.
   */
  remember?: string;
  /**
   * Draws a series chart this many pixels tall (96 at least) across the figure's width, with its
   * text at its usual size, such as a 120-pixel chart on a summary card that leaves the page below
   * it in view. Without it, a series chart keeps its proportions and grows with its width. Other
   * kinds ignore it, and Maximize draws the chart at its usual size.
   */
  chartHeight?: number;
}

/** table: the rows as the view gives them, numbers with their column's decimals. */
function Table(props: { view: TableView; ctx: ViewContext }) {
  const model = (): TableModel => {
    const { columns, rows } = props.view.data;
    const valueOf = (cell: TableView["data"]["rows"][number][number]) => (cell !== null && typeof cell === "object" ? cell : { value: cell });
    return {
      columns: columns.map((column, index) => ({ label: column.unit ? `${column.label} (${column.unit})` : column.label, numeric: rows.some((row) => typeof valueOf(row[index]).value === "number") })),
      rows: rows.map((row) =>
        row.map((cell, index) => {
          const { value, tone, words } = valueOf(cell) as { value: string | number | null; tone?: undefined; words?: string };
          return { text: typeof value === "number" ? formatNumber(value, columns[index].decimals) : (value ?? "—"), tone, words, numeric: typeof value === "number" };
        }),
      ),
    };
  };
  return (
    <Frame view={props.view} ctx={props.ctx}>
      <DataTable model={model()} limit={props.ctx.mode === "compact" ? COMPACT_ROWS : props.ctx.rowLimit} compact={props.ctx.mode === "compact"} label={props.view.title} />
    </Frame>
  );
}

/** One view of any kind, drawn with the context it's given. */
function Chart(props: { view: View; ctx: ViewContext }) {
  return (
    <Switch>
      <Match when={props.view.kind === "ranking" || props.view.kind === "intervals" ? (props.view as Parameters<typeof Rows>[0]["view"]) : null}>{(view) => <Rows view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "ladder" && props.view}>{(view) => <Ladder view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "heatmap" && props.view}>{(view) => <Heatmap view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "series" && props.view}>{(view) => <Series view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "scatter" && props.view}>{(view) => <Scatter view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "table" && props.view}>{(view) => <Table view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "dist" && props.view}>{(view) => <Dist view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "bump" && props.view}>{(view) => <Bump view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "outcomes" && props.view}>{(view) => <Outcomes view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "items" && props.view}>{(view) => <Items view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "section" && props.view}>{(view) => <Section view={view()} ctx={props.ctx} />}</Match>
      <Match when={props.view.kind === "experiment" && props.view}>{(view) => <Experiment view={view()} ctx={props.ctx} />}</Match>
    </Switch>
  );
}

/**
 * experiment: the question, what is compared, and the verdict, then the leaderboard. Compact, it
 * lists its other views by title, with "Maximize" for all of them; full, it draws
 * them. With `metrics`, one picker and one order button above the leaderboard drive every child
 * that carries the picked metric; the children share one highlight.
 */
function Experiment(props: { view: ExperimentView; ctx: ViewContext }) {
  const id = createUniqueId();
  const defs = createMemo(() => metricDefs(props.view));
  const active = createMemo(() => defs().find((m) => m.id === props.ctx.choice.metric()) ?? defs().find((m) => m.id === props.view.metric_default) ?? defs()[0]);
  // Its parts draw inside it, so they don't each offer "Maximize"; with metrics, they follow its picker.
  const inner = (): ViewContext => ({
    ...props.ctx,
    openLarger: undefined,
    ...(defs().length && { parentMetrics: defs(), choice: { ...props.ctx.choice, metric: () => active()?.id } }),
  });
  const views = () => props.view.data.views ?? [];
  /** The views that aren't sections: compact, listed by title; sections draw in place in both modes. */
  const charts = () => views().filter((child) => child.kind !== "section");
  const sections = () => views().filter((child): child is SectionView => child.kind === "section");
  return (
    <article class="dt-view dt-experiment" data-mode={props.ctx.mode} aria-labelledby={`${id}-title`} aria-describedby={`${id}-summary`}>
      <header class="dt-caption">
        <span class="dt-caption-head">
          <span class="dt-title" id={`${id}-title`}>
            {props.view.title}
          </span>
          <Show when={props.ctx.openLarger}>
            <span class="dt-actions">
              <Maximize ctx={props.ctx} />
            </span>
          </Show>
        </span>
        <span class="dt-summary" id={`${id}-summary`}>
          {props.view.summary}
        </span>
      </header>
      {/* Compact, the verdict alone, if there is one: the question and what is compared are in the larger view. */}
      <Show when={props.ctx.mode === "full" || props.view.data.verdict}>
        <dl class="dt-facts">
          <Show when={props.ctx.mode === "full"}>
            <dt>Question</dt>
            <dd>{props.view.data.question}</dd>
            <dt>Compared</dt>
            <dd>{props.view.data.compared}</dd>
          </Show>
          <Show when={props.view.data.verdict}>
            {(verdict) => (
              <>
                <dt>Verdict</dt>
                <dd>{verdict()}</dd>
              </>
            )}
          </Show>
        </dl>
      </Show>
      <Show when={defs().length}>
        <Pickers metrics={defs()} active={active()} sortable ctx={props.ctx} label={props.view.title} />
      </Show>
      <Show when={props.view.data.leaderboard}>{(leaderboard) => <Rows view={leaderboard()} ctx={inner()} />}</Show>
      <Show when={views().length}>
        <Show
          when={props.ctx.mode === "full"}
          fallback={
            <>
              <For each={sections()}>{(child) => <Section view={child} ctx={inner()} />}</For>
              <Show when={charts().length}>
            <section class="dt-children" aria-label={`${props.view.title}: other views`}>
              <p class="dt-children-head">
                {charts().length} more {charts().length === 1 ? "view" : "views"}
                {props.ctx.openLarger ? "; Maximize draws them:" : ":"}
              </p>
              <ul>
                <For each={charts()}>
                  {(child) => (
                    <li>
                      <span class="dt-child-title">{child.title}</span>
                    </li>
                  )}
                </For>
              </ul>
            </section>
              </Show>
            </>
          }
        >
          <For each={views()}>{(child) => <Chart view={child} ctx={inner()} />}</For>
        </Show>
      </Show>
      <Show when={props.ctx.mode === "full" && props.view.note}>{(note) => <p class="dt-note">{note()}</p>}</Show>
    </article>
  );
}

/** One line: its term in the text color and bold, a dash, and the words; or the words alone. */
function LineText(props: { line: Line }) {
  return (
    <p class="dt-line">
      <Show when={props.line.term}>
        {(term) => (
          <>
            <span class="dt-term">{term()}</span> —{" "}
          </>
        )}
      </Show>
      {props.line.words}
    </p>
  );
}

/**
 * section: a question folded to its one-line answer. The whole heading row is one button that opens
 * and folds it; the state is remembered under the app's key (ViewFigureProps.remember) and the
 * section's id. Open, it shows its terms, its charts (drawn compact or full as the figure is, with
 * the section as their caption), and a closed "How to read this" fold. A section drawn alone offers
 * Maximize beside its heading.
 */
function Section(props: { view: SectionView; ctx: ViewContext }) {
  const id = createUniqueId();
  // The key and the initial state are read once: a section keeps its state while it is on screen.
  const [open, setOpen] = untrack(() => rememberedOpen(props.ctx.remember === undefined ? undefined : `${props.ctx.remember}.${props.view.data.id}`, props.view.data.open ?? "open"));
  const inner = (): ViewContext => ({ ...props.ctx, openLarger: undefined, inSection: true });
  return (
    // A group, not a region: an app may draw the same section twice, such as in its dialog.
    <div role="group" class="dt-view dt-section" data-mode={props.ctx.mode} aria-labelledby={`${id}-question`}>
      <div class="dt-section-head">
        <button type="button" class="dt-fold" aria-expanded={open() ? "true" : "false"} aria-controls={`${id}-body`} aria-describedby={`${id}-answer`} onClick={() => setOpen(!open())}>
          <span class="dt-chevron" aria-hidden="true">
            {open() ? "▾" : "▸"}
          </span>
          <span class="dt-question" id={`${id}-question`}>
            {props.view.title}
          </span>
          <span class="dt-answer" id={`${id}-answer`}>
            {props.view.summary}
          </span>
        </button>
        <Show when={props.ctx.openLarger}>
          <span class="dt-actions">
            <Maximize ctx={props.ctx} />
          </span>
        </Show>
      </div>
      <div class="dt-section-body" id={`${id}-body`} hidden={!open()}>
        <For each={props.view.data.terms ?? []}>{(line) => <LineText line={line} />}</For>
        <For each={props.view.data.views ?? []}>{(child) => <Chart view={child} ctx={inner()} />}</For>
        <Show when={props.view.data.how_to_read?.length}>
          <details class="dt-how">
            <summary>How to read this</summary>
            <For each={props.view.data.how_to_read ?? []}>{(line) => <LineText line={line} />}</For>
          </details>
        </Show>
        <Show when={props.ctx.mode === "full" && props.view.note}>{(note) => <p class="dt-note">{note()}</p>}</Show>
      </div>
    </div>
  );
}

/** The larger view when the app has no place of its own for it: a modal dialog with Zag.js's focus handling; Esc closes it and the focus goes back. */
function LargerDialog(props: { open: boolean; title: string; onClose: () => void; children: JSX.Element }) {
  const id = createUniqueId();
  const api = useMachine(
    dialog.machine,
    () => ({
      id,
      open: props.open,
      onOpenChange: (details: dialog.OpenChangeDetails) => {
        if (!details.open) props.onClose();
      },
    }),
    dialog.connect,
  );
  return (
    <>
      <div ref={spread(() => api().getBackdropProps())} class="dt-dialog-backdrop" />
      <div ref={spread(() => api().getPositionerProps())} class="dt-dialog-positioner">
        <section ref={spread(() => api().getContentProps())} class="dt-dialog">
          <div class="dt-dialog-head">
            <h2 ref={spread(() => api().getTitleProps())} class="dt-dialog-title">
              {props.title}
            </h2>
            <button ref={spread(() => api().getCloseTriggerProps())} class="sc-button">
              Close
            </button>
          </div>
          <Show when={props.open}>{props.children}</Show>
        </section>
      </div>
    </>
  );
}

/** Below this width, in pixels, a full figure draws compact: a side panel of 360 to 520 is compact, a page column is full. */
const NARROW = 560;

/**
 * Draws a view that validateView accepted: its title and summary, the chart, "Show as table", and,
 * compact, "Maximize", which calls onOpenLarger or opens a dialog with the view drawn full.
 */
export function ViewFigure(props: ViewFigureProps) {
  return <Figure {...props} fit />;
}

/** ViewFigure; `fit` draws a full figure compact while it is narrower than NARROW. The dialog's figure doesn't fit: it is the place where everything shows. */
function Figure(props: ViewFigureProps & { fit: boolean }) {
  const [large, setLarge] = createSignal(false);
  const [narrow, setNarrow] = createSignal(false);
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    if (!root) return;
    const target = root;
    // The figure's own width, which its container sets; drawing compact doesn't change it, so this doesn't loop.
    const observer = new ResizeObserver(() => setNarrow(target.clientWidth > 0 && target.clientWidth < NARROW));
    observer.observe(target);
    return () => observer.disconnect();
  });
  const mode = () => ((props.mode ?? "compact") === "full" && !(props.fit && narrow()) ? "full" : "compact");
  // Each choice is the app's when it passes the prop, else the figure's own while it is on screen.
  const [metric, setMetric] = createSignal<string | undefined>(undefined);
  const [order, setOrder] = createSignal<Order>("best_first");
  const [highlight, setHighlight] = createSignal<string[] | undefined>(undefined);
  const choice: Choice = {
    metric: () => props.metric ?? metric(),
    setMetric: (id) => {
      setMetric(id);
      props.onMetricChange?.(id);
    },
    order: () => props.order ?? order(),
    setOrder: (next) => {
      setOrder(next);
      props.onOrderChange?.(next);
    },
    highlight: () => props.highlight ?? highlight() ?? props.view.highlight ?? [],
    setHighlight: (ids) => {
      setHighlight(ids);
      props.onHighlightChange?.(ids);
    },
  };
  const ctx = createMemo<ViewContext>(() => ({
    choice,
    mode: mode(),
    rowLimit: props.rowLimit ?? 12,
    pickLabel: props.pickLabel ?? "Open",
    onPick: props.onPick,
    remember: props.remember,
    chartHeight: props.chartHeight,
    openLarger: mode() === "compact" ? () => (props.onOpenLarger ? props.onOpenLarger(props.view) : setLarge(true)) : undefined,
  }));
  return (
    <div class="dt-figure" ref={(element: HTMLDivElement) => (root = element)}>
      <Chart view={props.view} ctx={ctx()} />
      <Show when={mode() === "compact" && !props.onOpenLarger}>
        <LargerDialog open={large()} title={props.view.title} onClose={() => setLarge(false)}>
          <Figure
            fit={false}
            view={props.view}
            mode="full"
            onPick={props.onPick}
            pickLabel={props.pickLabel}
            rowLimit={props.rowLimit}
            metric={choice.metric()}
            onMetricChange={choice.setMetric}
            order={choice.order()}
            onOrderChange={choice.setOrder}
            highlight={choice.highlight()}
            onHighlightChange={choice.setHighlight}
            remember={props.remember}
          />
        </LargerDialog>
      </Show>
    </div>
  );
}

export interface ViewBlockProps extends Omit<ViewFigureProps, "view"> {
  /** The JSON from a ditto-view block. */
  source: string;
  /** While the block is still arriving: until the JSON is whole and valid it says "Drawing chart…" instead of its problems. */
  streaming?: boolean;
}

/**
 * A ditto-view block's JSON, checked and drawn. A view that fails the check shows its title and
 * summary if it has them, every problem, and the raw JSON (unless it is too large to show). A view
 * whose drawing throws shows the error and the raw JSON, and the rest of the page keeps updating.
 */
export function ViewBlock(props: ViewBlockProps) {
  const rest = omit(props, "source", "streaming");
  const result = createMemo(() => validateView(props.source));
  const view = () => {
    const checked = result();
    return checked.ok ? checked.view : null;
  };
  return (
    <Errored fallback={(error) => <DrawError source={props.source} error={error()} />}>
      <Show when={result().ok || !props.streaming} fallback={<p class="dt-drawing" role="status">Drawing chart…</p>}>
        <Show when={view()} fallback={<Problems source={props.source} result={result()} />}>
          {(view) => <ViewFigure view={view()} {...rest} />}
        </Show>
      </Show>
    </Errored>
  );
}

/**
 * A view whose checking or drawing threw, which is a bug in solid-ditto rather than in the view.
 * It reads only the source, since the check's result may be what threw, and leaves out JSON over
 * the limit as Problems does.
 */
function DrawError(props: { source: string; error: unknown }) {
  return (
    <div class="dt-view dt-problems" role="group" aria-label="Chart that could not be drawn">
      <p>
        <span class="dt-tone" data-tone="bad">
          Couldn't draw this view
        </span>
        : {String(props.error)}
      </p>
      <Show when={new TextEncoder().encode(props.source).length <= MAX_VIEW_BYTES}>
        <pre class="dt-raw" tabindex={0} aria-label="The view's JSON">
          <code>{props.source}</code>
        </pre>
      </Show>
    </div>
  );
}

/** How many problems show before "and N more". */
const PROBLEMS_SHOWN = 20;

function Problems(props: { source: string; result: ReturnType<typeof validateView> }) {
  const failed = () => (props.result.ok ? null : props.result);
  const problems = () => failed()?.problems ?? [];
  return (
    <div class="dt-view dt-problems" role="group" aria-label={`Chart that could not be drawn${failed()?.title ? `: ${failed()!.title}` : ""}`}>
      <Show when={failed()?.title}>{(title) => <span class="dt-title">{title()}</span>}</Show>
      <Show when={failed()?.summary}>{(summary) => <span class="dt-summary">{summary()}</span>}</Show>
      <p>
        <span class="dt-tone" data-tone="bad">
          Can't draw this chart
        </span>
        : {problems().length === 1 ? "1 problem" : `${problems().length} problems`}.
      </p>
      <ul class="dt-problem-list">
        <For each={problems().slice(0, PROBLEMS_SHOWN)}>
          {(problem) => (
            <li>
              <code>{problem.path || "/"}</code> {problem.message} <span class="dt-code">({problem.code})</span>
            </li>
          )}
        </For>
      </ul>
      <Show when={problems().length > PROBLEMS_SHOWN}>
        <p>And {problems().length - PROBLEMS_SHOWN} more.</p>
      </Show>
      <Show when={!problems().some((problem) => problem.code === "too_large")}>
        <pre class="dt-raw" tabindex={0} aria-label="The view's JSON">
          <code>{props.source}</code>
        </pre>
      </Show>
    </div>
  );
}
