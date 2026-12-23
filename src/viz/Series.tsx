import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { axisFor, bestSoFar, formatNumber, pressKeys, scale, seriesColor, spreadApart, timeText, timeTickText, timeTicks } from "./common";
import { Frame, PickButton, tickCount, type TableModel, type ViewContext } from "./Frame";
import { Legend, Mark, YAxis } from "./parts";
import type { SeriesView } from "./spec";

/** The chart's size in its own units, which scale to the box's width; with chartHeight, its size in pixels until the width is measured. */
const WIDTH = 640;
const HEIGHT = 280;
/** The shortest chartHeight drawn, in pixels: room for two y ticks, the x ticks, and the x label. */
const MIN_CHART_HEIGHT = 96;
/** The least room between y ticks, in pixels, so a short chart's labels don't touch. */
const Y_TICK_ROOM = 24;
const LEFT = 48;
const RIGHT = 36;
const TOP = 16;
const BOTTOM = 40;
const LABEL_GAP = 11;
/** Up to this many points in all, each point is a button the Tab key reaches; past it, only the legend's lines are. */
const FOCUSABLE_POINTS = 100;
/** Lines with more points than this draw no markers, only the line. */
const MARKED_POINTS = 60;

interface Point {
  x: number;
  y: number;
  lo?: number;
  hi?: number;
  /** The x as the view wrote it, for words. */
  raw: number | string;
}

const DAY = 86_400_000;

/**
 * series: lines over x, which is an index, a number, or a time, each in its color and marker shape
 * and numbered at its end, with ranges as whiskers. With derive "best_so_far", a dashed step line
 * per line is the best value so far. The legend picks a line; with few points, each point is also
 * a button that writes its values under the chart.
 */
