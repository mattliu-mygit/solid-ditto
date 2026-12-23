// The view format: the JSON an app or an agent writes to describe one chart, its TypeScript types,
// and validateView, which checks untrusted JSON against them. Plain TypeScript with no Solid import,
// so Node tools and tests can call it. guide.ts (AGENT_GUIDE) describes the format.

/** A word's color: good is green, bad red, warn orange, neutral gray. The word is always written. */
export type Tone = "good" | "bad" | "warn" | "neutral";

/** Which way is better: higher, lower, or closest to the metric's `target`. */
export type Better = "higher" | "lower" | "target";

/** What the numbers are. */
export interface Metric {
  label: string;
  unit?: string;
  /** Which way is better; ranking sorts best first by it. "target" needs `target` and sorts by the distance from it. */
  better?: Better;
  /** The best value, for better "target", such as 0 for a bias. */
  target?: number;
  /** The axis's ends, when the scale has natural ones, such as 1 to 5. */
  min?: number;
  max?: number;
  /** Digits after the point; by default up to 2, without trailing zeros. */
  decimals?: number;
  /** "log" draws the axis on a log scale; every value must then be above 0. */
  scale?: "linear" | "log";
  /** What the ranges (lo, hi) are, written under the chart: "95% range from resampling the 5 items". */
  interval?: { level: number; method: string };
}

/** One of several metrics a view carries; the reader picks which one the chart shows. */
export interface MetricDef extends Metric {
  id: string;
  /** Replaces the view's summary while this metric is picked. */
  summary?: string;
}

/**
 * A row's value for one metric. The app computes everything: the range, the count, the rank range
 * (such as [1, 4] when the intervals can't separate four rows), and the tone.
 */
export interface MetricValue {
  /** null is "not measured": it shows "—" and sorts last. */
  value: number | null;
  lo?: number;
  hi?: number;
  n?: number;
  /** A count beside the value, such as "41/45". */
  count?: string;
  /** The best and worst rank the row could have, shown as "1–4" instead of a single rank. */
  rank_range?: [number, number];
  tone?: Tone;
  words?: string;
}

/** A number, null (not measured), or a value with its range, count, rank range, and tone. */
export type MetricCell = number | null | MetricValue;

/** Which end of a sorted list shows first. Rank 1 is always the best. */
export type Order = "best_first" | "worst_first";

interface Envelope<K extends string, D> {
  /** The format version, 2 (1 is still read). Required at the top level; child views of an experiment may leave it out. */
  ditto_view?: 1 | 2;
  kind: K;
  /** Up to 200 characters. */
  title: string;
  /** The finding in one sentence, up to 1,000 characters, shown above the chart. */
  summary: string;
  metric?: Metric;
  /**
   * Several metrics the reader picks between, on ranking, intervals, ladder (it sorts the members),
   * and experiment. Inside an experiment that lists metrics, a child may give their ids instead.
   */
  metrics?: MetricDef[] | string[];
  /** The metric shown first; by default the first one. */
  metric_default?: string;
  /** Ids drawn highlighted at first, the others muted. */
  highlight?: string[];
  /** Method and caveats, under the chart. */
  note?: string;
  data: D;
}

/** A ranking or intervals row. `ref` is opaque: it only reaches the app's onPick. */
export interface ValueRow {
  id: string;
  label: string;
  /** The value, with `metric`; a view with `metrics` gives `by_metric` instead. */
  value?: number;
  /** The value per metric id, with `metrics`. */
  by_metric?: Record<string, MetricCell>;
  lo?: number;
  hi?: number;
  /** How many samples the value is from. */
  n?: number;
  /** A count beside the value, such as "41/45". */
  count?: string;
  /** The best and worst rank the row could have, from the app: shown as "1–4". */
  rank_range?: [number, number];
  tone?: Tone;
  /** Written beside the mark, in the tone's color; replaces the tone's default word. */
  words?: string;
  /** Rows of a group share a color and a marker shape. */
  group?: string;
  /** Rows with a facet draw in small multiples, one panel per facet, on a shared axis. */
  facet?: string;
  ref?: string;
  /** Up to 3 secondary values, such as cost, shown in the details and the table. */
  extra?: Record<string, number | string | null>;
}

interface RowsData {
  rows: ValueRow[];
  /** What the facets are, such as "family". */
  facet_label?: string;
  /** Where rows' `extra` values show: "details" (default: the details and the table) or "row" (also as columns beside the value, such as time per item). */
  show_extra?: "details" | "row";
}

export type RankingView = Envelope<"ranking", RowsData>;
export type IntervalsView = Envelope<"intervals", RowsData & { reference?: { value: number; label: string } }>;

export interface LadderMember {
  id: string;
  label: string;
  /** The member's value per rung; null for not measured. */
  values: Record<string, number | null>;
  /** The member's score on the view's metric, such as its share of rung pairs in order. */
  value?: number;
  /** The member's score per metric id, with `metrics`; the members sort by the picked one. */
  by_metric?: Record<string, MetricCell>;
  /** Per-item values per rung, shown in the details. */
  items?: Record<string, Record<string, number | null>>;
  tone?: Tone;
  words?: string;
  ref?: string;
}

export type LadderView = Envelope<
  "ladder",
  {
    /** The known order, best first; a nested array is a tie. */
    order: (string | string[])[];
    members: LadderMember[];
    /** What a member's `value` is, such as "pairs in order". */
    value_label?: string;
  }
>;

export type HeatCell =
  | number
  | null
  | {
      value: number | null;
      tone?: Tone;
      words?: string;
      /** How many samples the cell is from, such as the items two judges both scored. */
      n?: number;
      /** A count written in the cell in place of its value, such as "33" or "33/40"; the value still colors the cell. */
      count?: string;
      /** Up to 3 more values, written in the cell's details, such as "exact agreement". */
      extra?: Record<string, number | string | null>;
    };

