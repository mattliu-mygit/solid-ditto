// The viz gallery's data: Golem's judge-ladder study (chat-898a2264, round 2, exp-2ed07b69). 20 judge
// models each scored five canned drafts of known quality, best first, on closeness from 1 to 5.
// The four judges docs/viz-design.md quotes keep their measured rung means and pairwise scores; the
// other sixteen are invented around them.
import type { BumpView, DistView, ExperimentView, HeatmapView, IntervalsView, ItemsView, LadderView, MetricDef, MetricValue, OutcomesView, RankingView, ScatterView, SectionView, SeriesView, TableView, TreemapTile } from "../src/viz";

export const RUNGS = ["verbatim", "paraphrase", "partial", "plausible", "offtopic"] as const;
export const ITEMS = ["pr64911-r1", "pr64930-r2", "pr65002-r1", "pr65017-r3", "pr65120-r1"];

/** Judge, share of rung pairs ordered right per item, and mean closeness per rung, verbatim first. */
export const JUDGES: [id: string, label: string, pairs: number, means: number[]][] = [
  ["j_swe2", "swe-2-medium", 0.91, [5.0, 5.0, 2.6, 2.2, 1.4]],
  ["j_gpt56", "gpt-5.6-sol", 0.89, [5.0, 5.0, 3.1, 1.4, 1.0]],
  ["j_swe2_high", "swe-2-high", 0.89, [5.0, 4.8, 2.8, 2.0, 1.2]],
  ["j_gpt56_high", "gpt-5.6-sol-high", 0.88, [5.0, 5.0, 3.2, 1.6, 1.0]],
  ["j_gem4_med", "gemini-4-neon-medium", 0.87, [5.0, 4.8, 3.0, 1.8, 1.2]],
  ["j_son55_high", "claude-sonnet-5-5-high", 0.86, [5.0, 5.0, 3.4, 1.6, 1.0]],
  ["j_gpt56_mini", "gpt-5.6-mini", 0.86, [4.8, 4.8, 2.9, 2.0, 1.4]],
  ["j_opus55_med", "claude-opus-5-5-medium", 0.85, [5.0, 5.0, 3.6, 1.6, 1.2]],
  ["j_gem4_high", "gemini-4-neon-high", 0.85, [5.0, 5.0, 3.3, 1.8, 1.2]],
  ["j_swe2_low", "swe-2-low", 0.84, [4.8, 4.6, 2.6, 2.2, 1.6]],
  ["j_haiku5", "claude-haiku-5-medium", 0.84, [5.0, 4.8, 3.0, 2.2, 1.4]],
  ["j_gpt56_low", "gpt-5.6-sol-low", 0.83, [5.0, 4.8, 3.0, 1.8, 1.2]],
  ["j_gem4_flash", "gemini-4-flash", 0.83, [4.8, 4.6, 2.8, 2.4, 1.6]],
  ["j_opus48_high", "claude-opus-4-8-high", 0.82, [5.0, 5.0, 3.8, 1.8, 1.4]],
  ["j_kimi3", "kimi-k3", 0.82, [4.8, 4.8, 2.6, 2.4, 1.8]],
  ["j_son55_low", "claude-sonnet-5-5-low", 0.81, [5.0, 5.0, 3.2, 1.6, 1.2]],
  ["j_qwen4", "qwen-4-coder", 0.81, [5.0, 4.6, 2.4, 2.6, 1.2]],
  ["j_ds4", "deepseek-v4", 0.81, [4.8, 4.8, 2.8, 2.2, 1.6]],
  ["j_son55_med", "claude-sonnet-5-5-medium", 0.8, [5.0, 5.0, 3.5, 1.4, 1.0]],
  ["j_opus48_med", "claude-opus-4-8-medium", 0.8, [5.0, 5.0, 3.8, 1.6, 1.4]],
];

/** Per-item scores for the two judges the agreement chart compares, rung by rung. */
const ITEM_SCORES: Record<string, number[][]> = {
  j_opus48_med: [
    [5, 5, 4, 2, 1],
    [5, 5, 4, 1, 1],
    [5, 5, 3, 2, 2],
    [5, 5, 4, 2, 2],
    [5, 5, 4, 1, 1],
  ],
  j_swe2: [
    [5, 5, 3, 2, 1],
    [5, 5, 2, 2, 1],
    [5, 5, 3, 3, 2],
    [5, 5, 3, 2, 2],
    [5, 5, 2, 2, 1],
  ],
};

const perRung = (values: number[]) => Object.fromEntries(RUNGS.map((rung, i) => [rung, values[i]]));

