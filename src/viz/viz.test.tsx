import { fireEvent, screen, within } from "@testing-library/dom";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agreement, agreementCounts, answers, bump, counts, experiment, freeSpace, frontier, heatmap, intervals, items, judges, ladder, latency, order, outcomes, ranking, REPLY, scatter, section, series, strips, table, tested } from "../../gallery/viz-fixtures";
import { scaleAxis, timeTicks } from "./common";
import { distMode } from "./Dist";
import { Markdown } from "../Markdown";
import { axeViolations, render } from "../test/render";
import { ViewBlock, ViewFigure } from "./ViewFigure";
import type { View } from "./spec";

const figure = (name: string) => screen.getByRole("figure", { name });
const click = (element: Element) => {
  fireEvent.click(element);
  flush();
};

/** A ranking row's button: its name, which starts with the row's visible text, has its place after the colon. */
const ROW = /: (Rank |Unranked)/;
/** A ranking row's rank and label as drawn. */
const rowStart = (row: HTMLElement) => `${row.querySelector(".dt-rank")!.textContent} ${row.querySelector(".dt-label")!.textContent}`;

describe("ViewFigure", () => {
  it.each([ranking, intervals, ladder, heatmap, series, scatter, table, judges, agreement, strips, counts, latency, frontier, bump, order, outcomes, agreementCounts, items] as View[])("draws $kind with its title, summary, and labeled marks", async (view) => {
    render(() => <ViewFigure view={view} />);
    const box = figure(view.title);
    expect(box).toHaveAccessibleDescription(view.summary);
    expect(within(box).getByText(view.summary)).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Maximize" })).toBeInTheDocument();
    expect(within(box).getByRole("separator", { name: `Resize ${view.title}` })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it("ranks rows best first, with the full words in each row's name, and Enter or a click writes them under the chart", () => {
    const onPick = vi.fn();
    // Given worst first, drawn best first.
    render(() => <ViewFigure mode="full" view={{ ...ranking, data: { rows: [...ranking.data.rows].reverse() } }} onPick={onPick} pickLabel="Open the step" />);
    const rows = within(figure(ranking.title)).getAllByRole("button", { name: ROW });
    expect(rows).toHaveLength(20);
    expect(rows[0]).toHaveAccessibleName("1 swe-2-medium 0.91 3 wrong: Rank 1, 0.91 rung pairs in order, range 0.87 to 0.95, n 45, 3 wrong");
    expect(rows.slice(1, 4).map(rowStart)).toEqual(["2 swe-2-high", "2 gpt-5.6-sol", "4 gpt-5.6-sol-high"]);
    expect(rows[18]).toHaveAccessibleName(/^19 claude-opus-4-8-medium .*: Rank 19, .*7 ties$/);
    expect(screen.getByText("Click a row, or focus it and press Enter, for its values.")).toBeInTheDocument();
    click(rows[0]);
    expect(rows[0]).toHaveAttribute("aria-pressed", "true");
    const details = figure(ranking.title).querySelector(".dt-details")!;
    expect(details).toHaveTextContent("Rank 1. swe-2-medium: 0.91 rung pairs in order");
    click(within(details as HTMLElement).getByRole("button", { name: "Open the step" }));
    expect(onPick).toHaveBeenCalledWith("step:j_swe2");
  });

  it.each(["compact", "full"] as const)("shows a row's count in place of its value, %s", (mode) => {
    const view: View = { ditto_view: 2, kind: "ranking", title: "Counts", summary: "a orders 4 of 6 pairs right.", metric: { label: "pairs right", better: "higher" }, data: { rows: [ { id: "a", label: "a", value: 0.667, count: "4 of 6" }, { id: "b", label: "b", value: 0.333, count: "2 of 6" } ] } };
    render(() => <ViewFigure view={view} mode={mode} />);
    const value = figure("Counts").querySelector(".dt-value")!;
    expect(value).toHaveTextContent(/^4 of 6$/);
    expect(within(figure("Counts")).getAllByRole("button", { name: ROW })[0]).toHaveAccessibleName(/0\.67 pairs right \(4 of 6\)/);
    expect(figure("Counts").querySelector(".dt-details")).not.toHaveAttribute("data-picked");
    click(within(figure("Counts")).getAllByRole("button", { name: ROW })[0]);
    expect(figure("Counts").querySelector(".dt-details")).toHaveAttribute("data-picked");
  });

  it("puts Table and Maximize in one row beside the title", () => {
    render(() => <ViewFigure view={intervals} />);
    const head = figure(intervals.title).querySelector(".dt-caption-head")!;
    expect(within(head as HTMLElement).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["Show as table", "Maximize"]);
  });

  it("swaps the chart for its table and back", () => {
    render(() => <ViewFigure mode="full" view={intervals} />);
    const box = figure(intervals.title);
    click(within(box).getByRole("button", { name: "Show as table" }));
    const tableForm = within(box).getByRole("table", { name: `${intervals.title}, as a table` });
    expect(within(tableForm).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Name", "closeness difference (points)", "Low", "High"]);
    expect(within(tableForm).getByRole("rowheader", { name: /offtopic/ }).closest("tr")).toHaveTextContent("offtopic-0.52 within noise-1.050.01");
    click(within(box).getByRole("button", { name: "Show as chart" }));
    expect(within(box).queryByRole("table")).toBeNull();
    expect(within(box).getByRole("button", { name: /^1 verbatim 2\.80 / })).toBeInTheDocument();
  });

  it("shows a table's first rows, then all of them, never cutting silently", () => {
    render(() => <ViewFigure mode="full" view={table} rowLimit={5} />);
    const box = figure(table.title);
    expect(within(box).getAllByRole("row")).toHaveLength(6);
    expect(within(box).getByText("The first 5 of 20 rows.")).toBeInTheDocument();
    click(within(box).getByRole("button", { name: "Show all 20 rows" }));
    expect(within(box).getAllByRole("row")).toHaveLength(21);
    expect(within(box).getByRole("button", { name: "Show the first 5" })).toBeInTheDocument();
  });

  it("moves through the heatmap with the arrow keys from one Tab stop, and writes a cell's or a row's values", () => {
    render(() => <ViewFigure mode="full" view={heatmap} />);
    const box = figure(heatmap.title);
    expect(within(box).getByText("The first 12 of 20 rows.")).toBeInTheDocument();
    const stops = box.querySelectorAll(".dt-heat [tabindex='0']");
    expect(stops).toHaveLength(1);
    (stops[0] as HTMLElement).focus();
    fireEvent.keyDown(stops[0], { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    flush();
    expect(document.activeElement).toHaveAccessibleName("swe-2-medium, partial: 2.6");
    click(document.activeElement!);
    expect(box.querySelector(".dt-details")).toHaveTextContent("swe-2-medium, partial: 2.6.");
    click(within(box).getByRole("button", { name: "gpt-5.6-sol: all values" }));
    expect(box.querySelector(".dt-details")).toHaveTextContent("gpt-5.6-sol: verbatim 5.0, paraphrase 5.0, partial 3.1, plausible 1.4, offtopic 1.0.");
    click(within(box).getByRole("button", { name: "Show all 20 rows" }));
    expect(within(box).getByRole("button", { name: "qwen-4-coder: all values" })).toBeInTheDocument();
  });

  it("shows the ladder's known order, flags a member out of order, and opens a member's items", () => {
    render(() => <ViewFigure mode="full" view={ladder} />);
    const box = figure(ladder.title);
    expect(within(box).getByText("Known order: 1 verbatim = 1 paraphrase · 3 partial · 4 plausible · 5 offtopic")).toBeInTheDocument();
    const qwen = within(box).getByRole("button", { name: /^17 qwen-4-coder / });
    expect(qwen).toHaveAccessibleName(/out of order: plausible above partial$/);
    expect(within(qwen).getByText("out of order")).toHaveAttribute("data-tone", "warn");
    click(within(box).getByRole("button", { name: /^20 claude-opus-4-8-medium / }));
    expect(within(box).getByRole("table", { name: "claude-opus-4-8-medium: values per item" })).toBeInTheDocument();
  });

  it("judges a ladder's order by the metric's direction", () => {
    const errors = (better: "higher" | "lower") =>
      ({ ...ladder, title: `Error, ${better} better`, metric: { label: "error", better }, data: { order: ["exact", "close", "far"], members: [{ id: "m", label: "judge", values: { exact: 0.1, close: 0.3, far: 0.9 } }] } }) as View;
    render(() => <ViewFigure mode="full" view={errors("lower")} />);
    expect(within(figure("Error, lower better")).getByRole("button", { name: /^1\.? judge[ :]/ })).toHaveAccessibleName(/in order$/);
    render(() => <ViewFigure mode="full" view={errors("higher")} />);
    expect(within(figure("Error, higher better")).getByRole("button", { name: /^1\.? judge[ :]/ })).toHaveAccessibleName(/out of order: close above exact, far above exact, far above close$/);
  });

  it("makes each series point a button with its values, and the legend picks a line", () => {
    render(() => <ViewFigure mode="full" view={series} />);
    const box = figure(series.title);
    const point = within(box).getByRole("button", { name: "1. top judge, hill climb 3: 0.86, best so far 0.87" });
    fireEvent.keyDown(point, { key: "Enter" });
    flush();
    expect(box.querySelector(".dt-details")).toHaveTextContent("1. top judge, hill climb 3: 0.86, best so far 0.87.");
    click(within(box).getByRole("button", { name: /^2 median judge last 0\.84: 6 points/ }));
    expect(box.querySelector(".dt-details")).toHaveTextContent("2. median judge: 6 points, hill climb 1 to 6; last 0.84, best 0.85.");
  });

  it("draws a time series that has no points yet", () => {
    for (const lines of [[], [{ id: "a", label: "a", points: [] }]]) {
      const view = { ...series, title: `No points: ${lines.length}`, data: { x: { label: "time", kind: "time" }, lines } } as View;
      render(() => <ViewFigure mode="full" view={view} />);
      expect(figure(view.title).innerHTML).not.toContain("NaN");
    }
  });

  it("draws a series chartHeight pixels tall across its width, text at its usual size, and Maximize at the usual size", async () => {
    // jsdom lays nothing out: the chart measures 1020 pixels wide, as on a page column.
    const observers = vi.spyOn(globalThis, "ResizeObserver").mockImplementation(function (this: unknown, callback: ResizeObserverCallback) {
      return { observe: () => callback([], this as ResizeObserver), unobserve() {}, disconnect() {} };
    } as unknown as typeof ResizeObserver);
    const width = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: 1020 } as DOMRect);
    try {
      render(() => <ViewFigure view={freeSpace} chartHeight={120} />);
      const svg = figure(freeSpace.title).querySelector<SVGSVGElement>("svg.dt-svg")!;
      expect(svg.getAttribute("viewBox")).toBe("0 0 1020 120");
      expect(svg.style.blockSize).toBe("120px");
      // Two y ticks fit in 120 pixels, not three.
      expect(svg.querySelectorAll(".dt-grid")).toHaveLength(2);
      click(within(figure(freeSpace.title)).getByRole("button", { name: "Maximize" }));
      expect(within(await screen.findByRole("dialog")).getByRole("figure").querySelector("svg.dt-svg")!.getAttribute("viewBox")).toBe("0 0 640 280");
    } finally {
      observers.mockRestore();
      width.mockRestore();
    }
  });

  describe("time axes", () => {
    const zone = process.env.TZ;
    afterEach(() => {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    });
    const ticks = (title: string) => [...figure(title).querySelectorAll(".dt-axis-text")].map((text) => text.textContent).slice(0, -1);

    it("labels ticks and points in the reader's time zone, on round clock times", () => {
      process.env.TZ = "America/New_York";
      render(() => <ViewFigure view={freeSpace} />);
      // Scans from 9:52 to 10:30 AM in New York (14:52 to 15:30 UTC): a tick every 15 minutes.
      expect(ticks(freeSpace.title)).toEqual(["10:00 AM", "10:15 AM", "10:30 AM"]);
      expect(within(figure(freeSpace.title)).getByRole("button", { name: "1. free, scan finished Dec 23, 9:52 AM: 57.7 GiB" })).toBeInTheDocument();
    });

    it("labels them in UTC with time_zone utc", () => {
      process.env.TZ = "America/New_York";
      const view = { ...freeSpace, title: "In UTC", data: { ...freeSpace.data, x: { ...freeSpace.data.x, time_zone: "utc" } } } as View;
      render(() => <ViewFigure view={view} />);
      expect(ticks("In UTC")).toEqual(["15:00 UTC", "15:15 UTC", "15:30 UTC"]);
      expect(within(figure("In UTC")).getByRole("button", { name: "1. free, scan finished Dec 23, 14:52 UTC: 57.7 GiB" })).toBeInTheDocument();
    });

    it("names the day at midnight, and keeps ticks on the clock across a daylight saving change", () => {
      process.env.TZ = "America/New_York";
      const local = (text: string) => new Date(text).getTime();
      // 8 PM Dec 22 to 8 AM Dec 24, at most 6 ticks: every 12 hours, the midnights named by their day.
      const view = { ...freeSpace, title: "Two days", data: { ...freeSpace.data, lines: [{ id: "free", label: "free", points: [["2026-12-23T01:00:00Z", 60], ["2026-12-24T13:00:00Z", 61]] }] } } as View;
      render(() => <ViewFigure view={view} mode="full" />);
      expect(ticks("Two days")).toEqual(["Dec 23", "12:00 PM", "Dec 24"]);
      // Clocks go from 2 to 3 AM on March 8, 2026: the ticks stay at 12, 3, and 6 AM, 2 and 3 hours apart.
      expect(timeTicks(local("2026-03-07T22:00"), local("2026-03-08T06:00"), 4).ticks).toEqual([local("2026-03-08T00:00"), local("2026-03-08T03:00"), local("2026-03-08T06:00")]);
      // Hourly, 2 AM doesn't exist that night: 3 AM shows once.
      expect(timeTicks(local("2026-03-08T00:00"), local("2026-03-08T06:00"), 7).ticks).toEqual(["00:00", "01:00", "03:00", "04:00", "05:00", "06:00"].map((at) => local(`2026-03-08T${at}`)));
    });
  });

  it("merges identical scatter points into one mark that says how many", () => {
    render(() => <ViewFigure mode="full" view={scatter} />);
    const box = figure(scatter.title);
    expect(within(box).getByRole("button", { name: /^claude-opus-4-8-medium 5, swe-2-medium 5, verbatim or paraphrase: 10 points/ })).toBeInTheDocument();
  });

  it("calls onOpenLarger with the view instead of opening the dialog", () => {
    const onOpenLarger = vi.fn();
    render(() => <ViewFigure view={ranking} onOpenLarger={onOpenLarger} />);
    click(within(figure(ranking.title)).getByRole("button", { name: "Maximize" }));
    expect(onOpenLarger).toHaveBeenCalledWith(ranking);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("draws an experiment compact, listing its views, and full, drawing them", () => {
    render(() => <ViewFigure view={experiment} />);
    const compact = screen.getByRole("article", { name: experiment.title });
    expect(within(compact).getByText(experiment.data.verdict!)).toBeInTheDocument();
    expect(within(compact).getByRole("figure", { name: "Leaderboard" })).toBeInTheDocument();
    expect(within(compact).queryByRole("figure", { name: ladder.title })).toBeNull();
    expect(within(compact).getByText(ladder.title)).toBeInTheDocument();
    expect(within(compact).getAllByRole("button", { name: "Maximize" })).toHaveLength(1);
  });

  it("draws an experiment full with every view and no Maximize", async () => {
    render(() => <ViewFigure view={experiment} mode="full" />);
    const full = screen.getByRole("article", { name: experiment.title });
    expect(within(full).getByRole("figure", { name: ladder.title })).toBeInTheDocument();
    expect(within(full).getByRole("figure", { name: heatmap.title })).toBeInTheDocument();
    expect(within(full).queryByRole("button", { name: "Maximize" })).toBeNull();
    expect(await axeViolations()).toEqual([]);
  });
});

describe("ViewFigure with metrics, facets, and the new kinds", () => {
  const rowNames = (box: HTMLElement) => within(box).getAllByRole("button", { name: ROW }).map(rowStart);
  const pickMetric = (box: HTMLElement, id: string) => {
    const select = within(box).getByRole("combobox", { name: "Metric" }) as HTMLSelectElement;
    select.value = id;
    fireEvent.change(select);
    flush();
  };

  it("re-ranks by the picked metric, with the app's rank ranges, the metric's own summary, and the table in step", () => {
    render(() => <ViewFigure mode="full" view={judges} />);
    const box = figure(judges.title);
    expect(rowNames(box)[0]).toMatch(/^1–\d+ swe-2-medium$/);
    expect(within(box).getAllByRole("button", { name: ROW })[0]).toHaveAccessibleName(/0\.91 Rung pairs ordered right \(41\/45\), range 0\.89 to 0\.93, 3 wrong$/);
    pickMetric(box, "separation");
    expect(rowNames(box)[0]).toMatch(/^1–\d+ claude-opus-4-8-medium$/);
    expect(rowNames(box).at(-1)).toMatch(/qwen-4-coder$/);
    expect(box).toHaveTextContent(judges.metrics![1] && (judges.metrics![1] as { summary: string }).summary);
    expect(box).toHaveTextContent("How clearly it separates rungs (points), higher is better, ranges: 95% from resampling the 5 items");
    expect(within(box).getByText("Sorted by How clearly it separates rungs, best first.")).toBeInTheDocument();
    click(within(box).getByRole("button", { name: "Show as table" }));
    const form = within(box).getByRole("table");
    expect(within(form).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Name", "Rank", "How clearly it separates rungs (points)", "Low", "High", "n", "Rung pairs ordered right"]);
    expect(within(form).getAllByRole("rowheader")[0]).toHaveTextContent("claude-opus-4-8-medium");
  });

  it("turns the list worst first with the order button, keeping rank 1 the best", () => {
    render(() => <ViewFigure mode="full" view={judges} />);
    const box = figure(judges.title);
    const order = within(box).getByRole("button", { name: "Order Best first" });
    click(order);
    expect(order).toHaveTextContent("Worst first");
    expect(rowNames(box)[0]).toMatch(/claude-opus-4-8-medium$/);
    expect(rowNames(box).at(-1)).toMatch(/^1–\d+ swe-2-medium$/);
  });

  it("takes the metric, the order, and the highlight from the app, and reports the reader's changes", () => {
    const onMetricChange = vi.fn();
    const onHighlightChange = vi.fn();
    render(() => <ViewFigure mode="full" view={judges} metric="separation" order="worst_first" highlight={["j_swe2"]} onMetricChange={onMetricChange} onHighlightChange={onHighlightChange} />);
    const box = figure(judges.title);
    expect(rowNames(box)[0]).toMatch(/qwen-4-coder$/);
    expect(within(box).getByRole("button", { name: /^\S+ swe-2-medium / })).toHaveAttribute("aria-pressed", "true");
    pickMetric(box, "pairs");
    expect(onMetricChange).toHaveBeenCalledWith("pairs");
    click(within(box).getByRole("button", { name: /^\S+ gpt-5\.6-sol / }));
    expect(onHighlightChange).toHaveBeenCalledWith(["j_gpt56"]);
  });

  it("highlights the same id in every facet", () => {
    render(() => <ViewFigure mode="full" view={strips} />);
    const box = figure(strips.title);
    expect(within(box).getByText("judge: swe-2-medium")).toBeInTheDocument();
    const partials = within(box).getAllByRole("button", { name: /^partial / });
    expect(partials).toHaveLength(4);
    click(partials[0]);
    expect(partials.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "true", "true", "true"]);
    expect(partials[3]).toHaveAccessibleName("partial median 3, n 5: 5 values; 3, 2, 3, 3, 2; median 3; judge swe-2-medium");
  });

  it("drives an experiment's children with one picker and one highlight", () => {
    render(() => <ViewFigure view={experiment} mode="full" />);
    const full = screen.getByRole("article", { name: experiment.title });
    expect(within(full).getAllByRole("combobox", { name: "Metric" })).toHaveLength(1);
    click(within(within(full).getByRole("figure", { name: "Leaderboard" })).getByRole("button", { name: /^\S+ swe-2-medium / }));
    const ladderBox = within(full).getByRole("figure", { name: ladder.title });
    expect(within(ladderBox).getByRole("button", { name: /^1\.? swe-2-medium[ :]/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(within(full).getByRole("figure", { name: bump.title })).getByRole("button", { name: /^1\.? swe-2-medium[ :]/ })).toHaveAttribute("aria-pressed", "true");
    pickMetric(full, "separation");
    const legend = within(within(ladderBox).getByRole("list", { name: "Members" })).getAllByRole("button");
    expect(legend[0]).toHaveAccessibleName(/^20 claude-opus-4-8-medium 2\.2 clearly apart: rank 1–\d+ by How clearly it separates rungs/);
  });

  it("draws an agreement matrix's lower triangle, moves within it, and writes a cell's extra values", () => {
    render(() => <ViewFigure mode="full" view={agreement} />);
    const box = figure(agreement.title);
    expect(within(box).getAllByRole("button", { name: / × / })).toHaveLength(15);
    const stop = box.querySelector<HTMLElement>(".dt-heat [tabindex='0']")!;
    stop.focus();
    fireEvent.keyDown(stop, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    flush();
    expect(document.activeElement).toHaveAccessibleName("claude-sonnet-5-5-medium × claude-opus-4-8-medium: 0.82 weighted kappa");
    click(document.activeElement!);
    expect(box.querySelector(".dt-details")).toHaveTextContent("claude-sonnet-5-5-medium × claude-opus-4-8-medium: 0.82 weighted kappa; exact agreement 0.85, within one point 0.97, n 25.");
  });

  it("marks the frontier on a log axis and joins each group's points", () => {
    render(() => <ViewFigure mode="full" view={frontier} />);
    const box = figure(frontier.title);
    const onFrontier = within(box).getAllByRole("button", { name: /on the frontier/ });
    expect(onFrontier.map((mark) => mark.getAttribute("aria-label")!.split(": ")[1])).toEqual(["swe-2 low", "swe-2 medium", "gpt-5.6-mini", "gemini-4-flash"]);
    expect(within(box).getByRole("button", { name: /^cost per item 0\.052.*beaten on both axes.*opus-4-8 high$/ })).toBeInTheDocument();
    expect(box).toHaveTextContent("cost per item (USD), log scale");
    expect(box).toHaveTextContent("Better is toward the top left");
    expect(box.querySelectorAll(".dt-connect")).toHaveLength(5);
  });

  it("colors a matrix around its median and writes numbers only for the picked member", async () => {
    render(() => <ViewFigure mode="full" view={{ ...agreement, metric: { label: "weighted kappa" }, data: { ...agreement.data, scale: "data", numbers: "select" } }} />);
    const box = figure(agreement.title);
    // The lower triangle holds 15 values; their median is 0.7 (0.69 and 0.71 in the middle).
    expect(box).toHaveTextContent("Orange: lower than the typical pair (the median, 0.7), down to 0.58.");
    expect(box).toHaveTextContent("Blue: higher, up to 0.84. No color: at the median.");
    const cells = [...box.querySelectorAll(".dt-heat-cell")];
    expect(cells.every((cell) => cell.textContent === "")).toBe(true);
    expect(within(box).getByRole("columnheader", { name: "claude-opus-4-8-medium" })).toBeInTheDocument();
    // gpt-5.6-sol is the 4th member: its row (3 cells) and its column (2 cells) write their numbers.
    click(within(box).getByRole("button", { name: "gpt-5.6-sol: all values" }));
    expect(cells.filter((cell) => cell.textContent !== "").map((cell) => cell.textContent)).toEqual([".71", ".74", ".73", ".77", ".68"]);
    expect(await axeViolations()).toEqual([]);
  });

  it("draws a scatter's ranges and group lines only for the picked point", () => {
    const quiet = { ...frontier, data: { ...frontier.data, intervals: "selected" as const, connect: "selected" as const } };
    render(() => <ViewFigure mode="full" view={quiet} />);
    const box = figure(frontier.title);
    expect(box.querySelectorAll(".dt-range")).toHaveLength(0);
    expect(box.querySelectorAll(".dt-connect")).toHaveLength(0);
    click(within(box).getByRole("button", { name: /swe-2 medium$/ }));
    expect(box.querySelectorAll(".dt-range")).toHaveLength(1);
    expect(box.querySelectorAll(".dt-connect")).toHaveLength(1);
  });

  it("doesn't join points with no group", () => {
    const loose = { ...frontier, title: "Loose points", data: { ...frontier.data, connect: "group" as const, points: frontier.data.points.map(({ group: _, ...point }) => point) } };
    render(() => <ViewFigure mode="full" view={loose} />);
    expect(figure("Loose points").querySelectorAll(".dt-connect")).toHaveLength(0);
  });

  it("writes a ranking's extra values as columns with show_extra row", () => {
    const rows = ranking.data.rows.slice(0, 2).map((row, i) => ({ ...row, extra: { "seconds per item": [3.2, 6.7][i] } }));
    render(() => <ViewFigure mode="full" view={{ ...ranking, data: { rows, show_extra: "row" } }} />);
    const box = figure(ranking.title);
    expect(box.querySelector(".dt-extra-head")).toHaveTextContent("seconds per item");
    expect([...box.querySelectorAll(".dt-extra")].map((cell) => cell.textContent)).toEqual(["3.2", "6.7"]);
    expect(within(box).getAllByRole("button", { name: ROW })[0]).toHaveAccessibleName(/, seconds per item 3\.2$/);
  });

  it("gives a column of extra words a header and the whole name", () => {
    const rows = ranking.data.rows.slice(0, 2).map((row, i) => ({ ...row, extra: { "Disagrees most with": ["gemini-4-flash", "claude-sonnet-5-5-medium"][i] } }));
    render(() => <ViewFigure mode="full" view={{ ...ranking, data: { rows, show_extra: "row" } }} />);
    const box = figure(ranking.title);
    expect(box.querySelector(".dt-extra-head.dt-extra-words")).toHaveTextContent("Disagrees most with");
    expect([...box.querySelectorAll(".dt-extra")].map((cell) => cell.textContent)).toEqual(["gemini-4-flash", "claude-sonnet-5-5-medium"]);
  });

  it("says when a ranking's axis doesn't start at 0", () => {
    const fitted = { ...ranking, metric: { ...ranking.metric!, min: undefined, max: undefined } };
    render(() => <ViewFigure mode="full" view={fitted} />);
    expect(figure(ranking.title).querySelector(".dt-axis-start")).toHaveTextContent(/^Axis starts at 0\.\d+, not 0$/);
  });

  it("writes what a heatmap cell holds above the table and names compact columns", () => {
    const named = { ...agreement, metric: { label: "weighted kappa" }, data: { ...agreement.data, row_label: "judge", column_label: "judge", cell_label: "the weighted kappa of the row's and the column's judge", scale: "data" as const, numbers: "select" as const } };
    render(() => <ViewFigure mode="full" view={named} />);
    const box = figure(agreement.title);
    expect(box.querySelector("caption")).toHaveTextContent(/^Each cell: the weighted kappa of the row's and the column's judge\. Orange/);
    expect(box.querySelector(".dt-heat-corner")).toHaveTextContent(/^Columns: judge ↗\s*Rows: judge ↓$/);
    expect([...box.querySelectorAll("th.dt-heat-name")].map((th) => th.textContent)).toEqual(agreement.data.columns.slice(0, -1));
  });

  it("grays the other ladder lines beside the highlighted member and names it at its line's end", () => {
    render(() => <ViewFigure mode="full" view={{ ...ladder, highlight: [ladder.data.members[0].id] }} />);
    const box = figure(ladder.title);
    expect(box.querySelectorAll(".dt-line-group.dt-grey")).toHaveLength(ladder.data.members.length - 1);
    expect(box.querySelector(".dt-picked .dt-end-label")).toHaveTextContent(`1 ${ladder.data.members[0].label}`);
  });

  it("colors dist points by group, side by side, with a key, and draws count segments only in counts mode", async () => {
    const grouped: View = {
      ...strips,
      data: { mode: "points", stack: "across", group_label: "rung", rows: [{ id: "a", label: "A", values: [5, 5, 2, null], groups: ["top", "top", "low", "low"] }] },
    };
    render(() => <ViewFigure mode="full" view={grouped} />);
    const box = figure(strips.title);
    expect(within(box).getByRole("list", { name: "rung" })).toHaveTextContent("rung:toplow");
    expect(within(box).getByRole("button", { name: /^A median 5, n 3: 3 values \(1 not measured\); top 5, 5; low 2; median 5$/ })).toBeInTheDocument();
    const dots = [...box.querySelectorAll<SVGCircleElement>(".dt-dist-dot")];
    expect(dots.map((dot) => dot.getAttribute("cx"))).toEqual(["-2", "2", "0"]);
    expect(box.querySelectorAll(".dt-count-segment")).toHaveLength(0);
    expect(await axeViolations()).toEqual([]);
  });

  it("draws dist points larger and further apart compact, so a narrow panel still tells the groups apart", () => {
    const grouped: View = {
      ...strips,
      data: { mode: "points", stack: "across", group_label: "rung", rows: [{ id: "a", label: "A", values: [5, 5, 2], groups: ["top", "top", "low"] }] },
    };
    render(() => <ViewFigure view={grouped} />);
    const dots = [...figure(strips.title).querySelectorAll<SVGCircleElement>(".dt-dist-dot")];
    expect(dots.map((dot) => [dot.getAttribute("cx"), dot.getAttribute("r")])).toEqual([["-4.5", "4"], ["4.5", "4"], ["0", "4"]]);
  });

  it("leaves out an experiment's verdict line when it has none, and lists its other views by title", () => {
    const { verdict: _, ...data } = experiment.data;
    render(() => <ViewFigure view={{ ...experiment, data }} />);
    const compact = screen.getByRole("article", { name: experiment.title });
    expect(within(compact).queryByText("Verdict")).toBeNull();
    expect(within(compact).getByText(ladder.title)).toBeInTheDocument();
    expect(compact).not.toHaveTextContent(ladder.summary);
  });

  it("fits a log axis to the values, with ticks at 1, 2, and 5 times each power", () => {
    const axis = scaleAxis([1.5, 20.3], { scale: "log" });
    expect(axis.min).toBeCloseTo(1.5 / 10 ** 0.125);
    expect(axis.max).toBeCloseTo(20.3 * 10 ** 0.125);
    expect(axis.ticks).toEqual([2, 5, 10, 20]);
    expect(scaleAxis([3, 30], { scale: "log", min: 1 })).toMatchObject({ min: 1, ticks: [1, 2, 5, 10, 20] });
    // Over four powers, 1, 2, and 5 would be too many: each power only.
    expect(scaleAxis([0.0012, 5.2], { scale: "log" }).ticks).toEqual([0.001, 0.01, 0.1, 1]);
  });

  it("keeps a linear axis's ends with fewer ticks", () => {
    expect(scaleAxis([1, 5], {}, 3)).toEqual({ min: 1, max: 5, ticks: [2, 4], log: false });
    expect(scaleAxis([0.77, 0.94], {}, 3)).toMatchObject({ min: 0.75, max: 0.95, ticks: [0.8, 0.9] });
  });

  it("chooses a dist mode by the data unless told", () => {
    expect(distMode(counts.data)).toBe("counts");
    expect(distMode(latency.data)).toBe("raincloud");
    expect(distMode({ rows: [{ id: "a", label: "A", values: [0.5, 1.5, 2.5] }] })).toBe("points");
    expect(distMode({ rows: [{ id: "a", label: "A", values: Array.from({ length: 300 }, (_, i) => i / 7) }] })).toBe("box");
    expect(distMode({ ...counts.data, mode: "points" })).toBe("points");
  });

  it("ranks bump rows per column and says how many lines each crosses", () => {
    render(() => <ViewFigure mode="full" view={bump} />);
    const box = figure(bump.title);
    expect(within(box).getByRole("button", { name: /^1\.? swe-2-medium[ :]/ })).toHaveAccessibleName(/^1\. swe-2-medium: Rung pairs ordered right rank 1 \(0\.91\), How clearly it separates rungs rank 16 \(0\.4\); crosses \d+ lines$/);
  });

  it("gives a bump label cut with … its whole name as a tooltip", () => {
    const long = "a-judge-with-a-much-longer-name-than-fits";
    render(() => <ViewFigure mode="full" view={{ ...bump, data: { ...bump.data, rows: [{ id: "x", label: long, values: [1, 2] }, ...bump.data.rows.slice(1)] } }} />);
    const labels = [...figure(bump.title).querySelectorAll(".dt-bump-label")].filter((label) => label.textContent!.includes("…"));
    expect(labels).toHaveLength(2);
    for (const label of labels) expect(label.querySelector("title")).toHaveTextContent(long);
    // A label that fits has none.
    expect([...figure(bump.title).querySelectorAll(".dt-bump-label title")]).toHaveLength(2);
  });
});

describe("ViewFigure: one answer per question", () => {
  const question = (name: RegExp | string) => screen.getByRole("button", { name });
  /** Whether jsdom's localStorage reaches a test depends on the Node version, so a test that needs one stubs it. */
  const withStorage = () => {
    const saved = new Map<string, string>();
    const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) };
    vi.stubGlobal("localStorage", storage);
    return saved;
  };

  it("colors a ranking's mark by its tone when it has a word, and grays the rest", () => {
    render(() => <ViewFigure view={order} mode="full" />);
    const marks = [...figure(order.title).querySelectorAll<SVGPathElement>(".dt-marker path")].map((path) => path.getAttribute("fill"));
    expect(marks).toEqual(["var(--s-chart-positive)", "var(--s-chart-neutral)", "var(--s-chart-neutral)", "var(--s-chart-neutral)"]);
    expect(within(figure(order.title)).getAllByRole("button", { name: ROW })[0]).toHaveAccessibleName(/first, within noise$/);
  });

  it("draws each outcome row as a bar with its counts in words, and writes a picked row", () => {
    render(() => <ViewFigure view={outcomes} mode="full" />);
    const rows = within(figure(outcomes.title)).getAllByRole("button", { name: /pairs/ });
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveAccessibleName("claude-sonnet-5-medium 297 right order · 54 tied · 9 wrong order · of 360 pairs · the most wrong order");
    expect(rows[0]).toHaveTextContent("297 right order · 54 tied · 9 wrong order · of 360 pairs · the most wrong order");
    const parts = [...rows[0].querySelectorAll<HTMLElement>(".dt-outcome-part")];
    expect(parts.map((part) => [part.dataset.look, part.style.inlineSize])).toEqual([
      ["neutral", "82.5%"],
      ["outline", "15%"],
      ["bad", "2.5%"],
    ]);
    click(rows[0]);
    expect(figure(outcomes.title).querySelector(".dt-details")).toHaveTextContent("claude-sonnet-5-medium: 297 right order, 54 tied, 9 wrong order, of 360 pairs; the most wrong order.");
    click(within(figure(outcomes.title)).getByRole("button", { name: "Show as table" }));
    expect(within(figure(outcomes.title)).getByRole("columnheader", { name: "Total pairs" })).toBeInTheDocument();
  });

  it("lists flagged items by reason, keys short columns, and says what bold means", () => {
    render(() => <ViewFigure view={items} mode="full" />);
    const box = figure(items.title);
    expect(box.querySelectorAll(".dt-flagged")).toHaveLength(1);
    expect(box.querySelector(".dt-flagged")).toHaveTextContent("Fix: every judge scored the copied comment 1 or 2 pr61200-r1, pr61207-r1");
    expect(box.querySelector(".dt-items-key")).toHaveTextContent("Columns: 1 claude-sonnet-5-medium · 2 claude-fable-5-2-medium");
    expect(within(box).getByRole("columnheader", { name: "claude-sonnet-5-medium" })).toHaveTextContent("1");
    const first = within(box).getAllByRole("row")[1];
    expect(first).toHaveTextContent("pr61235-r1 partial5 (bold)333");
    expect(first.querySelector(".dt-emphasis")).toHaveTextContent("5");
    expect(within(box).getAllByRole("row")[4]).toHaveTextContent("—");
    expect(box).toHaveTextContent("Bold: the score 1.5 or more from the judges' median.");
  });

  it("numbers a matrix's rows and columns and writes each cell's count", () => {
    render(() => <ViewFigure view={agreementCounts} mode="full" />);
    const box = figure(agreementCounts.title);
    expect(within(box).getAllByRole("columnheader").slice(1).map((head) => head.textContent)).toEqual(["1", "2", "3"]);
    expect(within(box).getByRole("button", { name: "2 claude-fable-5-2-medium: all values" })).toHaveTextContent("2 claude-fable-5-2-medium");
    const cell = within(box).getByRole("button", { name: /^claude-fable-5-2-high × claude-fable-5-2-medium/ });
    expect(cell).toHaveTextContent("196");
    expect(cell).toHaveAccessibleName("claude-fable-5-2-high × claude-fable-5-2-medium: 0.98 share within 0.5 (196)");
  });

  it("folds a section to its question and answer, and keeps the reader's choice under the app's key", async () => {
    const saved = withStorage();
    const view = { ...section, data: { ...section.data, id: "fold-test" } };
    render(() => <ViewFigure view={view} remember="test.exp-1" />);
    const fold = question(/^Which judge puts your drafts in the right order\?/);
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(fold).toHaveAccessibleDescription(section.summary);
    expect(screen.getByText(section.data.terms![0].words, { exact: false })).toBeVisible();
    // The chart draws inside with the section as its caption: a quiet title, the summary read only.
    const chart = figure(order.title);
    expect(chart.querySelector(".dt-title")).toHaveClass("dt-title-quiet");
    expect(chart.querySelector(".dt-summary")).toHaveClass("dt-sr-only");
    expect(within(chart).queryByRole("button", { name: "Maximize" })).toBeNull();
    expect(screen.getByText("How to read this").closest("details")).not.toHaveAttribute("open");
    expect(await axeViolations()).toEqual([]);
    click(fold);
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById(fold.getAttribute("aria-controls")!)).not.toBeVisible();
    expect(saved.get("test.exp-1.fold-test")).toBe("0");
    vi.unstubAllGlobals();
  });

  it("opens a first_visit section only the first time its key is seen", () => {
    const saved = withStorage();
    const first = render(() => <ViewFigure view={tested} remember="test.exp-2" />);
    expect(within(first).getByRole("button", { name: /^What we tested/ })).toHaveAttribute("aria-expanded", "true");
    const later = render(() => <ViewFigure view={tested} remember="test.exp-2" />);
    expect(within(later).getByRole("button", { name: /^What we tested/ })).toHaveAttribute("aria-expanded", "false");
    // Another experiment's key opens again.
    const other = render(() => <ViewFigure view={tested} remember="test.exp-3" />);
    expect(within(other).getByRole("button", { name: /^What we tested/ })).toHaveAttribute("aria-expanded", "true");
    expect(saved.get("test.exp-2.tested")).toBe("0");
    vi.unstubAllGlobals();
  });

  it("opens a first_visit section once per page load where storage throws", () => {
    // As on a page sandboxed to an opaque origin.
    const denied = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: denied, setItem: denied });
    const first = render(() => <ViewFigure view={tested} remember="test.exp-4" />);
    expect(within(first).getByRole("button", { name: /^What we tested/ })).toHaveAttribute("aria-expanded", "true");
    const later = render(() => <ViewFigure view={tested} remember="test.exp-4" />);
    expect(within(later).getByRole("button", { name: /^What we tested/ })).toHaveAttribute("aria-expanded", "false");
    // A choice the reader made lasts while the page is open.
    click(within(later).getByRole("button", { name: /^What we tested/ }));
    const again = render(() => <ViewFigure view={tested} remember="test.exp-4" />);
    expect(within(again).getByRole("button", { name: /^What we tested/ })).toHaveAttribute("aria-expanded", "true");
    vi.unstubAllGlobals();
  });

  it("draws an experiment's sections in place even compact, with the verdict as its title", async () => {
    render(() => <ViewFigure view={answers} remember="test.exp-5" />);
    const article = screen.getByRole("article", { name: answers.title });
    const folds = within(article).getAllByRole("button", { expanded: true });
    expect(folds.map((fold) => fold.querySelector(".dt-question")!.textContent)).toEqual([
      "What we tested",
      "Which judge puts your drafts in the right order?",
      "How does each judge get pairs tied or in the wrong order?",
      "Do the judges agree with each other?",
      "Which items should you read?",
    ]);
    expect(within(article).queryByText(/more views?/)).toBeNull();
    expect(within(article).getAllByRole("button", { name: "Maximize" })).toHaveLength(1);
    expect(await axeViolations()).toEqual([]);
  });
});

describe("ViewFigure compact", () => {
  it("shows the first 5 rows, says how many more, and leaves the secondary captions to the larger view", async () => {
    render(() => <ViewFigure view={ranking} />);
    const box = figure(ranking.title);
    expect(within(box).getAllByRole("button", { name: ROW })).toHaveLength(5);
    expect(box).toHaveTextContent("And 15 more; Maximize shows every one.");
    expect(box.querySelector(".dt-metric")).toBeNull();
    expect(box.querySelector(".dt-note")).toBeNull();
    // Maximize opens the dialog, which draws every row and the note.
    click(within(box).getByRole("button", { name: "Maximize" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("button", { name: ROW })).toHaveLength(20);
    expect(dialog.querySelector(".dt-note")).toHaveTextContent(ranking.note!);
  });

  it("keeps a highlighted row past the first 5", () => {
    const last = ranking.data.rows.find((row) => row.label === "claude-opus-4-8-medium")!;
    render(() => <ViewFigure view={ranking} highlight={[last.id]} />);
    const rows = within(figure(ranking.title)).getAllByRole("button", { name: ROW });
    expect(rows).toHaveLength(6);
    expect(rows[5]).toHaveAttribute("aria-pressed", "true");
    expect(figure(ranking.title)).toHaveTextContent("And 14 more");
  });

  it("leaves the range columns out of a compact table", () => {
    render(() => <ViewFigure view={intervals} />);
    const box = figure(intervals.title);
    click(within(box).getByRole("button", { name: "Show as table" }));
    expect(within(box).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Name", "closeness difference (points)"]);
  });

  it("lists a ladder's first 5 members and draws every line", () => {
    render(() => <ViewFigure view={ladder} />);
    const box = figure(ladder.title);
    expect(within(within(box).getByRole("list", { name: "Members" })).getAllByRole("button")).toHaveLength(5);
    expect(box.querySelectorAll(".dt-line-group")).toHaveLength(ladder.data.members.length);
  });

  it("draws a scatter's ranges and group lines only for the picked point, and ranks its table by y", () => {
    render(() => <ViewFigure view={frontier} />);
    const box = figure(frontier.title);
    expect(box.querySelectorAll(".dt-connect")).toHaveLength(0);
    click(within(box).getByRole("button", { name: "Show as table" }));
    const heads = within(box).getAllByRole("columnheader").map((th) => th.textContent);
    expect(heads.slice(0, 4)).toEqual(["Rank", "Point", "rung pairs ordered right", "cost per item (USD), log scale"]);
    expect(within(box).getAllByRole("row")[1]).toHaveTextContent(/^1swe-2 medium0\.91/);
  });

  it("shows an experiment's verdict alone, without the question", () => {
    render(() => <ViewFigure view={experiment} />);
    const article = screen.getByRole("article", { name: experiment.title });
    expect(article).toHaveTextContent(experiment.data.verdict!);
    expect(article).not.toHaveTextContent(experiment.data.question);
  });

  it("draws a full figure compact while it is narrower than 560 pixels", async () => {
    let figureWidth = 420;
    const original = globalThis.ResizeObserver;
    const width = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
    globalThis.ResizeObserver = class {
      constructor(private callback: () => void) {}
      observe() {
        this.callback();
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => figureWidth });
    try {
      // A figure in a hidden tab measures 0 wide and keeps drawing full.
      figureWidth = 0;
      render(() => <ViewFigure view={intervals} mode="full" />);
      flush();
      expect(figure(intervals.title)).toHaveAttribute("data-mode", "full");
      figureWidth = 420;
      render(() => <ViewFigure view={ranking} mode="full" />);
      flush();
      const box = figure(ranking.title);
      expect(box).toHaveAttribute("data-mode", "compact");
      expect(within(box).getAllByRole("button", { name: ROW })).toHaveLength(5);
      // The dialog Maximize opens draws full however narrow it is.
      click(within(box).getByRole("button", { name: "Maximize" }));
      expect(within(await screen.findByRole("dialog")).getAllByRole("button", { name: ROW })).toHaveLength(20);
    } finally {
      globalThis.ResizeObserver = original;
      Object.defineProperty(Element.prototype, "clientWidth", width);
    }
  });
});

describe("ViewBlock", () => {
  it("says Drawing chart… while a block streams, and shows the problems and the JSON once it has closed", () => {
    render(() => <ViewBlock source='{"ditto_view": 1, "kind": "pie", "title": "Ties", "summary": "Many."' streaming />);
    expect(screen.getByRole("status")).toHaveTextContent("Drawing chart…");
  });

  it("shows a failed view's summary, its problems, and its raw JSON", async () => {
    const source = '{ "ditto_view": 1, "kind": "pie", "title": "Ties", "summary": "opus-4-8 ties most.", "data": {} }';
    render(() => <ViewBlock source={source} />);
    const group = screen.getByRole("group", { name: "Chart that could not be drawn: Ties" });
    expect(group).toHaveTextContent("opus-4-8 ties most.");
    expect(group).toHaveTextContent("Can't draw this chart: 1 problem.");
    expect(group).toHaveTextContent('/kind "kind" must be one of');
    expect(within(group).getByLabelText("The view's JSON")).toHaveTextContent(source);
    expect(await axeViolations()).toEqual([]);
  });

  it("leaves out the raw JSON of a view over 1 MB", () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => ({ id: `r${i}`, label: `a judge with a long name number ${i}`, value: i }));
    render(() => <ViewBlock source={JSON.stringify({ ...ranking, data: { rows } })} />);
    const group = screen.getByRole("group", { name: `Chart that could not be drawn: ${ranking.title}` });
    expect(group).toHaveTextContent(ranking.summary);
    expect(group).toHaveTextContent("the limit is 1 MB");
    expect(within(group).queryByLabelText("The view's JSON")).toBeNull();
  });

  it("draws ditto-view fences through Markdown's fences", () => {
    render(() => <Markdown content={REPLY} fences={{ "ditto-view": (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />);
    expect(screen.getByRole("figure", { name: "Top 5 judges by rung pairs ordered right" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Chart that could not be drawn: Share of ties" })).toBeInTheDocument();
  });

  it("passes a fence still streaming as not closed", () => {
    render(() => <Markdown content={'Here:\n\n```ditto-view\n{"ditto_view": 1,'} fences={{ "ditto-view": (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Drawing chart…");
  });
});