export type HeatmapView = Envelope<
  "heatmap",
  {
    /** What the rows and columns are, such as "Judge" and "Rung". */
    row_label?: string;
    column_label?: string;
    /** What one cell holds, written above the table as "Each cell: …", such as "share of items the row's and the column's judge scored within 0.5". */
    cell_label?: string;
    /**
     * "matrix": a symmetric matrix, such as agreement between judges: the rows are the columns,
     * only the lower triangle draws, the diagonal is blank, and the colors run from metric.min to
     * metric.max (both required). Default "grid".
     */
    mode?: "grid" | "matrix";
    /** The same as mode "matrix". */
    symmetric?: boolean;
    /**
     * How cells are colored. "metric" (default): from metric.min to metric.max (required in a
     * matrix), else the cells' own range. "data": around the cells' median, lower cells toward one
     * color and higher toward another, each side to its own extreme, so a narrow spread such as
     * 0.92 to 1.0 shows which pairs stand out; the legend gives the median and the extremes.
     */
    scale?: "metric" | "data";
    /**
     * Which cells write their number. "all" (default); "select": only the picked row's (in a
     * matrix, the picked member's row and column), with small square cells under turned column names
     * so many columns fit.
     */
    numbers?: "all" | "select";
    /**
     * Numbers each row ("1 claude-opus-5-5-high") and heads the columns with those numbers, so a
     * matrix of long names fits a side panel. Default false.
     */
    numbered?: boolean;
    rows: string[];
    columns: string[];
    /** One array per row, one cell per column; null is "not measured". */
    cells: HeatCell[][];
  }
>;

/** [x, y] or [x, y, lo, hi]; x is a number, or an ISO time when the x axis is time. */
export type SeriesPoint = [number | string, number] | [number | string, number, number, number];

export interface SeriesLine {
  id: string;
  label: string;
  points: SeriesPoint[];
  ref?: string;
}

export type SeriesView = Envelope<
  "series",
  {
    /**
     * The x axis. A time axis labels its ticks and points in the reader's time zone, or with
     * `time_zone: "utc"` in UTC, for times that must read the same everywhere.
     */
    x: { label: string; kind?: "index" | "number" | "time"; time_zone?: "local" | "utc" };
    lines: SeriesLine[];
    /** Adds a dashed step line per line: the best value so far, by metric.better (higher by default). */
    derive?: "best_so_far";
  }
>;

export interface ScatterPoint {
  id: string;
  x: number;
  y: number;
  label?: string;
  group?: string;
  /** How many answers the point stands for; identical points add up. */
  count?: number;
  /** Ranges around x and y, drawn as whiskers. */
  x_lo?: number;
  x_hi?: number;
  y_lo?: number;
  y_hi?: number;
  facet?: string;
  ref?: string;
}

export interface Axis {
  label: string;
  unit?: string;
  min?: number;
  max?: number;
  /** "log" needs every value above 0. */
  scale?: "linear" | "log";
  /** Which way is better on this axis; the frontier needs it on both. */
  better?: "higher" | "lower";
}

export type ScatterView = Envelope<
  "scatter",
  {
    x: Axis;
    y: Axis;
    points: ScatterPoint[];
    /** Draws the line where x equals y: on it the two agree. */
    diagonal?: boolean;
    /** Draws the Pareto frontier, the points no other point beats on both axes, by x.better and y.better. */
    frontier?: boolean;
    /** Which points get a name: auto (frontier points with the frontier, else all up to 12 points), all, frontier, none. Highlighted points always do. */
    labels?: "auto" | "all" | "frontier" | "none";
    /** "group" joins each group's points with a line, in the order the points are given; "selected" joins only the picked point's group. */
    connect?: "group" | "selected";
    /** Which points draw their ranges (x_lo … y_hi): "all" (default) or "selected" (the picked point's only). The table and details always give them. */
    intervals?: "all" | "selected";
    facet_label?: string;
  }
>;

export type TableCell = string | number | null | { value: string | number | null; tone?: Tone; words?: string };

export interface TableColumn {
  label: string;
  unit?: string;
  decimals?: number;
}

export type TableView = Envelope<"table", { columns: TableColumn[]; rows: TableCell[][] }>;

/** One member's raw values, such as a judge's score per item on one rung. */
export interface DistRow {
  id: string;
  label: string;
  /** null is "not measured" and is left out. */
  values: (number | null)[];
  /** Each value's group, such as the rung an item's score is for, one per value; points mode colors each dot by it, with a key. */
  groups?: string[];
  facet?: string;
  tone?: Tone;
  words?: string;
  ref?: string;
}

export type DistMode = "auto" | "points" | "counts" | "box" | "raincloud";

export type DistView = Envelope<
  "dist",
  {
    /**
     * auto (default): counts for discrete scores (with `levels`, or whole numbers with at most 10
     * distinct values), points under 20 values per row, raincloud up to 200, box above.
     */
    mode?: DistMode;
    /** The discrete scores, in order, such as [1, 2, 3, 4, 5]; every value must be one of them. */
    levels?: number[];
    facet_label?: string;
    /** What the rows' `groups` are, such as "rung"; names the key. */
    group_label?: string;
    /** How points mode stacks equal values: "up" (default), or "across", side by side in group order, so each row stays one dot tall. */
    stack?: "up" | "across";
    rows: DistRow[];
  }
>;

export interface BumpRow {
  id: string;
  label: string;
  /** One value per column; null is "not measured". */
  values: (number | null)[];
  tone?: Tone;
  words?: string;
  ref?: string;
}

export type BumpView = Envelope<
  "bump",
  {
    /** The ordered columns, such as two metrics or a series of hill climbs; two make a slope chart. */
    columns: string[];
    /** rank (default): y is each row's rank in the column; value: y is the value itself. */
    show?: "rank" | "value";
    /** Which way is better per column; ranks count from the best. Default higher. */
    better?: ("higher" | "lower")[];
    rows: BumpRow[];
  }
>;

/** One outcome a row's things can have, such as "right order", in the order the bar draws them. */
export interface Outcome {
  id: string;
  label: string;
  /** Colors the outcome's part of each bar and the swatch beside its word; without one the part is gray. */
  tone?: Tone;
}