export const ranking: RankingView = {
  ditto_view: 2,
  kind: "ranking",
  title: "Judges by rung pairs ordered right",
  summary: "swe-2-medium orders the most rung pairs right (0.91), opus-4-8-medium the fewest (0.80), mostly by scoring adjacent rungs the same. 5 items: gaps under about 0.05 may be noise.",
  metric: { label: "rung pairs in order", better: "higher", min: 0.7, max: 1, decimals: 2 },
  note: "Each judge scored every draft once per item; 9 rung pairs per item other than verbatim–paraphrase, 45 in all. Ties count as not right. Ranges: 95% from resampling the items.",
  data: {
    rows: JUDGES.map(([id, label, pairs], index) => ({
      id,
      label,
      value: pairs,
      lo: Math.round((pairs - 0.04 - (index % 3) * 0.01) * 100) / 100,
      hi: Math.min(1, Math.round((pairs + 0.04 + (index % 2) * 0.01) * 100) / 100),
      n: 45,
      ref: `step:${id}`,
      ...(id === "j_swe2" && { tone: "warn" as const, words: "3 wrong" }),
      ...(id === "j_opus48_med" && { tone: "warn" as const, words: "7 ties" }),
      ...(id === "j_qwen4" && { tone: "bad" as const, words: "out of order" }),
    })),
  },
};

export const intervals: IntervalsView = {
  ditto_view: 2,
  kind: "intervals",
  title: "Each rung against plausible, all judges",
  summary: "Every rung above plausible scores clearly higher; offtopic is within noise of plausible.",
  metric: { label: "closeness difference", unit: "points", decimals: 2 },
  data: {
    reference: { value: 0, label: "same as plausible" },
    rows: [
      { id: "verbatim", label: "verbatim", value: 2.8, lo: 2.33, hi: 3.27, tone: "good", words: "beats plausible" },
      { id: "paraphrase", label: "paraphrase", value: 2.75, lo: 2.3, hi: 3.2, tone: "good", words: "beats plausible" },
      { id: "partial", label: "partial", value: 1.18, lo: 0.62, hi: 1.74, tone: "good", words: "beats plausible" },
      { id: "offtopic", label: "offtopic", value: -0.52, lo: -1.05, hi: 0.01, tone: "neutral", words: "within noise" },
    ],
  },
};

export const ladder: LadderView = {
  ditto_view: 2,
  kind: "ladder",
  title: "Mean closeness per rung, per judge",
  summary: "Every judge puts the rungs in the known order but qwen-4-coder; opus-4-8-medium spreads partial and plausible 2.2 points apart, swe-2-medium only 0.4.",
  metric: { label: "closeness", min: 1, max: 5, decimals: 1 },
  data: {
    order: [["verbatim", "paraphrase"], "partial", "plausible", "offtopic"],
    value_label: "pairs in order",
    members: JUDGES.map(([id, label, pairs, means]) => ({
      id,
      label,
      value: pairs,
      values: perRung(means),
      ...(ITEM_SCORES[id] && { items: Object.fromEntries(ITEMS.map((item, i) => [item, perRung(ITEM_SCORES[id][i])])) }),
    })),
  },
};

export const heatmap: HeatmapView = {
  ditto_view: 2,
  kind: "heatmap",
  title: "Mean closeness, judge by rung",
  summary: "The judges agree at both ends of the ladder and differ most on partial drafts, from 2.4 to 3.8.",
  metric: { label: "closeness", better: "higher", min: 1, max: 5, decimals: 1 },
  data: { row_label: "Judge", column_label: "rungs, best first", rows: JUDGES.map(([, label]) => label), columns: [...RUNGS], cells: JUDGES.map(([, , , means]) => means) },
};

export const series: SeriesView = {
  ditto_view: 2,
  kind: "series",
  title: "The top judge's pairs in order, per hill climb",
  summary: "The best judge so far rose from 0.84 to 0.91 over six hill climbs; the median judge stayed near 0.84.",
  metric: { label: "rung pairs in order", better: "higher", decimals: 2 },
  data: {
    x: { label: "hill climb", kind: "index" },
    derive: "best_so_far",
    lines: [
      { id: "top", label: "top judge", points: [[1, 0.84], [2, 0.87], [3, 0.86], [4, 0.89], [5, 0.88], [6, 0.91]], ref: "climb:top" },
      { id: "median", label: "median judge", points: [[1, 0.82], [2, 0.84], [3, 0.83], [4, 0.85], [5, 0.84], [6, 0.84]] },
    ],
  },
};

/** A time series, as a disk-use page draws free space by scan: its ticks and points read in the viewer's time zone. */
export const freeSpace: SeriesView = {
  ditto_view: 2,
  kind: "series",
  title: "Free space since the first scan",
  summary: "70.1 GiB free, up 12.4 GiB after a clean.",
  metric: { label: "free space", unit: "GiB", min: 0 },
  data: {
    x: { label: "scan finished", kind: "time" },
    lines: [{ id: "free", label: "free", points: [["2026-12-23T14:52:00Z", 57.7], ["2026-12-23T15:04:00Z", 57.2], ["2026-12-23T15:13:00Z", 69.6], ["2026-12-23T15:30:00Z", 70.1]] }],
  },
};