export function Series(props: { view: SeriesView; ctx: ViewContext }) {
  const [picked, setPicked] = createSignal<{ line: string; index: number | null } | null>(null);
  // With chartHeight, the chart draws in pixels at its measured width, so its text stays 11px
  // however short it is; without it, in its own units scaled to the width.
  const [measured, setMeasured] = createSignal(0);
  let svg: SVGSVGElement | undefined;
  onSettled(() => {
    if (!svg) return;
    const target = svg;
    const observer = new ResizeObserver(() => setMeasured(target.getBoundingClientRect().width));
    observer.observe(target);
    return () => observer.disconnect();
  });
  const sized = () => props.ctx.chartHeight !== undefined;
  const w = () => (sized() && measured() > 0 ? measured() : WIDTH);
  const h = () => (sized() ? Math.max(MIN_CHART_HEIGHT, props.ctx.chartHeight!) : HEIGHT);
  const time = () => props.view.data.x.kind === "time";
  const metric = () => props.view.metric;
  const lines = createMemo(() =>
    props.view.data.lines.map((line, index) => {
      const points: Point[] = line.points.map((p) => ({ x: typeof p[0] === "string" ? Date.parse(p[0]) : p[0], y: p[1], lo: p[2], hi: p[3], raw: p[0] }));
      const best = props.view.data.derive === "best_so_far" ? bestSoFar(points.map((p) => p.y), metric()?.better) : null;
      return { line, index, points, best };
    }),
  );
  const all = () => lines().flatMap((entry) => entry.points);
  const utc = () => props.view.data.x.time_zone === "utc";
  const xAxis = createMemo(() => {
    const xs = all().map((p) => p.x);
    if (!time()) return { ...axisFor(xs, {}, tickCount(props.ctx) + 1), step: 0 };
    const [min, max] = xs.length ? [Math.min(...xs), Math.max(...xs)] : [0, 0];
    const span = max - min || DAY;
    return { min, max: min + span, ...timeTicks(min, min + span, tickCount(props.ctx) + 1, utc()) };
  });
  const yTicks = () => Math.max(2, Math.min(tickCount(props.ctx), Math.floor((h() - TOP - BOTTOM) / Y_TICK_ROOM)));
  const yAxis = createMemo(() => axisFor(all().flatMap((p) => [p.y, p.lo ?? p.y, p.hi ?? p.y]), metric() ?? {}, yTicks()));
  const x = (value: number) => scale(xAxis().min, xAxis().max, LEFT, w() - RIGHT)(value);
  const y = (value: number) => scale(yAxis().min, yAxis().max, h() - BOTTOM, TOP)(value);
  /** A point's x: its number, or its time with the day. */
  const xText = (value: number | string) => (typeof value === "string" ? timeText(Date.parse(value), "both", utc()) : formatNumber(value));
  const tickText = (tick: number) => (time() ? timeTickText(tick, xAxis().step, utc()) : formatNumber(tick));
  const yText = (value: number) => formatNumber(value, metric()?.decimals);
  const path = (points: { x: number; y: number }[]) => points.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join("");
  // Flat until a point beats the best so far, then up (or down) to it.
  const stepPath = (points: Point[], best: number[]) => best.map((value, i) => (i ? `H${x(points[i].x).toFixed(1)}V${y(value).toFixed(1)}` : `M${x(points[0].x).toFixed(1)},${y(value).toFixed(1)}`)).join("");
  const focusable = () => all().length <= FOCUSABLE_POINTS;
  const ends = createMemo(() => {
    const last = lines().map((entry) => entry.points.at(-1));
    const spread = spreadApart(last.map((p) => (p ? y(p.y) : h() / 2)), LABEL_GAP, TOP, h() - BOTTOM);
    return lines().map((entry, i) => ({ entry, point: last[i], labelY: spread[i] }));
  });
  const pointWords = (label: string, p: Point, best?: number) =>
    `${label}, ${props.view.data.x.label} ${xText(p.raw)}: ${yText(p.y)}${metric()?.unit ? ` ${metric()!.unit}` : ""}${p.lo !== undefined ? `, range ${yText(p.lo)} to ${yText(p.hi!)}` : ""}${best !== undefined ? `, best so far ${yText(best)}` : ""}`;
  const lineWords = (entry: ReturnType<typeof lines>[number]) => {
    const first = entry.points[0];
    const last = entry.points.at(-1);
    if (!first || !last) return `${entry.index + 1}. ${entry.line.label}: no points`;
    const best = entry.best?.at(-1);
    return `${entry.index + 1}. ${entry.line.label}: ${entry.points.length} points, ${props.view.data.x.label} ${xText(first.raw)} to ${xText(last.raw)}; last ${yText(last.y)}${best !== undefined ? `, best ${yText(best)}` : ""}`;
  };
  const pickedEntry = () => {
    const at = picked();
    const entry = at && lines().find((e) => e.line.id === at.line);
    return entry ? { entry, index: at!.index } : null;
  };
  const togglePoint = (line: string, index: number) => {
    const at = picked();
    setPicked(at?.line === line && at.index === index ? null : { line, index });
  };
  const table = (): TableModel => {
    const ranged = all().some((p) => p.lo !== undefined);
    const derived = props.view.data.derive === "best_so_far";
    return {
      columns: [
        { label: "Line" },
        { label: props.view.data.x.label, numeric: !time() },
        { label: metric()?.label ?? "Value", numeric: true },
        ...(ranged ? [{ label: "Low", numeric: true }, { label: "High", numeric: true }] : []),
        ...(derived ? [{ label: "Best so far", numeric: true }] : []),
      ],
      rows: lines().flatMap((entry) =>
        entry.points.map((p, i) => [
          { text: `${entry.index + 1}. ${entry.line.label}` },
          { text: xText(p.raw), numeric: !time() },
          { text: yText(p.y), numeric: true },
          ...(ranged ? [{ text: formatNumber(p.lo, metric()?.decimals), numeric: true }, { text: formatNumber(p.hi, metric()?.decimals), numeric: true }] : []),
          ...(derived ? [{ text: yText(entry.best![i]), numeric: true }] : []),
        ]),
      ),
    };
  };
  return (
    <Frame
      view={props.view}
      ctx={props.ctx}
      table={table}
      hint={focusable() ? "Click a point or a line in the list, or focus one and press Enter, for its values." : "Pick a line in the list for its values; Show as table lists every point."}
      picked={pickedEntry() !== null}
      details={
        <Show when={pickedEntry()}>
          {(found) => (
            <p>
              {found().index === null
                ? lineWords(found().entry)
                : pointWords(`${found().entry.index + 1}. ${found().entry.line.label}`, found().entry.points[found().index!], found().entry.best?.[found().index!])}
              .<PickButton target={found().entry.line.ref} ctx={props.ctx} />
            </p>
          )}
        </Show>
      }
    >
      <svg
        ref={(element: SVGSVGElement) => (svg = element)}
        class="dt-svg"
        viewBox={`0 0 ${w()} ${h()}`}
        style={sized() ? { "block-size": `${h()}px` } : { "min-inline-size": props.ctx.mode === "compact" ? undefined : `${Math.round(WIDTH * 0.7)}px` }}
        role="group"
        aria-label={`${props.view.title}: chart`}
      >
        <YAxis ticks={yAxis().ticks} y={y} left={LEFT} right={w() - RIGHT} />
        <g aria-hidden="true">
          <For each={xAxis().ticks}>
            {(tick) => (
              <text class="dt-axis-text" x={x(tick)} y={h() - BOTTOM + 16} text-anchor="middle">
                {tickText(tick)}
              </text>
            )}
          </For>
          <text class="dt-axis-text" x={(LEFT + w() - RIGHT) / 2} y={h() - 6} text-anchor="middle">
            {props.view.data.x.label}
          </text>
        </g>
        <For each={ends()}>
          {(end) => {
            const entry = end.entry;
            const id = entry.line.id;
            return (
              <g class={{ "dt-line-group": true, "dt-dim": picked() !== null && picked()!.line !== id, "dt-picked": picked()?.line === id }}>
                <g aria-hidden="true" onClick={() => setPicked(picked()?.line === id && picked()!.index === null ? null : { line: id, index: null })}>
                  <path class="dt-line" d={path(entry.points)} stroke={seriesColor(entry.index)} />
                  <Show when={entry.best && entry.points.length}>
                    <path class="dt-best" d={stepPath(entry.points, entry.best!)} stroke={seriesColor(entry.index)} />
                  </Show>
                  <For each={entry.points.filter((p) => p.lo !== undefined)}>
                    {(p) => <line class="dt-range" x1={x(p.x)} x2={x(p.x)} y1={y(p.lo!)} y2={y(p.hi!)} stroke={seriesColor(entry.index)} />}
                  </For>
                  <Show when={end.point}>
                    {(p) => (
                      <text class="dt-end-label" x={x(p().x) + 10} y={end.labelY + 4} fill={seriesColor(entry.index)}>
                        {entry.index + 1}
                      </text>
                    )}
                  </Show>
                </g>
                <Show when={entry.points.length <= MARKED_POINTS || focusable()}>
                  <For each={entry.points}>
                    {(p, i) => {
                      const on = () => picked()?.line === id && picked()!.index === i();
                      return (
                        <g
                          class={{ "dt-point": true, "dt-picked": on() }}
                          role={focusable() ? "button" : undefined}
                          tabindex={focusable() ? 0 : undefined}
                          aria-pressed={focusable() ? (on() ? "true" : "false") : undefined}
                          aria-label={focusable() ? pointWords(`${entry.index + 1}. ${entry.line.label}`, p, entry.best?.[i()]) : undefined}
                          aria-hidden={focusable() ? undefined : "true"}
                          onClick={() => togglePoint(id, i())}
                          onKeyDown={pressKeys(() => togglePoint(id, i()))}
                        >
                          <circle class="dt-hit" cx={x(p.x)} cy={y(p.y)} r={9} />
                          <Mark index={entry.index} x={x(p.x)} y={y(p.y)} r={on() ? 6 : 4} />
                        </g>
                      );
                    }}
                  </For>
                </Show>
              </g>
            );
          }}
        </For>
      </svg>
      <Legend
        label="Lines"
        picked={picked()?.index === null ? picked()!.line : null}
        onPick={(id) => setPicked(id === null ? null : { line: id, index: null })}
        items={lines().map((entry) => ({
          id: entry.line.id,
          index: entry.index,
          label: entry.line.label,
          value: entry.points.length ? `last ${yText(entry.points.at(-1)!.y)}` : undefined,
          aria: lineWords(entry),
        }))}
      />
      <Show when={props.view.data.derive === "best_so_far"}>
        <p class="dt-axis-note">Dashed: the best value so far{metric()?.better === "lower" ? " (lower is better)" : ""}.</p>
      </Show>
    </Frame>
  );
}