export interface OutcomeRow {
  id: string;
  label: string;
  /** How many of the row's things had each outcome, by outcome id; a missing outcome is 0. */
  counts: Record<string, number>;
  /** Written after the counts in the tone's color, such as "the most wrong order". */
  tone?: Tone;
  words?: string;
  ref?: string;
}

export type OutcomesView = Envelope<
  "outcomes",
  {
    /** 2 to 6 outcomes, in the order they fill each bar from the left. */
    outcomes: Outcome[];
    /** What is counted, plural, such as "pairs": "34 right order · 5 tied · 1 wrong order, of 40 pairs". */
    unit?: string;
    rows: OutcomeRow[];
  }
>;

/** A column of an items view, such as one judge. */
export interface ItemColumn {
  id: string;
  label: string;
  /** A short heading, such as "1", for a narrow panel; the key above the table pairs it with the label. */
  short?: string;
}

/** One item to read and each column's value for it. */
export interface ItemRow {
  id: string;
  label: string;
  /** Written after the label, such as which draft of the item: "pr61235-r1 verbatim". */
  detail?: string;
  /** The value per column id; null or missing is "not measured". */
  values: Record<string, number | null>;
  /** Column ids whose value is drawn bold, such as the score far from the others; see emphasis_label. */
  emphasis?: string[];
  ref?: string;
}

/** An item flagged for a reason, such as one whose best draft every judge scored low. */
export interface FlaggedItem {
  id: string;
  label: string;
  /** Why, in a few words, such as "Fix: every judge scored the copied comment 1 or 2". Items with the same reason are listed together. */
  reason: string;
  /** warn (default) or another tone, for the swatch beside the reason. */
  tone?: Tone;
}

export type ItemsView = Envelope<
  "items",
  {
    /** What a row is, heading the first column, such as "Split draft". */
    row_label?: string;
    columns: ItemColumn[];
    rows: ItemRow[];
    /** What a bold value means, such as "far from the other judges' scores"; required when a row has emphasis. */
    emphasis_label?: string;
    flagged?: FlaggedItem[];
    /** How many more rows there are past these, left out by the app, such as the rest of the split drafts. */
    more?: number;
  }
>;

/** A term and its meaning in one line ("pair — two drafts of one item"), or a line of text without a term. */
export interface Line {
  term?: string;
  words: string;
}

/**
 * A question that folds to its one-line answer: the title is the question and the summary the
 * answer. Open, it shows its terms, its views, and a closed "How to read this" with the rest.
 */
export type SectionView = Envelope<
  "section",
  {
    /** Names the section's open state, which the figure remembers under the app's key; unique among an experiment's sections. */
    id: string;
    /** open (default), closed, or first_visit: open the first time the app's key is seen, closed on later visits. */
    open?: "open" | "closed" | "first_visit";
    /** One line each, before the views: terms the answer needs, each with an example from the data. */
    terms?: Line[];
    /** The charts, which draw inside the section. */
    views?: ChartView[];
    /** Lines in a closed "How to read this" fold under the views. */
    how_to_read?: Line[];
  }
>;

/** Any view an experiment can hold. */
export type ChartView = RankingView | IntervalsView | LadderView | HeatmapView | SeriesView | ScatterView | TableView | DistView | BumpView | OutcomesView | ItemsView;

export type ExperimentView = Envelope<
  "experiment",
  {
    /** The question the experiment asks. */
    question: string;
    /** What is compared, and by which metric, such as "20 judge models, by rung pairs ordered right". */
    compared: string;
    /**
     * The answer in a sentence, such as "swe-2-medium leads gpt-5.6-sol by 0.02, within noise".
     * Leave it out when the leaderboard's title already gives the answer.
     */
    verdict?: string;
    leaderboard?: RankingView;
    /** Other views; sections among them draw in place in both modes, each folded to its answer as the reader left it. */
    views?: (ChartView | SectionView)[];
  }
>;

export type View = ChartView | SectionView | ExperimentView;
export type ViewKind = View["kind"];

/** The language of a Markdown code fence that holds a view, as in a chat reply:
 * `fences={{ [VIEW_FENCE]: (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }}`. */
export const VIEW_FENCE = "ditto-view";

export const VIEW_KINDS: readonly ViewKind[] = ["ranking", "intervals", "ladder", "heatmap", "series", "scatter", "table", "dist", "bump", "outcomes", "items", "section", "experiment"];

/** The format version this library writes; it also reads 1. */
export const VIEW_VERSION = 2;

/** The kinds that take `metrics`. */
export const METRIC_KINDS: readonly ViewKind[] = ["ranking", "intervals", "ladder", "experiment"];

/** A view's JSON may be at most 1 MB. */
export const MAX_VIEW_BYTES = 1_048_576;
export const MAX_TITLE = 200;
export const MAX_SUMMARY = 1_000;

export type ProblemCode =
  | "not_json"
  | "too_large"
  | "not_object"
  | "unknown_version"
  | "unknown_kind"
  | "missing"
  | "unknown_field"
  | "wrong_type"
  | "not_finite"
  | "bad_value"
  | "too_long"
  | "duplicate_id"
  | "bad_shape"
  | "bad_range"
  | "bad_time";

/** One thing wrong with a view: a code, a JSON Pointer to the field, and a sentence. */
export interface Problem {
  code: ProblemCode;
  path: string;
  message: string;
}

export type ValidateResult =
  | { ok: true; view: View }
  /** title and summary are there when the JSON had them as strings, so a page can still show them. */
  | { ok: false; problems: Problem[]; title?: string; summary?: string };

// ---- The checker: a small combinator per JSON shape. Each adds problems and never throws. ----

type Check = (value: unknown, path: string, problems: Problem[]) => void;

const TONES = ["good", "bad", "warn", "neutral"];

const typeName = (value: unknown) => (value === null ? "null" : Array.isArray(value) ? "an array" : typeof value === "object" ? "an object" : `a ${typeof value}`);