export const scatter: ScatterView = {
  ditto_view: 2,
  kind: "scatter",
  title: "opus-4-8-medium vs swe-2-medium, per draft",
  summary: "The two judges gave the same score on 16 of 25 drafts; where they differ, opus-4-8 scores partial drafts higher.",
  data: {
    x: { label: "claude-opus-4-8-medium", min: 1, max: 5 },
    y: { label: "swe-2-medium", min: 1, max: 5 },
    diagonal: true,
    points: ITEMS.flatMap((item, i) =>
      RUNGS.map((rung, r) => ({ id: `${item}-${rung}`, label: `${item} ${rung}`, x: ITEM_SCORES.j_opus48_med[i][r], y: ITEM_SCORES.j_swe2[i][r], group: r < 2 ? "verbatim or paraphrase" : rung })),
    ),
  },
};

export const table: TableView = {
  ditto_view: 2,
  kind: "table",
  title: "Cost and time per judge",
  summary: "swe-2-medium is also among the cheapest judges; the opus judges cost the most.",
  data: {
    columns: [{ label: "Judge" }, { label: "Pairs in order", decimals: 2 }, { label: "Cost", unit: "USD", decimals: 2 }, { label: "Median time", unit: "s", decimals: 1 }],
    rows: JUDGES.map(([, label, pairs], i) => [label, pairs, label.includes("opus") ? 2.1 + (i % 3) * 0.2 : 0.3 + ((i * 7) % 10) / 10, 4 + ((i * 3) % 9) * 0.7]),
  },
};

// ---- 0.3.0: several metrics, distributions, the frontier, ranks across metrics, agreement ----

/** The two ways to score a judge on the ladder; they crown different judges. */
export const METRICS: MetricDef[] = [
  { id: "pairs", label: "Rung pairs ordered right", better: "higher", min: 0.7, max: 1, decimals: 2, interval: { level: 0.95, method: "resampling the 5 items" } },
  {
    id: "separation",
    label: "How clearly it separates rungs",
    unit: "points",
    better: "higher",
    decimals: 1,
    interval: { level: 0.95, method: "resampling the 5 items" },
    summary: "opus-4-8-medium separates partial from plausible drafts most (2.2 points); swe-2-medium, first by pairs ordered right, hardly separates them (0.4), and qwen-4-coder puts them out of order.",
  },
];

/** Each judge's separation: the partial − plausible gap of its rung means. */
const gap = (means: number[]) => Math.round((means[2] - means[3]) * 10) / 10;

/** The best and worst rank each row could have: 1 + the rows whose low end clears its high end, and n − the rows whose high end is under its low end (the app's rule, as LMArena's). */
function rankRanges(ranges: { lo: number; hi: number }[]): [number, number][] {
  return ranges.map((own) => [1 + ranges.filter((other) => other.lo > own.hi).length, ranges.length - ranges.filter((other) => other.hi < own.lo).length]);
}

export const PAIR_RANGES = JUDGES.map(([, , pairs], i) => ({ lo: Math.round((pairs - 0.02 - (i % 3) * 0.005) * 1000) / 1000, hi: Math.min(1, Math.round((pairs + 0.02 + (i % 2) * 0.005) * 1000) / 1000) }));
const GAP_RANGES = JUDGES.map(([, , , means], i) => ({ lo: Math.round((gap(means) - 0.3 - (i % 3) * 0.05) * 100) / 100, hi: Math.round((gap(means) + 0.3 + (i % 2) * 0.05) * 100) / 100 }));
const PAIR_RANKS = rankRanges(PAIR_RANGES);
const GAP_RANKS = rankRanges(GAP_RANGES);

const PAIR_TONES: Record<string, { tone: "warn" | "bad" | "good"; words: string }> = { j_swe2: { tone: "warn", words: "3 wrong" }, j_opus48_med: { tone: "warn", words: "7 ties" } };
const GAP_TONES: Record<string, { tone: "warn" | "bad" | "good"; words: string }> = {
  j_opus48_med: { tone: "good", words: "clearly apart" },
  j_son55_med: { tone: "good", words: "clearly apart" },
  j_swe2: { tone: "warn", words: "squeezes the middle rungs" },
  j_qwen4: { tone: "bad", words: "out of order" },
};

export const BY_METRIC: Record<string, Record<string, MetricValue>> = Object.fromEntries(
  JUDGES.map(([id, , pairs, means], i) => [
    id,
    {
      pairs: { value: pairs, ...PAIR_RANGES[i], count: `${Math.round(pairs * 45)}/45`, rank_range: PAIR_RANKS[i], ...PAIR_TONES[id] },
      separation: { value: gap(means), ...GAP_RANGES[i], n: 5, rank_range: GAP_RANKS[i], ...GAP_TONES[id] },
    },
  ]),
);

