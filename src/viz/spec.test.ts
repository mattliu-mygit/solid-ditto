import { describe, expect, it } from "vitest";
import { agreement, agreementCounts, answers, bump, counts, experiment, freeSpace, frontier, heatmap, intervals, items, judges, ladder, latency, order, outcomes, ranking, scatter, section, series, strips, table, tested } from "../../gallery/viz-fixtures";
import { AGENT_GUIDE } from "./guide";
import { MAX_VIEW_BYTES, validateView, type Problem } from "./spec";

const codes = (input: unknown) => {
  const result = validateView(input);
  return result.ok ? [] : result.problems.map((p: Problem) => `${p.code} ${p.path}`);
};

const base = { ditto_view: 2, kind: "ranking", title: "T", summary: "S.", data: { rows: [{ id: "a", label: "A", value: 1 }] } };

describe("validateView", () => {
  it("accepts every gallery fixture, as objects and as text", () => {
    for (const view of [ranking, intervals, ladder, heatmap, series, freeSpace, scatter, table, judges, agreement, strips, counts, latency, frontier, bump, experiment, order, outcomes, agreementCounts, items, tested, section, answers]) {
      expect(codes(view)).toEqual([]);
      expect(validateView(JSON.stringify(view))).toMatchObject({ ok: true, view: { kind: view.kind } });
    }
  });

  it("accepts every example in AGENT_GUIDE", () => {
    const examples = [...AGENT_GUIDE.matchAll(/```json\n(.*)\n```/g)].map((m) => m[1]);
    expect(examples).toHaveLength(15);
    for (const example of examples) expect(codes(example)).toEqual([]);
  });

  it("rejects an unknown kind, keeping the title and summary for the page", () => {
    for (const kind of ["pie", "toString", "constructor", "__proto__"])
      expect(validateView({ ...base, kind })).toEqual({ ok: false, title: "T", summary: "S.", problems: [expect.objectContaining({ code: "unknown_kind", path: "/kind" })] });
  });

  it("rejects an unknown version, text that isn't JSON, and JSON that isn't an object", () => {
    expect(codes({ ...base, ditto_view: 3 })).toEqual(["unknown_version /ditto_view"]);
    expect(codes('{"ditto_view": 1,')).toEqual(["not_json "]);
    expect(codes("[1, 2]")).toEqual(["not_object "]);
  });

  it("rejects a view over 1 MB whole, with the reason, and never cuts it", () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => ({ id: `row-${i}`, label: `a judge with a long name number ${i}`, value: i }));
    const big = { ...base, data: { rows } };
    expect(JSON.stringify(big).length).toBeGreaterThan(MAX_VIEW_BYTES);
    const result = validateView(big);
    expect(result).toMatchObject({ ok: false, title: "T", summary: "S.", problems: [{ code: "too_large", path: "" }] });
    expect(validateView(JSON.stringify(big))).toMatchObject({ ok: false, problems: [{ code: "too_large" }] });
    // Many rows under the limit are fine: nothing else is limited.
    expect(codes({ ...base, data: { rows: rows.slice(0, 2_000) } })).toEqual([]);
  });

  it("names each bad encoding with its path", () => {
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: "0.91" }] } })).toEqual(["wrong_type /data/rows/0/value"]);
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: Number.NaN }] } })).toEqual(["not_finite /data/rows/0/value"]);
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: 1, color: "#f00" }] } })).toEqual(["unknown_field /data/rows/0/color"]);
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: 1, tone: "green" }] } })).toEqual(["bad_value /data/rows/0/tone"]);
    expect(codes({ ...base, title: undefined })).toEqual(["missing /title"]);
    expect(codes({ ...base, title: "x".repeat(201) })).toEqual(["too_long /title"]);
    expect(codes({ ...base, data: { rows: [base.data.rows[0], base.data.rows[0]] } })).toEqual(["duplicate_id /data/rows/1/id"]);
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: 1, lo: 2, hi: 0 }] } })).toEqual(["bad_range /data/rows/0"]);
    expect(codes({ ...base, metric: { label: "cost", scale: "log", min: 0 } })).toEqual(["bad_value /metric/min"]);
  });

  it("checks lengths, rungs, points, and times against each other", () => {
    expect(codes({ ...heatmap, data: { ...heatmap.data, cells: [[1, 2]] } })).toContain("bad_shape /data/cells");
    expect(codes({ ...table, data: { ...table.data, rows: [["only one"]] } })).toEqual(["bad_shape /data/rows/0"]);
    expect(codes({ ...ladder, data: { ...ladder.data, members: [{ id: "x", label: "X", values: { verbatim: 5, excellent: 4 } }] } })).toEqual(["bad_value /data/members/0/values/excellent"]);
    expect(codes({ ...series, data: { ...series.data, lines: [{ id: "a", label: "A", points: [[1, 2, 3]] }] } })).toEqual(["bad_shape /data/lines/0/points/0"]);
    expect(codes({ ...series, data: { x: { label: "day", kind: "time" }, lines: [{ id: "a", label: "A", points: [["yesterday", 2]] }] } })).toEqual(["bad_time /data/lines/0/points/0/0"]);
    expect(codes({ ...series, data: { x: { label: "day", kind: "time" }, lines: [{ id: "a", label: "A", points: [["2026-12-10T09:00:00Z", 2]] }] } })).toEqual([]);
    expect(codes({ ...series, data: { x: { label: "day", kind: "time", time_zone: "utc" }, lines: [{ id: "a", label: "A", points: [["2026-12-10T09:00:00Z", 2]] }] } })).toEqual([]);
    expect(codes({ ...series, data: { x: { label: "day", kind: "time", time_zone: "PST" }, lines: [] } })).toEqual(["bad_value /data/x/time_zone"]);
  });

  it("checks an experiment's leaderboard and child views, and refuses nested experiments", () => {
    expect(codes({ ...experiment, data: { ...experiment.data, leaderboard: { ...table, ditto_view: undefined } } })).toContain("bad_value /data/leaderboard/kind");
    expect(codes({ ...experiment, data: { ...experiment.data, views: [{ ...experiment, ditto_view: undefined }] } })).toEqual(["bad_value /data/views/0/kind"]);
    expect(codes({ ...experiment, data: { ...experiment.data, views: [{ ...ranking, ditto_view: undefined, data: { rows: [{ id: "a" }] } }] } })).toEqual([
      "missing /data/views/0/data/rows/0/label",
      "missing /data/views/0/data/rows/0/value",
    ]);
  });

  it("checks outcomes: 2 to 6 outcomes, counts by their ids, and whole counts", () => {
    expect(codes({ ...outcomes, data: { ...outcomes.data, outcomes: outcomes.data.outcomes.slice(0, 1) } })).toContain("bad_shape /data/outcomes");
    expect(codes({ ...outcomes, data: { ...outcomes.data, rows: [{ id: "a", label: "A", counts: { right: 3, lost: 1 } }] } })).toEqual(["bad_value /data/rows/0/counts/lost"]);
    expect(codes({ ...outcomes, data: { ...outcomes.data, rows: [{ id: "a", label: "A", counts: { right: 2.5, tied: -1 } }] } })).toEqual(["bad_value /data/rows/0/counts/right", "bad_value /data/rows/0/counts/tied"]);
    expect(codes({ ...outcomes, data: { ...outcomes.data, outcomes: [...outcomes.data.outcomes, outcomes.data.outcomes[0]] } })).toEqual(["duplicate_id /data/outcomes/3/id"]);
  });

  it("checks items: values and emphasis by column id, and what bold means", () => {
    const row = items.data.rows[0];
    expect(codes({ ...items, data: { ...items.data, rows: [{ ...row, values: { nobody: 1 } }] } })).toEqual(["bad_value /data/rows/0/values/nobody"]);
    expect(codes({ ...items, data: { ...items.data, rows: [{ ...row, emphasis: ["nobody"] }] } })).toEqual(["bad_value /data/rows/0/emphasis/0"]);
    expect(codes({ ...items, data: { ...items.data, emphasis_label: undefined } })).toEqual(["missing /data/emphasis_label"]);
    expect(codes({ ...items, data: { ...items.data, more: 1.5 } })).toEqual(["bad_value /data/more"]);
  });

  it("checks sections: charts only inside, ids unique in an experiment, and an open state it knows", () => {
    expect(codes({ ...section, data: { ...section.data, views: [{ ...tested, ditto_view: undefined }] } })).toEqual(["bad_value /data/views/0/kind"]);
    expect(codes({ ...section, data: { ...section.data, views: [{ ...experiment, ditto_view: undefined }] } })).toEqual(["bad_value /data/views/0/kind"]);
    expect(codes({ ...section, data: { ...section.data, open: "sometimes" } })).toEqual(["bad_value /data/open"]);
    expect(codes({ ...section, data: { ...section.data, terms: [{ term: "pair" }] } })).toEqual(["missing /data/terms/0/words"]);
    const views = answers.data.views!;
    expect(codes({ ...answers, data: { ...answers.data, views: [...views, views[1]] } })).toEqual([`duplicate_id /data/views/${views.length}/data/id`]);
    expect(codes({ ...section, metrics: [{ id: "pairs", label: "pairs" }] })).toContain("bad_value /metrics");
  });

  it("checks a heatmap's counts and numbered columns", () => {
    expect(codes({ ...agreementCounts, data: { ...agreementCounts.data, cells: agreementCounts.data.cells.map((row) => row.map((cell) => (cell === null ? null : { value: 0.5, count: 3 }))) } })).toContain("wrong_type /data/cells/0/1/count");
    expect(codes({ ...heatmap, data: { ...heatmap.data, numbered: true } })).toEqual(["bad_value /data/numbered"]);
  });

  it("reads ditto_view 1 as 2", () => {
    expect(validateView({ ...base, ditto_view: 1 })).toMatchObject({ ok: true, view: { ditto_view: 2 } });
  });

  it("checks metrics: by_metric with metrics, ids that exist, a default among them, and a target for better target", () => {
    const pairs = { id: "pairs", label: "pairs", better: "higher" };
    const multi = { ...base, metrics: [pairs, { id: "bias", label: "bias", better: "target", target: 0 }], metric_default: "pairs", data: { rows: [{ id: "a", label: "A", by_metric: { pairs: { value: 0.9, lo: 0.8, hi: 0.95, rank_range: [1, 3], count: "41/45" }, bias: null } }] } };
    expect(codes(multi)).toEqual([]);
    expect(codes({ ...multi, data: { rows: [{ id: "a", label: "A", value: 1 }] } })).toEqual(["missing /data/rows/0/by_metric"]);
    expect(codes({ ...multi, data: { rows: [{ id: "a", label: "A", by_metric: { cost: 1 } }] } })).toEqual(["bad_value /data/rows/0/by_metric/cost"]);
    expect(codes({ ...multi, metric_default: "cost" })).toEqual(["bad_value /metric_default"]);
    expect(codes({ ...multi, metrics: [pairs, { id: "bias", label: "bias", better: "target" }] })).toEqual(["missing /metrics/1/target"]);
    expect(codes({ ...multi, metrics: [pairs, pairs] })).toEqual(["duplicate_id /metrics/1/id", "bad_value /data/rows/0/by_metric/bias"]);
    expect(codes({ ...multi, metric: { label: "x" } })).toEqual(["bad_value /metric"]);
    expect(codes({ ...multi, data: { rows: [{ id: "a", label: "A", by_metric: { pairs: { value: 1, rank_range: [4, 2] } } }] } })).toEqual(["bad_range /data/rows/0/by_metric/pairs/rank_range"]);
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: 1, by_metric: { pairs: 1 } }] } })).toEqual(["bad_value /data/rows/0/by_metric"]);
    expect(codes({ ...table, metrics: [pairs] })).toContain("bad_value /metrics");
  });

  it("lets an experiment's children name its metrics by id, and only its metrics", () => {
    expect(codes({ ...judges, metrics: ["pairs"] })).toContain("bad_value /metrics");
    const leaderboard = experiment.data.leaderboard!;
    expect(codes({ ...experiment, data: { ...experiment.data, leaderboard: { ...leaderboard, metrics: ["pairs", "cost"] } } })).toContain("bad_value /data/leaderboard/metrics/1");
  });

  it("allows one id per facet, and the same id in two facets", () => {
    expect(codes(strips)).toEqual([]);
    const rows = [{ id: "a", label: "A", values: [1] }, { id: "a", label: "A", values: [2] }];
    expect(codes({ ...strips, data: { rows } })).toEqual(["duplicate_id /data/rows/1/id"]);
  });

  it("checks the new kinds' meaning: levels, bump lengths, log axes, the frontier's directions, and a matrix", () => {
    expect(codes({ ...counts, data: { ...counts.data, rows: [{ id: "a", label: "A", values: [1, 6] }] } })).toEqual(["bad_value /data/rows/0/values/1"]);
    expect(codes({ ...bump, data: { ...bump.data, rows: [{ id: "a", label: "A", values: [1] }] } })).toEqual(["bad_shape /data/rows/0/values"]);
    expect(codes({ ...bump, data: { ...bump.data, better: ["higher"] } })).toEqual(["bad_shape /data/better"]);
    expect(codes({ ...frontier, data: { ...frontier.data, points: [{ id: "a", x: 0, y: 0.8 }] } })).toEqual(["bad_value /data/x"]);
    expect(codes({ ...frontier, data: { ...frontier.data, y: { label: "y" } } })).toEqual(["missing /data/y/better"]);
    expect(codes({ ...agreement, data: { ...agreement.data, cells: agreement.data.cells.map((row, i) => row.map((cell, j) => (i === 1 && j === 0 ? 0.1 : cell))) } })).toEqual(["bad_value /data/cells/1/0"]);
    expect(codes({ ...agreement, data: { ...agreement.data, columns: [...agreement.data.columns].reverse() } })).toEqual(["bad_shape /data/columns"]);
    expect(codes({ ...agreement, metric: { label: "kappa" } })).toEqual(["missing /metric"]);
    expect(codes({ ...agreement, metric: { label: "kappa" }, data: { ...agreement.data, scale: "data" } })).toEqual([]);
    expect(codes({ ...agreement, data: { ...agreement.data, numbers: "some" } })).toEqual(["bad_value /data/numbers"]);
    expect(codes({ ...frontier, data: { ...frontier.data, intervals: "picked" } })).toEqual(["bad_value /data/intervals"]);
    expect(codes({ ...agreement, data: { ...agreement.data, mode: undefined, symmetric: true } })).toEqual([]);
    expect(codes({ ...counts, data: { ...counts.data, rows: [{ id: "a", label: "A", values: [1, 2], groups: ["x"] }] } })).toEqual(["bad_shape /data/rows/0/groups"]);
    expect(codes({ ...counts, data: { ...counts.data, stack: "sideways" } })).toEqual(["bad_value /data/stack"]);
  });

  it("rejects a bump view with no columns", () => {
    const empty = validateView({ ...bump, data: { columns: [], rows: [{ id: "a", label: "A", values: [] }] } });
    expect(empty).toMatchObject({ ok: false, problems: [{ code: "bad_shape", path: "/data/columns", message: "A bump view needs at least one column." }] });
  });

  it("rejects ids, names, and keys that every JavaScript object already has, naming the field and value", () => {
    const pairs = { id: "pairs", label: "pairs" };
    const multi = { ...base, metrics: [pairs], data: { rows: [{ id: "a", label: "A", by_metric: { pairs: 1 } }] } };
    // Each case renames one field to a built-in name; a renderer would look it up and find the built-in instead.
    expect(codes({ ...base, data: { rows: [{ id: "constructor", label: "A", value: 1 }] } })).toEqual(["bad_value /data/rows/0/id"]);
    expect(codes({ ...multi, metrics: [{ id: "toString", label: "t" }], data: { rows: [{ id: "a", label: "A", by_metric: { toString: 1 } }] } })).toEqual(["bad_value /metrics/0/id", "bad_value /data/rows/0/by_metric/toString"]);
    expect(codes({ ...multi, metric_default: "valueOf" })).toEqual(["bad_value /metric_default"]);
    expect(codes({ ...base, highlight: ["hasOwnProperty"] })).toEqual(["bad_value /highlight/0"]);
    expect(codes({ ...base, data: { rows: [{ id: "a", label: "A", value: 1, group: "isPrototypeOf", facet: "toLocaleString", extra: { constructor: 2 } }] } })).toEqual([
      "bad_value /data/rows/0/group",
      "bad_value /data/rows/0/facet",
      "bad_value /data/rows/0/extra/constructor",
    ]);
    expect(codes({ ...ladder, data: { ...ladder.data, order: [...ladder.data.order, "valueOf"] } })).toEqual(["bad_value /data/order/" + ladder.data.order.length]);
    expect(codes({ ...agreement, data: { ...agreement.data, rows: ["constructor", ...agreement.data.rows.slice(1)], columns: ["constructor", ...agreement.data.columns.slice(1)] } })).toEqual(["bad_value /data/rows/0", "bad_value /data/columns/0"]);
    expect(codes({ ...bump, data: { ...bump.data, columns: ["toString", ...bump.data.columns.slice(1)] } })).toEqual(["bad_value /data/columns/0"]);
    // JSON.parse keeps "__proto__" as an ordinary key, so a view written as text can carry it.
    expect(codes('{ "ditto_view": 2, "kind": "ranking", "title": "T", "summary": "S.", "data": { "rows": [{ "id": "a", "label": "A", "value": 1, "extra": { "__proto__": 2 } }] } }')).toEqual(["bad_value /data/rows/0/extra/__proto__"]);
    expect(validateView({ ...base, data: { rows: [{ id: "constructor", label: "A", value: 1 }] } })).toMatchObject({
      problems: [{ message: '"id" can\'t be "constructor": every JavaScript object already has a "constructor", so the chart would read the wrong thing. Use another name.' }],
    });
  });
});