const wrong = (problems: Problem[], path: string, wanted: string, value: unknown) =>
  problems.push({ code: "wrong_type", path, message: `Expected ${wanted}, got ${typeName(value)}.` });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const str =
  (max?: number): Check =>
  (value, path, problems) => {
    if (typeof value !== "string") return wrong(problems, path, "a string", value);
    if (max !== undefined && value.length > max) problems.push({ code: "too_long", path, message: `At most ${max} characters; this has ${value.length}.` });
  };

const num: Check = (value, path, problems) => {
  if (typeof value !== "number") return wrong(problems, path, "a number", value);
  if (!Number.isFinite(value)) problems.push({ code: "not_finite", path, message: "Numbers must be finite." });
};

const nullable =
  (check: Check): Check =>
  (value, path, problems) =>
    value === null ? undefined : check(value, path, problems);

const oneOf =
  (choices: readonly (string | number | boolean)[]): Check =>
  (value, path, problems) => {
    if (!choices.includes(value as string)) problems.push({ code: "bad_value", path, message: `Expected one of ${choices.map((c) => JSON.stringify(c)).join(", ")}, got ${JSON.stringify(value)}.` });
  };

const arr =
  (item: Check): Check =>
  (value, path, problems) => {
    if (!Array.isArray(value)) return wrong(problems, path, "an array", value);
    value.forEach((entry, index) => item(entry, `${path}/${index}`, problems));
  };

/**
 * Names every JavaScript object already has, such as "constructor", "toString", and "__proto__".
 * The charts look agent-written names up in plain objects (`row.by_metric[id]`, `member.values[rung]`,
 * `row.extra[key]`), where such a name finds the built-in instead of the view's value, so ids,
 * names, and keys may not be one of them.
 */
const BUILTIN_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype));

const builtin = (problems: Problem[], path: string, name: string, lead: string) => {
  if (BUILTIN_NAMES.has(name))
    problems.push({ code: "bad_value", path, message: `${lead}: every JavaScript object already has a "${name}", so the chart would read the wrong thing. Use another name.` });
};

/** A string the charts may look up by: an id, a metric id, a rung, a column, a group, a facet. */
const key =
  (field: string): Check =>
  (value, path, problems) => {
    if (typeof value !== "string") return wrong(problems, path, "a string", value);
    builtin(problems, path, value, `"${field}" can't be "${value}"`);
  };

/** An object keyed by the view's own names: `field` names it in problems. */
const record =
  (field: string, item: Check): Check =>
  (value, path, problems) => {
    if (!isObject(value)) return wrong(problems, path, "an object", value);
    for (const [name, entry] of Object.entries(value)) {
      const at = `${path}/${pointer(name)}`;
      builtin(problems, at, name, `"${field}" can't have the key "${name}"`);
      item(entry, at, problems);
    }
  };

/** An object with these fields; a field name ending in "?" is optional. Unknown fields are problems. */
const obj =
  (fields: Record<string, Check>): Check =>
  (value, path, problems) => {
    if (!isObject(value)) return wrong(problems, path, "an object", value);
    const known = new Map(Object.entries(fields).map(([name, check]) => [name.replace(/\?$/, ""), { check, optional: name.endsWith("?") }]));
    for (const [name, { check, optional }] of known) {
      if (value[name] === undefined) {
        if (!optional) problems.push({ code: "missing", path: `${path}/${name}`, message: `"${name}" is required.` });
      } else check(value[name], `${path}/${name}`, problems);
    }
    for (const name of Object.keys(value)) {
      if (!known.has(name)) problems.push({ code: "unknown_field", path: `${path}/${pointer(name)}`, message: `Unknown field "${name}"; allowed: ${[...known.keys()].join(", ")}.` });
    }
  };

const pointer = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");

const decimals = oneOf([0, 1, 2, 3, 4, 5, 6]);
const metricFields = {
  label: str(),
  "unit?": str(),
  "better?": oneOf(["higher", "lower", "target"]),
  "target?": num,
  "min?": num,
  "max?": num,
  "decimals?": decimals,
  "scale?": oneOf(["linear", "log"]),
  "interval?": obj({ level: num, method: str() }),
};
const metric = obj(metricFields);
const metricDef = obj({ id: key("id"), ...metricFields, "summary?": str(MAX_SUMMARY) });