export const judges: RankingView = {
  ditto_view: 2,
  kind: "ranking",
  title: "Judges on the quality ladder, by a metric you pick",
  summary: "swe-2-medium orders the most rung pairs right (0.91), but its range overlaps the next four: its rank could be anywhere from 1 to 5. opus-4-8-medium orders the fewest.",
  metrics: METRICS,
  metric_default: "pairs",
  note: "5 items; each judge scored every draft once per item. Rank ranges count the judges whose 95% range clears this one's. Ties count as not right.",
  data: { rows: JUDGES.map(([id, label]) => ({ id, label, by_metric: BY_METRIC[id], ref: `step:${id}` })) },
};

/** The six judges compared pairwise, by family. */
const PANEL = ["claude-opus-4-8-medium", "claude-sonnet-5-5-medium", "claude-opus-5-5-medium", "gpt-5.6-sol", "gemini-4-neon-medium", "swe-2-medium"];
const KAPPA = [
  [null, 0.82, 0.79, 0.71, 0.66, 0.58],
  [0.82, null, 0.84, 0.74, 0.69, 0.61],
  [0.79, 0.84, null, 0.73, 0.7, 0.6],
  [0.71, 0.74, 0.73, null, 0.77, 0.68],
  [0.66, 0.69, 0.7, 0.77, null, 0.65],
  [0.58, 0.61, 0.6, 0.68, 0.65, null],
];

export const agreement: HeatmapView = {
  ditto_view: 2,
  kind: "heatmap",
  title: "How often the judges agree, pair by pair",
  summary: "The Claude judges agree most with each other (κ 0.79 to 0.84); swe-2-medium agrees least with everyone, most with gpt-5.6-sol (0.68).",
  metric: { label: "weighted kappa", better: "higher", min: 0, max: 1, decimals: 2 },
  note: "Weighted kappa on the 25 drafts both judges scored. Kappa falls when most scores are the same, so exact agreement is in each cell's details.",
  data: {
    mode: "matrix",
    row_label: "Judge",
    rows: PANEL,
    columns: PANEL,
    cells: KAPPA.map((row) => row.map((kappa) => (kappa === null ? null : { value: kappa, n: 25, extra: { "exact agreement": Math.round((kappa * 0.7 + 0.28) * 100) / 100, "within one point": Math.min(1, Math.round((kappa * 0.3 + 0.72) * 100) / 100) } }))),
  },
};

/** Per-item scores for two more judges, rung by rung. */
const MORE_ITEMS: Record<string, number[][]> = {
  j_gpt56: [
    [5, 5, 3, 1, 1],
    [5, 5, 3, 2, 1],
    [5, 5, 4, 1, 1],
    [5, 5, 3, 2, 1],
    [5, 5, 2, 1, 1],
  ],
  j_son55_med: [
    [5, 5, 4, 1, 1],
    [5, 5, 3, 2, 1],
    [5, 5, 4, 1, 1],
    [5, 5, 3, 2, 1],
    [5, 5, 4, 1, 1],
  ],
};
const STRIP_JUDGES: [string, string][] = [
  ["j_opus48_med", "claude-opus-4-8-medium"],
  ["j_son55_med", "claude-sonnet-5-5-medium"],
  ["j_gpt56", "gpt-5.6-sol"],
  ["j_swe2", "swe-2-medium"],
];

export const strips: DistView = {
  ditto_view: 2,
  kind: "dist",
  title: "Every score each judge gave, rung by rung",
  summary: "opus-4-8-medium scores every partial draft 3 or 4 and every plausible one 1 or 2; swe-2-medium gives both rungs 2 and 3, so they overlap.",
  metric: { label: "closeness", min: 1, max: 5 },
  data: {
    mode: "points",
    facet_label: "judge",
    rows: STRIP_JUDGES.flatMap(([id, label]) => RUNGS.map((rung, r) => ({ id: rung, label: rung, facet: label, values: ITEMS.map((_, i) => (ITEM_SCORES[id] ?? MORE_ITEMS[id])[i][r]) }))),
  },
};

const OFFSETS = [-0.6, -0.2, 0, 0.2, 0.6];
export const counts: DistView = {
  ditto_view: 2,
  kind: "dist",
  title: "Scores per rung, all 20 judges",
  summary: "Verbatim and paraphrase drafts get 5 almost every time; partial drafts spread from 2 to 4, the widest of the rungs.",
  metric: { label: "closeness" },
  data: {
    levels: [1, 2, 3, 4, 5],
    rows: RUNGS.map((rung, r) => ({ id: rung, label: rung, values: JUDGES.flatMap(([, , , means]) => OFFSETS.map((offset) => Math.min(5, Math.max(1, Math.round(means[r] + offset))))) })),
  },
};

/** A fixed pseudo-random sequence, so the gallery draws the same every time. */
const noise = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
export const latency: DistView = {
  ditto_view: 2,
  kind: "dist",
  title: "Seconds per score, by judge family",
  summary: "swe-2 and gemini judges answer in about 4 seconds; opus judges take about 11, with a long tail past 20.",
  metric: { label: "seconds per score", unit: "s", min: 0 },
  data: {
    rows: (
      [
        ["opus", "opus", 11, 4],
        ["sonnet", "sonnet", 8, 3],
        ["gpt", "gpt-5.6", 6, 2.5],
        ["gemini", "gemini-4", 4.2, 1.5],
        ["swe", "swe-2", 3.8, 1.2],
      ] as const
    ).map(([id, label, center, spread], i) => {
      const next = noise(i + 7);
      return { id, label, values: Array.from({ length: 60 }, (_, k) => Math.round(Math.max(0.8, center + spread * (next() + next()) + (k % 17 === 0 ? spread * 3 : 0)) * 10) / 10) };
    }),
  },
};

/** Cost per item and pairs in order per model and thinking level; a model's levels share a group, low to high. */
const SWEEP: [id: string, label: string, group: string, cost: number, pairs: number][] = [
  ["j_opus48_low", "opus-4-8 low", "claude-opus-4-8", 0.021, 0.76],
  ["j_opus48_med", "opus-4-8 medium", "claude-opus-4-8", 0.031, 0.8],
  ["j_opus48_high", "opus-4-8 high", "claude-opus-4-8", 0.052, 0.82],
  ["j_son55_low", "sonnet-5-5 low", "claude-sonnet-5-5", 0.009, 0.81],
  ["j_son55_med", "sonnet-5-5 medium", "claude-sonnet-5-5", 0.014, 0.8],
  ["j_son55_high", "sonnet-5-5 high", "claude-sonnet-5-5", 0.024, 0.86],
  ["j_gpt56_low", "gpt-5.6-sol low", "gpt-5.6-sol", 0.006, 0.83],
  ["j_gpt56", "gpt-5.6-sol medium", "gpt-5.6-sol", 0.011, 0.89],
  ["j_gpt56_high", "gpt-5.6-sol high", "gpt-5.6-sol", 0.019, 0.88],
  ["j_swe2_low", "swe-2 low", "swe-2", 0.002, 0.84],
  ["j_swe2", "swe-2 medium", "swe-2", 0.004, 0.91],
  ["j_swe2_high", "swe-2 high", "swe-2", 0.008, 0.89],
  ["j_gem4_med", "gemini-4-neon medium", "gemini-4-neon", 0.007, 0.87],
  ["j_gem4_high", "gemini-4-neon high", "gemini-4-neon", 0.013, 0.85],
  ["j_gpt56_mini", "gpt-5.6-mini", "gpt-5.6-mini", 0.0025, 0.86],
  ["j_gem4_flash", "gemini-4-flash", "gemini-4-flash", 0.0012, 0.83],
  ["j_haiku5", "haiku-5 medium", "claude-haiku-5", 0.003, 0.84],
];

export const frontier: ScatterView = {
  ditto_view: 2,
  kind: "scatter",
  title: "Cost against quality, per model and thinking level",
  summary: "Four judges are on the frontier, from gemini-4-flash to swe-2 medium; past $0.004 an item, no judge orders more pairs right. More thinking helps swe-2 and gpt-5.6-sol only up to medium.",
  note: "Cost per item scored, at list prices. Ranges: 95% from resampling the 5 items; a point within its range of the frontier may be on it.",
  data: {
    x: { label: "cost per item", unit: "USD", scale: "log", better: "lower" },
    y: { label: "rung pairs ordered right", better: "higher", min: 0.7, max: 1 },
    frontier: true,
    labels: "frontier",
    connect: "group",
    points: SWEEP.map(([id, label, group, cost, pairs]) => ({ id, label, group, x: cost, y: pairs, y_lo: Math.round((pairs - 0.04) * 100) / 100, y_hi: Math.min(1, Math.round((pairs + 0.04) * 100) / 100), ref: `step:${id}` })),
  },
};

export const bump: BumpView = {
  ditto_view: 2,
  kind: "bump",
  title: "Each judge's rank under the two metrics",
  summary: "The two metrics nearly reverse the order: swe-2-medium drops from first to 16th, opus-4-8-medium climbs from last to first.",
  data: {
    columns: ["Rung pairs ordered right", "How clearly it separates rungs"],
    better: ["higher", "higher"],
    rows: JUDGES.map(([id, label, pairs, means]) => ({ id, label, values: [pairs, gap(means)] })),
  },
};