/** A list of metric definitions, or (inside an experiment) of metric ids. */
const metricList: Check = (value, path, problems) => (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string") ? arr(key("metrics"))(value, path, problems) : arr(metricDef)(value, path, problems));

const rankRange: Check = (value, path, problems) => {
  if (!Array.isArray(value) || value.length !== 2) return wrong(problems, path, "a rank range [best, worst]", value);
  value.forEach((v, i) => num(v, `${path}/${i}`, problems));
};

const extra: Check = (value, path, problems) => {
  record("extra", nullable((v, p, ps) => (typeof v === "string" ? undefined : num(v, p, ps))))(value, path, problems);
  if (isObject(value) && Object.keys(value).length > 3) problems.push({ code: "bad_shape", path, message: "At most 3 extra values." });
};

const metricCell: Check = (value, path, problems) => {
  if (value === null) return;
  if (isObject(value))
    return obj({ value: nullable(num), "lo?": num, "hi?": num, "n?": num, "count?": str(), "rank_range?": rankRange, "tone?": oneOf(TONES), "words?": str() })(value, path, problems);
  num(value, path, problems);
};

/** A ranking or intervals row: "value" with one metric, "by_metric" with `metrics`. */
const valueRow = (multi: boolean) =>
  obj({
    id: key("id"),
    label: str(),
    [multi ? "value?" : "value"]: num,
    [multi ? "by_metric" : "by_metric?"]: record("by_metric", metricCell),
    "lo?": num,
    "hi?": num,
    "n?": num,
    "count?": str(),
    "rank_range?": rankRange,
    "tone?": oneOf(TONES),
    "words?": str(),
    "group?": key("group"),
    "facet?": key("facet"),
    "ref?": str(),
    "extra?": extra,
  });

const heatCell: Check = (value, path, problems) => {
  if (value === null) return;
  if (isObject(value)) return obj({ value: nullable(num), "tone?": oneOf(TONES), "words?": str(), "n?": num, "count?": str(), "extra?": extra })(value, path, problems);
  num(value, path, problems);
};

const tableCell: Check = (value, path, problems) => {
  const plain: Check = (v, p, ps) => (typeof v === "string" || v === null ? undefined : num(v, p, ps));
  if (isObject(value)) return obj({ value: plain, "tone?": oneOf(TONES), "words?": str() })(value, path, problems);
  plain(value, path, problems);
};

const seriesPoint: Check = (value, path, problems) => {
  if (!Array.isArray(value)) return wrong(problems, path, "a point [x, y] or [x, y, lo, hi]", value);
  if (value.length !== 2 && value.length !== 4) return void problems.push({ code: "bad_shape", path, message: `A point is [x, y] or [x, y, lo, hi]; this has ${value.length} numbers.` });
  if (typeof value[0] !== "string") num(value[0], `${path}/0`, problems);
  value.slice(1).forEach((v, i) => num(v, `${path}/${i + 1}`, problems));
};

const axis = obj({ label: str(), "unit?": str(), "min?": num, "max?": num, "scale?": oneOf(["linear", "log"]), "better?": oneOf(["higher", "lower"]) });

const envelope = (data: Check, top: boolean) =>
  obj({
    [top ? "ditto_view" : "ditto_view?"]: oneOf([1, 2]),
    kind: str(),
    title: str(MAX_TITLE),
    summary: str(MAX_SUMMARY),
    "metric?": metric,
    "metrics?": metricList,
    "metric_default?": key("metric_default"),
    "highlight?": arr(key("highlight")),
    "note?": str(),
    data,
  });

/** A count: a whole number, 0 or more. */
const count: Check = (value, path, problems) => {
  num(value, path, problems);
  if (typeof value === "number" && Number.isFinite(value) && (value < 0 || !Number.isInteger(value))) problems.push({ code: "bad_value", path, message: `A count is a whole number, 0 or more; got ${value}.` });
};

const line = obj({ "term?": str(), words: str() });

/** Each kind's data; `multi` is whether the view has `metrics`, which makes rows give "by_metric". */
const DATA: Record<Exclude<ViewKind, "experiment" | "section">, (multi: boolean) => Check> = {
  ranking: (multi) => obj({ rows: arr(valueRow(multi)), "facet_label?": str(), "show_extra?": oneOf(["details", "row"]) }),
  intervals: (multi) => obj({ "reference?": obj({ value: num, label: str() }), rows: arr(valueRow(multi)), "facet_label?": str(), "show_extra?": oneOf(["details", "row"]) }),
  ladder: (multi) =>
    obj({
      order: arr((value, path, problems) => (Array.isArray(value) ? arr(key("order"))(value, path, problems) : key("order")(value, path, problems))),
      members: arr(
        obj({ id: key("id"), label: str(), values: record("values", nullable(num)), "value?": num, [multi ? "by_metric" : "by_metric?"]: record("by_metric", metricCell), "items?": record("items", record("items", nullable(num))), "tone?": oneOf(TONES), "words?": str(), "ref?": str() }),
      ),
      "value_label?": str(),
    }),
  heatmap: () => obj({ "row_label?": str(), "column_label?": str(), "cell_label?": str(), "mode?": oneOf(["grid", "matrix"]), "symmetric?": oneOf([true, false]), "scale?": oneOf(["metric", "data"]), "numbers?": oneOf(["all", "select"]), "numbered?": oneOf([true, false]), rows: arr(key("rows")), columns: arr(key("columns")), cells: arr(arr(heatCell)) }),
  series: () => obj({ x: obj({ label: str(), "kind?": oneOf(["index", "number", "time"]), "time_zone?": oneOf(["local", "utc"]) }), lines: arr(obj({ id: key("id"), label: str(), points: arr(seriesPoint), "ref?": str() })), "derive?": oneOf(["best_so_far"]) }),
  scatter: () =>
    obj({
      x: axis,
      y: axis,
      points: arr(obj({ id: key("id"), x: num, y: num, "label?": str(), "group?": key("group"), "count?": num, "x_lo?": num, "x_hi?": num, "y_lo?": num, "y_hi?": num, "facet?": key("facet"), "ref?": str() })),
      "diagonal?": oneOf([true, false]),
      "frontier?": oneOf([true, false]),
      "labels?": oneOf(["auto", "all", "frontier", "none"]),
      "connect?": oneOf(["group", "selected"]),
      "intervals?": oneOf(["all", "selected"]),
      "facet_label?": str(),
    }),
  table: () => obj({ columns: arr(obj({ label: str(), "unit?": str(), "decimals?": decimals })), rows: arr(arr(tableCell)) }),
  dist: () =>
    obj({
      "mode?": oneOf(["auto", "points", "counts", "box", "raincloud"]),
      "levels?": arr(num),
      "facet_label?": str(),
      "group_label?": str(),
      "stack?": oneOf(["up", "across"]),
      rows: arr(obj({ id: key("id"), label: str(), values: arr(nullable(num)), "groups?": arr(key("groups")), "facet?": key("facet"), "tone?": oneOf(TONES), "words?": str(), "ref?": str() })),
    }),
  bump: () =>
    obj({
      columns: arr(key("columns")),
      "show?": oneOf(["rank", "value"]),
      "better?": arr(oneOf(["higher", "lower"])),
      rows: arr(obj({ id: key("id"), label: str(), values: arr(nullable(num)), "tone?": oneOf(TONES), "words?": str(), "ref?": str() })),
    }),
  outcomes: () =>
    obj({
      outcomes: arr(obj({ id: key("id"), label: str(), "tone?": oneOf(TONES) })),
      "unit?": str(),
      rows: arr(obj({ id: key("id"), label: str(), counts: record("counts", count), "tone?": oneOf(TONES), "words?": str(), "ref?": str() })),
    }),
  items: () =>
    obj({
      "row_label?": str(),
      columns: arr(obj({ id: key("id"), label: str(), "short?": str() })),
      rows: arr(obj({ id: key("id"), label: str(), "detail?": str(), values: record("values", nullable(num)), "emphasis?": arr(key("emphasis")), "ref?": str() })),
      "emphasis_label?": str(),
      "flagged?": arr(obj({ id: key("id"), label: str(), reason: str(), "tone?": oneOf(TONES) })),
      "more?": count,
    }),
};

/** A metric cell's number and its parts, whichever way it is written; a missing cell is "not measured". */
export const cellParts = (cell: MetricCell | undefined): MetricValue => (cell === null || cell === undefined ? { value: null } : typeof cell === "number" ? { value: cell } : cell);

/** Checks the meaning the shapes can't: unique ids, ranges in order, matching lengths, known rungs, times, metric ids. `parent` is the experiment's metrics, for a child view. */
function checkMeaning(view: View, path: string, problems: Problem[], parent?: MetricDef[]) {
  const push = (code: ProblemCode, at: string, message: string) => problems.push({ code, path: at, message });
  /** Ids unique per view, or per facet where items have one: the same id in two facets is the same member. */
  const unique = (items: { id: string; facet?: string }[], where: string) => {
    const seen = new Set<string>();
    items.forEach(({ id, facet }, index) => {
      const key = `${facet ?? ""}\u0000${id}`;
      if (seen.has(key)) push("duplicate_id", `${path}/data/${where}/${index}/id`, `The id "${id}" is used twice${facet === undefined ? "" : ` in facet "${facet}"`}; ids must be unique${facet === undefined ? "" : " within a facet"}.`);
      seen.add(key);
    });
  };
  const ordered = (lo: number | undefined, hi: number | undefined, at: string) => {
    if (lo !== undefined && hi !== undefined && lo > hi) push("bad_range", at, `lo (${lo}) is above hi (${hi}).`);
  };
  const positive = (values: (number | undefined | null)[], at: string, what: string) => {
    if (values.some((v) => typeof v === "number" && v <= 0)) push("bad_value", at, `${what} is on a log scale, so every value must be above 0.`);
  };
  const checkMetric = (m: Metric, at: string) => {
    if (m.min !== undefined && m.max !== undefined && m.min >= m.max) push("bad_range", at, "min must be below max.");
    if (m.better === "target" && m.target === undefined) push("missing", `${at}/target`, 'better "target" needs "target", the best value.');
    if (m.scale === "log" && m.min !== undefined && m.min <= 0) push("bad_value", `${at}/min`, "A log scale's min must be above 0.");
  };
  if (view.metric) checkMetric(view.metric, `${path}/metric`);

  // metrics: defined here, or ids of the experiment's.
  let defs: MetricDef[] | undefined;
  if (view.metrics) {
    if (!METRIC_KINDS.includes(view.kind)) push("bad_value", `${path}/metrics`, `"metrics" works on ${METRIC_KINDS.join(", ")}; this is a ${view.kind}.`);
    if (view.metric && view.kind !== "ladder") push("bad_value", `${path}/metric`, 'A view has "metric" or "metrics", not both (a ladder may have both: "metric" is its rung axis).');
    if (typeof view.metrics[0] === "string") {
      const ids = view.metrics as string[];
      if (!parent) push("bad_value", `${path}/metrics`, "A list of metric ids only works inside an experiment that defines its metrics.");
      else
        ids.forEach((id, i) => {
          if (!parent.some((m) => m.id === id)) push("bad_value", `${path}/metrics/${i}`, `"${id}" is not one of the experiment's metrics.`);
        });
      defs = parent?.filter((m) => ids.includes(m.id));
    } else {
      defs = view.metrics as MetricDef[];
      defs.forEach((m, i) => {
        if (defs!.findIndex((other) => other.id === m.id) !== i) push("duplicate_id", `${path}/metrics/${i}/id`, `The metric id "${m.id}" is used twice.`);
      });
      defs.forEach((m, i) => checkMetric(m, `${path}/metrics/${i}`));
    }
    if (view.metric_default !== undefined && !(view.metrics as (string | MetricDef)[]).some((m) => (typeof m === "string" ? m : m.id) === view.metric_default))
      push("bad_value", `${path}/metric_default`, `"${view.metric_default}" is not one of the view's metrics.`);
  } else if (view.metric_default !== undefined) push("bad_value", `${path}/metric_default`, '"metric_default" needs "metrics".');

  /** A row's value: by_metric with metrics, else value. */
  const checkValues = (row: { value?: number; by_metric?: Record<string, MetricCell> }, at: string) => {
    if (defs) {
      if (row.value !== undefined && view.kind !== "ladder") push("bad_value", `${at}/value`, 'With "metrics", a row gives "by_metric", not "value".');
      if (!row.by_metric) return;
      for (const [id, cell] of Object.entries(row.by_metric)) {
        const def = defs.find((m) => m.id === id);
        const cellAt = `${at}/by_metric/${pointer(id)}`;
        if (!def) {
          push("bad_value", cellAt, `"${id}" is not one of the view's metrics.`);
          continue;
        }
        const parts = cellParts(cell);
        ordered(parts.lo, parts.hi, cellAt);
        if (parts.rank_range) ordered(parts.rank_range[0], parts.rank_range[1], `${cellAt}/rank_range`);
        if (def.scale === "log") positive([parts.value, parts.lo, parts.hi], cellAt, `"${def.label}"`);
      }
    } else {
      if (row.by_metric) push("bad_value", `${at}/by_metric`, '"by_metric" needs "metrics" on the view.');
    }
  };

  switch (view.kind) {
    case "ranking":
    case "intervals":
      unique(view.data.rows, "rows");
      view.data.rows.forEach((row, i) => {
        const at = `${path}/data/rows/${i}`;
        checkValues(row, at);
        ordered(row.lo, row.hi, at);
        if (row.rank_range) ordered(row.rank_range[0], row.rank_range[1], `${at}/rank_range`);
        if (view.metric?.scale === "log") positive([row.value, row.lo, row.hi], at, `"${view.metric.label}"`);
      });
      break;
    case "ladder": {
      const rungs = view.data.order.flat();
      const known = new Set(rungs);
      rungs.forEach((rung, i) => {
        if (rungs.indexOf(rung) !== i) push("duplicate_id", `${path}/data/order`, `The rung "${rung}" is in the order twice.`);
      });
      unique(view.data.members, "members");
      view.data.members.forEach((member, i) => {
        checkValues(member, `${path}/data/members/${i}`);
        const rows = [["values", member.values] as const, ...Object.entries(member.items ?? {}).map(([item, values]) => [`items/${pointer(item)}`, values] as const)];
        for (const [where, values] of rows)
          for (const rung of Object.keys(values))
            if (!known.has(rung)) push("bad_value", `${path}/data/members/${i}/${where}/${pointer(rung)}`, `"${rung}" is not a rung in data.order.`);
      });
      break;
    }
    case "heatmap": {
      const { rows, columns, cells } = view.data;
      if (cells.length !== rows.length) push("bad_shape", `${path}/data/cells`, `${rows.length} rows but ${cells.length} rows of cells.`);
      cells.forEach((row, i) => {
        if (row.length !== columns.length) push("bad_shape", `${path}/data/cells/${i}`, `${columns.length} columns but ${row.length} cells.`);
      });
      if (view.data.mode === "matrix" || view.data.symmetric) {
        if (rows.length !== columns.length || rows.some((row, i) => row !== columns[i])) push("bad_shape", `${path}/data/columns`, "A matrix's columns are its rows, in the same order.");
        else {
          const valueAt = (i: number, j: number) => {
            const cell = cells[i]?.[j];
            return cell !== null && typeof cell === "object" ? cell.value : cell;
          };
          for (let i = 0; i < rows.length; i++)
            for (let j = 0; j < i; j++) if (valueAt(i, j) !== valueAt(j, i)) push("bad_value", `${path}/data/cells/${i}/${j}`, `A matrix is symmetric: ${rows[i]} × ${rows[j]} differs from ${rows[j]} × ${rows[i]}.`);
        }
        if (view.data.scale !== "data" && (view.metric?.min === undefined || view.metric.max === undefined)) push("missing", `${path}/metric`, 'A matrix needs "metric" with "min" and "max", so its colors keep one range, or "scale": "data".');
      } else if (view.data.numbered) push("bad_value", `${path}/data/numbered`, '"numbered" heads the columns with the rows\' numbers, so it needs "mode": "matrix".');
      break;
    }
    case "series": {
      unique(view.data.lines, "lines");
      const time = view.data.x.kind === "time";
      view.data.lines.forEach((line, i) =>
        line.points.forEach((point, j) => {
          const at = `${path}/data/lines/${i}/points/${j}`;
          if (time && (typeof point[0] !== "string" || Number.isNaN(Date.parse(point[0])))) push("bad_time", `${at}/0`, `x must be an ISO time such as "2026-12-10T09:30:00Z"; got ${JSON.stringify(point[0])}.`);
          if (!time && typeof point[0] === "string") push("wrong_type", `${at}/0`, `x must be a number unless x.kind is "time".`);
          if (point.length === 4) ordered(point[2], point[3], at);
        }),
      );
      break;
    }
    case "scatter": {
      const { points } = view.data;
      unique(points, "points");
      for (const key of ["x", "y"] as const) {
        const { min, max, scale } = view.data[key];
        if (min !== undefined && max !== undefined && min >= max) push("bad_range", `${path}/data/${key}`, `${key}.min must be below ${key}.max.`);
        if (scale === "log") positive([min, ...points.flatMap((p) => [p[key], p[`${key}_lo`], p[`${key}_hi`]])], `${path}/data/${key}`, `${key}`);
        if (view.data.frontier && !view.data[key].better) push("missing", `${path}/data/${key}/better`, `The frontier needs ${key}.better: which way is better on each axis.`);
      }
      points.forEach((p, i) => {
        ordered(p.x_lo, p.x_hi, `${path}/data/points/${i}`);
        ordered(p.y_lo, p.y_hi, `${path}/data/points/${i}`);
      });
      break;
    }
    case "table":
      view.data.rows.forEach((row, i) => {
        if (row.length !== view.data.columns.length) push("bad_shape", `${path}/data/rows/${i}`, `${view.data.columns.length} columns but ${row.length} cells.`);
      });
      break;
    case "dist": {
      unique(view.data.rows, "rows");
      view.data.rows.forEach((row, i) => {
        if (row.groups && row.groups.length !== row.values.length) push("bad_shape", `${path}/data/rows/${i}/groups`, `"groups" has one name per value: ${row.values.length}, not ${row.groups.length}.`);
      });
      const levels = view.data.levels;
      if (levels)
        view.data.rows.forEach((row, i) =>
          row.values.forEach((v, j) => {
            if (v !== null && !levels.includes(v)) push("bad_value", `${path}/data/rows/${i}/values/${j}`, `${v} is not one of the levels ${levels.join(", ")}.`);
          }),
        );
      break;
    }
    case "bump": {
      const { columns, rows, better } = view.data;
      unique(rows, "rows");
      if (!columns.length) push("bad_shape", `${path}/data/columns`, "A bump view needs at least one column.");
      if (better && better.length !== columns.length) push("bad_shape", `${path}/data/better`, `${columns.length} columns but ${better.length} directions.`);
      rows.forEach((row, i) => {
        if (row.values.length !== columns.length) push("bad_shape", `${path}/data/rows/${i}/values`, `${columns.length} columns but ${row.values.length} values.`);
      });
      break;
    }
    case "outcomes": {
      const { outcomes, rows } = view.data;
      unique(outcomes, "outcomes");
      unique(rows, "rows");
      if (outcomes.length < 2 || outcomes.length > 6) push("bad_shape", `${path}/data/outcomes`, `An outcomes view has 2 to 6 outcomes; this has ${outcomes.length}.`);
      const ids = new Set(outcomes.map((o) => o.id));
      rows.forEach((row, i) => {
        for (const id of Object.keys(row.counts)) if (!ids.has(id)) push("bad_value", `${path}/data/rows/${i}/counts/${pointer(id)}`, `"${id}" is not one of the outcomes.`);
      });
      break;
    }
    case "items": {
      const { columns, rows, flagged } = view.data;
      unique(columns, "columns");
      unique(rows, "rows");
      if (flagged) unique(flagged, "flagged");
      const ids = new Set(columns.map((c) => c.id));
      rows.forEach((row, i) => {
        for (const id of Object.keys(row.values)) if (!ids.has(id)) push("bad_value", `${path}/data/rows/${i}/values/${pointer(id)}`, `"${id}" is not one of the columns.`);
        row.emphasis?.forEach((id, j) => {
          if (!ids.has(id)) push("bad_value", `${path}/data/rows/${i}/emphasis/${j}`, `"${id}" is not one of the columns.`);
        });
      });
      if (rows.some((row) => row.emphasis?.length) && view.data.emphasis_label === undefined) push("missing", `${path}/data/emphasis_label`, 'A row has "emphasis", so "emphasis_label" must say what a bold value means.');
      break;
    }
    case "section":
      view.data.views?.forEach((child, i) => checkMeaning(child, `${path}/data/views/${i}`, problems, parent));
      break;
    case "experiment": {
      if (view.data.leaderboard) checkMeaning(view.data.leaderboard, `${path}/data/leaderboard`, problems, defs);
      view.data.views?.forEach((child, i) => checkMeaning(child, `${path}/data/views/${i}`, problems, defs));
      const sections = new Set<string>();
      view.data.views?.forEach((child, i) => {
        if (child.kind !== "section") return;
        if (sections.has(child.data.id)) push("duplicate_id", `${path}/data/views/${i}/data/id`, `The section id "${child.data.id}" is used twice; each section's open state is kept by its id.`);
        sections.add(child.data.id);
      });
      break;
    }
  }
}

/** Checks one view's shape, by its kind; `top` is false for an experiment's or a section's child views, and `inSection` true for a section's. */
function checkView(value: unknown, path: string, problems: Problem[], top: boolean, inSection = false) {
  if (!isObject(value)) return void problems.push({ code: "not_object", path, message: `A view is a JSON object; got ${typeName(value)}.` });
  if (value.ditto_view !== undefined && value.ditto_view !== 1 && value.ditto_view !== 2)
    return void problems.push({ code: "unknown_version", path: `${path}/ditto_view`, message: `This page draws ditto_view 2 (and 1); got ${JSON.stringify(value.ditto_view)}.` });
  const kind = value.kind;
  if (kind === "experiment") {
    if (!top) return void problems.push({ code: "bad_value", path: `${path}/kind`, message: "An experiment can't hold another experiment." });
    const child: Check = (v, p, ps) => checkView(v, p, ps, false);
    const leaderboard: Check = (v, p, ps) => {
      checkView(v, p, ps, false);
      if (isObject(v) && v.kind !== "ranking") ps.push({ code: "bad_value", path: `${p}/kind`, message: `The leaderboard is a "ranking" view; got ${JSON.stringify(v.kind)}.` });
    };
    return envelope(obj({ question: str(), compared: str(), "verdict?": str(), "leaderboard?": leaderboard, "views?": arr(child) }), top)(value, path, problems);
  }
  if (kind === "section") {
    if (inSection) return void problems.push({ code: "bad_value", path: `${path}/kind`, message: "A section can't hold another section." });
    const child: Check = (v, p, ps) => {
      if (isObject(v) && (v.kind === "section" || v.kind === "experiment")) return void ps.push({ code: "bad_value", path: `${p}/kind`, message: `A section holds charts, not a ${v.kind}.` });
      checkView(v, p, ps, false, true);
    };
    return envelope(obj({ id: key("id"), "open?": oneOf(["open", "closed", "first_visit"]), "terms?": arr(line), "views?": arr(child), "how_to_read?": arr(line) }), top)(value, path, problems);
  }
  if (typeof kind !== "string" || !Object.hasOwn(DATA, kind)) {
    return void problems.push({ code: kind === undefined ? "missing" : "unknown_kind", path: `${path}/kind`, message: `"kind" must be one of ${VIEW_KINDS.join(", ")}; got ${JSON.stringify(kind)}.` });
  }
  envelope(DATA[kind as keyof typeof DATA](Array.isArray(value.metrics)), top)(value, path, problems);
}

/**
 * Checks untrusted JSON, as text or as a parsed value, against the view format. Returns the view,
 * typed, or every problem found, each with a code, a JSON Pointer path, and a sentence an agent can
 * act on. Views over 1 MB are rejected whole, never cut.
 */
export function validateView(input: unknown): ValidateResult {
  let text: string;
  let value: unknown;
  if (typeof input === "string") {
    text = input;
    try {
      value = JSON.parse(input);
    } catch (error) {
      return { ok: false, problems: [{ code: "not_json", path: "", message: `Not valid JSON: ${(error as Error).message}` }] };
    }
  } else {
    value = input;
    try {
      text = JSON.stringify(input) ?? "";
    } catch {
      return { ok: false, problems: [{ code: "wrong_type", path: "", message: "A view must be plain JSON data." }] };
    }
  }
  const named = isObject(value) ? { ...(typeof value.title === "string" && { title: value.title }), ...(typeof value.summary === "string" && { summary: value.summary }) } : {};
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_VIEW_BYTES) {
    return { ok: false, ...named, problems: [{ code: "too_large", path: "", message: `The view is ${(bytes / MAX_VIEW_BYTES).toFixed(1)} MB; the limit is 1 MB. Summarize the data, or split it into several views.` }] };
  }
  const problems: Problem[] = [];
  checkView(value, "", problems, true);
  if (!problems.length) checkMeaning(value as View, "", problems);
  // Version 1 is a subset of 2: read as 2, so the drawing code knows one version.
  return problems.length ? { ok: false, ...named, problems } : { ok: true, view: { ...(value as View), ditto_view: VIEW_VERSION } };
}