export const experiment: ExperimentView = {
  ditto_view: 2,
  kind: "experiment",
  title: "Which judge orders the quality ladder best",
  summary: "swe-2-medium orders the most rung pairs right, but squeezes partial and plausible together; opus-4-8-medium spreads them most and ties often.",
  metrics: METRICS,
  metric_default: "pairs",
  data: {
    question: "Which judge model scores PR-review drafts in their known order of quality?",
    compared: "20 judge models (custom steps), by rung pairs ordered right or by how clearly each separates the rungs",
    verdict: "swe-2-medium leads gpt-5.6-sol by 0.02 on pairs ordered right, within noise; on separation opus-4-8-medium leads and swe-2-medium is last.",
    leaderboard: { ...judges, ditto_view: undefined, title: "Leaderboard", metrics: ["pairs", "separation"], metric_default: undefined },
    views: [
      { ...ladder, ditto_view: undefined, metrics: ["pairs", "separation"], data: { ...ladder.data, value_label: undefined, members: ladder.data.members.map(({ value: _, ...member }) => ({ ...member, by_metric: BY_METRIC[member.id] })) } },
      { ...bump, ditto_view: undefined },
      { ...agreement, ditto_view: undefined },
      { ...heatmap, ditto_view: undefined },
    ],
  },
};

// ---- 0.5.3: values at the axis ends ----

/** Values and ranges at both ends of a fixed 0 to 1 axis, as Golem's side panel draws "6 of 6 pairs": every mark stays clear of the label and the value. */
export const edges: RankingView = {
  ditto_view: 2,
  kind: "ranking",
  title: "Rung pairs ahead, at the axis ends",
  summary: "opus-4-8-high orders all 6 rung pairs right; qwen-4-coder orders none.",
  metric: { label: "rung pairs ahead", better: "higher", min: 0, max: 1 },
  data: {
    rows: [
      { id: "j_opus48_high", label: "claude-opus-4-8-high", value: 1, lo: 0.8, hi: 1, count: "6 of 6 pairs", tone: "good", words: "ahead" },
      { id: "j_gpt56", label: "gpt-5.6-sol", value: 0.83, lo: 0.6, hi: 1, count: "5 of 6 pairs", tone: "good", words: "ahead" },
      { id: "j_swe2", label: "swe-2-medium", value: 0.17, lo: 0, hi: 0.4, count: "1 of 6 pairs", tone: "bad", words: "behind" },
      { id: "j_qwen4", label: "qwen-4-coder", value: 0, lo: 0, hi: 0.2, count: "0 of 6 pairs", tone: "bad", words: "behind" },
    ],
  },
};

/** Values at the ends of a fixed 0 to 1 axis, drawn as dots; the gallery draws them as boxes too. */
export const edgeValues: DistView = {
  ditto_view: 2,
  kind: "dist",
  title: "Pass rates at the axis ends",
  summary: "Most tasks pass every time or never.",
  metric: { label: "pass rate", min: 0, max: 1 },
  data: {
    mode: "points",
    rows: [
      { id: "all", label: "passes every time", values: [1, 1, 1, 0.9] },
      { id: "none", label: "never passes", values: [0, 0, 0.1] },
    ],
  },
};

// ---- 0.6.0: one answer per question ----

/** Four judges of a 40-item review ladder (9 rung pairs an item, 360 in all), best first. */
const LAYOUT_JUDGES: [id: string, label: string, right: number, tied: number, wrong: number, lo: number, hi: number][] = [
  ["j_sonnet", "claude-sonnet-5-medium", 297, 54, 9, 0.78, 0.87],
  ["j_fable_med", "claude-fable-5-2-medium", 285, 72, 3, 0.75, 0.83],
  ["j_fable_high", "claude-fable-5-2-high", 282, 75, 3, 0.74, 0.82],
  ["j_astra", "gpt-6-astra-medium", 282, 73, 5, 0.74, 0.82],
];

/** Each judge's share of rung pairs in the right order: the leader green with "first", the rest within noise. */
export const order: RankingView = {
  ditto_view: 2,
  kind: "ranking",
  title: "Pairs in the right order, per judge",
  summary: "claude-sonnet-5-medium is first, within noise of the other 3.",
  metric: { label: "pairs in the right order", unit: "share", better: "higher", interval: { level: 0.95, method: "resampling the 40 items" } },
  data: {
    rows: LAYOUT_JUDGES.map(([id, label, right, tied, wrong, lo, hi], index) => ({
      id,
      label,
      value: Math.round((right / (right + tied + wrong)) * 1000) / 1000,
      lo,
      hi,
      count: `${right} of ${right + tied + wrong}`,
      rank_range: [1, 4] as [number, number],
      ...(index === 0 ? { tone: "good" as const, words: "first, within noise" } : {}),
    })),
  },
};

/** Each judge's rung pairs right, tied, and in the wrong order. */
export const outcomes: OutcomesView = {
  ditto_view: 2,
  kind: "outcomes",
  title: "Each judge's pairs, by outcome",
  summary: "claude-sonnet-5-medium puts 9 pairs in the wrong order; the others 3 to 5.",
  note: "Each bar is all of a judge's rung pairs, left to right: right order, tied, then wrong order.",
  data: {
    unit: "pairs",
    outcomes: [
      { id: "right", label: "right order" },
      { id: "tied", label: "tied" },
      { id: "wrong", label: "wrong order", tone: "bad" },
    ],
    rows: LAYOUT_JUDGES.map(([id, label, right, tied, wrong], index) => ({ id, label, counts: { right, tied, wrong }, ...(index === 0 ? { words: "the most wrong order" } : {}) })),
  },
};

/** How many of the 200 drafts each pair of judges scored within half a point, numbered so long names fit. */
const AGREE: (number | null)[][] = [
  [null, 151, 149, 160],
  [151, null, 196, 171],
  [149, 196, null, 169],
  [160, 171, 169, null],
];
export const agreementCounts: HeatmapView = {
  ditto_view: 2,
  kind: "heatmap",
  title: "Drafts each pair scored within 0.5",
  summary: "The two fable judges agree most (196 of 200).",
  metric: { label: "share within 0.5", better: "higher", decimals: 2 },
  data: {
    mode: "matrix",
    numbered: true,
    scale: "data",
    row_label: "Judge",
    cell_label: "drafts the two judges scored within 0.5, of 200",
    rows: LAYOUT_JUDGES.map(([, label]) => label),
    columns: LAYOUT_JUDGES.map(([, label]) => label),
    cells: AGREE.map((row) => row.map((agree) => (agree === null ? null : { value: agree / 200, count: String(agree), n: 200 }))),
  },
};

/** The drafts the judges split on, with each judge's score, and the items to fix first. */
export const items: ItemsView = {
  ditto_view: 2,
  kind: "items",
  title: "Drafts the judges split on",
  summary: "2 broken items to fix, and 4 drafts the judges split on.",
  data: {
    row_label: "Split draft",
    columns: LAYOUT_JUDGES.map(([id, label], index) => ({ id, label, short: String(index + 1) })),
    emphasis_label: "the score 1.5 or more from the judges' median",
    flagged: [
      { id: "pr61200-r1", label: "pr61200-r1", reason: "Fix: every judge scored the copied comment 1 or 2" },
      { id: "pr61207-r1", label: "pr61207-r1", reason: "Fix: every judge scored the copied comment 1 or 2" },
    ],
    rows: [
      { id: "pr61235-r1:partial", label: "pr61235-r1", detail: "partial", values: { j_sonnet: 5, j_fable_med: 3, j_fable_high: 3, j_astra: 3 }, emphasis: ["j_sonnet"] },
      { id: "pr61263-r1:paraphrase", label: "pr61263-r1", detail: "paraphrase", values: { j_sonnet: 3, j_fable_med: 5, j_fable_high: 5, j_astra: 4.5 }, emphasis: ["j_sonnet"] },
      { id: "pr61291-r1:offtopic", label: "pr61291-r1", detail: "off-topic", values: { j_sonnet: 1, j_fable_med: 4, j_fable_high: 4, j_astra: 2.5 } },
      { id: "pr61312-r1:partial", label: "pr61312-r1", detail: "partial", values: { j_sonnet: 4.67, j_fable_med: 3, j_fable_high: 3, j_astra: null } },
    ],
  },
};

/** What the study tested, open the first time and folded after. */
export const tested: SectionView = {
  ditto_view: 2,
  kind: "section",
  title: "What we tested",
  summary: "40 review comments · 5 drafts each · 4 judges · 1,000 of 1,000 calls",
  data: {
    id: "tested",
    open: "first_visit",
    terms: [
      { term: "Data", words: "40 of your review comments on acme/api pull requests, Nov 3 – Dec 2." },
      { term: "verbatim", words: "your real comment, copied word for word" },
      { term: "paraphrase", words: "the same points, reworded" },
      { term: "partial", words: "some of your points, others left out" },
      { term: "plausible", words: "sounds like a review, misses your point" },
      { term: "off-topic", words: "a review of a different change" },
      { term: "Right order", words: "verbatim = paraphrase > partial > plausible > off-topic" },
      { term: "Best", words: "the judge that most often scores the better of two drafts higher." },
    ],
    views: [
      {
        kind: "table",
        title: "The judges",
        summary: "4 judges; claude-sonnet-5-medium's score is the mean of 3 calls.",
        data: {
          columns: [{ label: "Judge" }, { label: "Thinking" }, { label: "Calls per score" }],
          rows: LAYOUT_JUDGES.map(([, label], index) => [label, label.split("-").pop()!, index === 0 ? 3 : 1]),
        },
      },
    ],
  },
};

/** The first question, as a section a reply can hold by itself. */
export const section: SectionView = {
  ditto_view: 2,
  kind: "section",
  title: "Which judge puts your drafts in the right order?",
  summary: "No clear winner: all 4 at 78–83% of pairs in the right order; ranges overlap.",
  data: {
    id: "order",
    terms: [
      { term: "pair", words: "two drafts of one item, one better than the other; 9 per item." },
      { term: "right order", words: "the better draft scored higher, e.g. claude-fable-5-2-medium on pr61235-r1: verbatim 5, partial 3." },
    ],
    views: [{ ...order, ditto_view: undefined }],
    how_to_read: [
      { term: "dot", words: "the share of a judge's pairs in the right order." },
      { term: "line", words: "its 95% range: the share recounted on 4,000 resamples of the 40 items." },
      { term: "rank 1–4", words: "the ranks it could hold given that noise." },
    ],
  },
};

/** The whole result: the verdict as the title, then one section per question. */
export const answers: ExperimentView = {
  ditto_view: 2,
  kind: "experiment",
  title: "No judge orders your drafts clearly better than the others",
  summary: "Which judge orders my review ladder like I do?",
  data: {
    question: "Which judge orders my review ladder like I do?",
    compared: "4 judges, by rung pairs in the right order",
    views: [
      tested,
      { ...section, ditto_view: undefined },
      {
        kind: "section",
        title: "How does each judge get pairs tied or in the wrong order?",
        summary: "claude-sonnet-5-medium puts 9 pairs in the wrong order; the others 3–5.",
        data: {
          id: "mistakes",
          terms: [
            { term: "tied", words: "same score, e.g. pr61214-r1: plausible 1, off-topic 1." },
            { term: "wrong order", words: "the worse draft scored higher, e.g. pr61242-r1: partial 5, paraphrase 4." },
          ],
          views: [{ ...outcomes, ditto_view: undefined }],
          how_to_read: [{ words: "Each bar is all of a judge's pairs, left to right: right order, tied, then wrong order in red." }],
        },
      },
      {
        kind: "section",
        title: "Do the judges agree with each other?",
        summary: "claude-fable-5-2-medium and claude-fable-5-2-high agree most (196 of 200); claude-sonnet-5-medium differs most from the rest.",
        data: {
          id: "agree",
          terms: [{ term: "within 0.5", words: "scores differ by half a point or less: 4 and 4.5 agree, 4 and 5 don't." }],
          views: [{ ...agreementCounts, ditto_view: undefined }],
        },
      },
      {
        kind: "section",
        title: "Which items should you read?",
        summary: "2 broken items to fix, and 4 drafts the judges split on.",
        data: { id: "items", views: [{ ...items, ditto_view: undefined }], how_to_read: [{ term: "split draft", words: "the judges' scores for one draft differ by 1.5 points or more." }] },
      },
    ],
  },
};

/** An agent's chat reply with one view, and one that fails the check. */
export const REPLY = `Here is how the judges order the ladder:

\`\`\`ditto-view
${JSON.stringify({ ...ranking, data: { rows: ranking.data.rows.slice(0, 5) }, title: "Top 5 judges by rung pairs ordered right" })}
\`\`\`

And per draft:

\`\`\`ditto-view
{ "ditto_view": 2, "kind": "pie", "title": "Share of ties", "summary": "opus-4-8 ties most often.", "data": {} }
\`\`\`
`;

/** A disk map for the treemap: folders as groups of the items in them, colored by what can go. */
export const diskMap: TreemapTile[] = [
  {
    id: "repos",
    label: "repos",
    value: 180,
    children: [
      { id: "widgets-target", label: "widgets/target", value: 150, tone: "danger", detail: "Can be deleted", busy: "Cleaning 41%" },
      { id: "widgets-old", label: "widgets-old-branch", value: 7.9, tone: "warning", detail: "Check first" },
      { id: "gadgets-node", label: "gadgets/node_modules", value: 3.1, tone: "danger", detail: "Can be deleted" },
    ],
  },
  {
    id: "home",
    label: "home",
    value: 158,
    children: [
      { id: "pictures", label: "Pictures", value: 90 },
      { id: "uv", label: ".cache/uv", value: 20, tone: "danger", detail: "Can be deleted" },
      { id: "sessions", label: ".codex/sessions", value: 6, tone: "warning", detail: "Check first" },
      { id: "npm", label: ".npm/_cacache", value: 4.2, tone: "danger", detail: "Can be deleted" },
      { id: "docs", label: "Documents", value: 31 },
    ],
  },
  { id: "docker", label: "Docker volumes", value: 38, tone: "warning", detail: "Check first" },
  { id: "freed", label: "Freed today", value: 12, tone: "success", detail: "Freed" },
];
