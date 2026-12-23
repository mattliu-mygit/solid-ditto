# solid-ditto/viz: charts that agents describe in JSON

Status: written for discussion 2026-12-09; decided and built 2026-12-10 as `solid-ditto/viz`. The
last section, "Decided 2026-12-10", records the decisions, and where the build differs from the
proposal above it. [REFERENCE.md](REFERENCE.md)'s Viz section is the reference for the API. Monopole is now Golem. Version 2 of
the format (solid-ditto 0.3.0, the top six additions of [viz-research.md](viz-research.md)) adds
`metrics`, `dist`, `bump`, the scatter frontier, the heatmap matrix, and facets; [REFERENCE.md](REFERENCE.md) describes
them.

The idea: an agent writes a small JSON description of a chart (a "view") into a chat message or an
experiment result, and any app (Monopole, Prompting Time, Whooper) draws it with the same Solid
components, themed by Sigil's `--s-*` variables, the charts' palette among them (`--s-chart-*`). The library checks the JSON, draws it, and
calls the app back on a click. It keeps no data and runs no agent code.

## Why: Monopole's judge-efficacy chat

Monopole chat `chat-898a2264` ran three hill climbs asking which judge models score PR-review drafts
well. In round 2 (`exp-2ed07b69`) the plan's five arms were not candidates. They were a known
quality ladder of canned drafts, best first: verbatim, paraphrase, partial, plausible, offtopic.
What was being compared were the 20 custom steps, one per judge model (`j_opus48_med`, `j_swe2`,
…), each scoring `closeness` from 1 to 5.

Monopole's result page compared arms with the base arm, as for a skill change:

> verbatim vs plausible: +2.80 (95% range +2.33 to +3.27), beats plausible

That line says the ladder is a ladder, which was known before the run. The question was which
judge orders the ladder best. The agent answered it by computing numbers offline and writing a
markdown table into the chat; no chart showed it.

The same data, scored two reasonable ways, crowns opposite judges (computed from
`experiment_calls` for `exp-2ed07b69`; 5 items, each judge scored every arm once per item; the
last column counts the 9 rung pairs per item other than verbatim–paraphrase, 45 in all):

| Judge | mean closeness per rung (verbatim → offtopic) | partial − plausible gap | rung pairs ordered right, per item |
| --- | --- | --- | --- |
| claude-opus-4-8-medium | 5.0 5.0 3.8 1.6 1.4 | **2.2** (best) | 0.80 (7 ties, 2 wrong) |
| claude-sonnet-5-5-medium | 5.0 5.0 3.5 1.4 1.0 | 2.1 | 0.80 (9 ties) |
| gpt-5.6-sol (codex) | 5.0 5.0 3.1 1.4 1.0 | 1.7 | 0.89 |
| swe-2-medium | 5.0 5.0 2.6 2.2 1.4 | **0.4** (worst) | **0.91** (best, but 3 wrong) |

Rank correlation of the rung means with the known order is about 1.0 for all 20 judges, so it can't
tell them apart. Three things follow for the design:

1. A plan has to say what is compared (here: steps) and by which metric, or the page can only
   guess "arms against the base".
2. A leaderboard alone hides why a judge leads. The page needs a chart of each judge's score per
   rung beside it, so a reader sees that opus-4-8 spreads the middle rungs apart and swe-2 squeezes
   them together.
3. The known order needs ties: under this rubric verbatim and paraphrase should both score 5.

## Goals

- One JSON format for a handful of chart kinds that an agent can write correctly on the first try,
  and that a person can read in the raw JSON.
- The same view draws the same way in every app; apps theme it, they don't rebuild it.
- Any Monopole hill climb gets a result chart that answers its own question: arms against a base,
  judges against a known order, judges against labeled answers, models, prompts.
- Accessible as the rest of the library: every view has a sentence of text, a table form, words
  beside every color, marks that open on click or Enter, never on hover.
- Safe with JSON from an agent: no code, no URLs, bounded size.

## Non-goals

- A general chart grammar such as Vega-Lite. Agents that need an unusual chart can still write a
  table or an image.
- Statistics in the library. The producer (Monopole, or the agent) computes means, ranges, and
  correlations. The library only does what drawing needs: sort, best-so-far, and flagging a rung
  out of order.
- Fetching data. Every number is inline in the view.
- Dashboards, layout grids, zoom, brushing, animation.

## Use cases

| Who writes the view | Where it appears | Kind | Example |
| --- | --- | --- | --- |
| Monopole, from the plan's `compare` block | experiment Result | ranking | judges by partial − plausible gap |
| Monopole | experiment Result | ladder | each judge's mean per rung, out-of-order rungs flagged |
| Monopole (today's comparison) | experiment Result | intervals | each skill arm vs the base with its 95% range |
| Monopole | hill-climb list | series (best so far) | each hill climb's top value, oldest first |
| Monopole | experiment Result | heatmap | items × arms, or judge family × thinking level |
| Monopole | experiment Result | scatter (agreement) | judge 1 vs judge 2 per answer, or chair vs member mean |
| Agent in a Monopole chat | chat message | any | "chair score vs best member" across 9 panels |
| Claude, Codex, or Devin in a transcript Prompting Time shows | message text | table, ranking | benchmark numbers a coding agent found |
| Whooper's Ask | answer text | table, series | review latency per week for a repository |

Prompting Time shows transcripts from harnesses it doesn't control, where the only output is text.
So a view must work as text inside a message, not only as a tool call.

## What others do

| Product | How a chart is described | What we take | What we leave |
| --- | --- | --- | --- |
| [Vega-Lite](https://vega.github.io/vega-lite/) | `data` + `mark` + `encoding` (field, type), transforms, expressions | field labels, units, typed axes | the grammar: many valid specs per chart, `data.url` fetches, an expression language that had an XSS bug as late as [Nov 2025 (CVE-2025-59840)](https://github.com/vega/vega/security/advisories/GHSA-7f2v-3qq3-vvjf) |
| [Observable Plot](https://observablehq.com/plot/) | marks (dot, rule, line, cell, text) with channels | marks as the drawing vocabulary inside our components | JavaScript as the spec |
| [W&B custom charts](https://docs.wandb.ai/guides/app/features/custom-charts) | a saved Vega-Lite preset + a table + a map from preset fields to columns (`wandb.plot_table`) | **fixed presets the producer fills with data** | writing Vega |
| MLflow compare runs | pick a chart type (parallel coordinates, scatter, box, contour), pick metrics from menus | scatter and box as kinds | parallel coordinates (hard to read, hover-driven) |
| [Braintrust](https://docs.braintrust.dev/evaluate/compare-experiments), [LangSmith](https://docs.langchain.com/langsmith/compare-experiment-results) | a baseline experiment; per-row score deltas, green improvements, red regressions, counts of each | intervals and table cells with a tone and a word | the baseline as the only framing |
| [ChatGPT data analysis](https://help.openai.com/en/articles/8437071-data-analysis-with-chatgpt) | Python draws; bar, line, pie, scatter become interactive; "View as table" | **a table form for every chart** | hover to read values |
| [Claude artifacts](https://newsletter.pragmaticengineer.com/p/how-anthropic-built-artifacts) | the model writes React (recharts) or HTML, run in a sandboxed iframe with a strict CSP | — | running model-written code; it needs a sandbox and isn't themeable |
| [Vercel AI SDK](https://ai-sdk.dev/docs/ai-sdk-ui/generative-user-interfaces), [assistant-ui tool UIs](https://www.assistant-ui.com/docs/tools/tool-ui) | the model calls a tool; the app maps `tool-<name>` parts to its own component | a tool call as one way to attach a view | tool calls as the only way (transcripts have none) |
| [json-render](https://github.com/vercel-labs/json-render), [A2UI](https://a2ui.org/) (Google, Dec 2025) | the app publishes a catalog of trusted components; the model emits JSON that names only those; no code | **catalog of kinds, validated JSON, a prompt generated from the catalog** | general UI trees and actions |

The newest products agree: the model emits declarative JSON limited to components the app trusts
(json-render, A2UI), or a tool call the app renders (AI SDK, assistant-ui). Only Claude artifacts
run model code, and they need an isolated origin to do it.

## The view format

The format is written once, in `AGENT_GUIDE` (`src/viz/guide.ts`): every kind, its fields, and an
example of each, which a test checks. `src/viz/spec.ts` has the matching types and `validateView`.
The reasons behind its shape:

- **One envelope.** Every view has `ditto_view` (the format version), `kind`, a `title`, a
  one-sentence `summary` shown above the chart and read by screen readers, an optional `metric`,
  and its `data`, so an app that doesn't know a kind still shows the summary and the raw JSON.
- **Color always with a word.** The agent never picks a color. It may give a row a `tone` (`good`,
  `bad`, `warn`, or `neutral`), and the library writes a word beside the mark in that tone's color.
  Series and groups take colors from a fixed 16-color list in the order they appear, each with a
  marker shape and its number, so color is never the only key.
- **`ref` reaches only the app.** A row, line, or point a click can pick has an `id` and may carry a
  `ref`, an opaque string such as `"experiment:exp-2ed07b69"`, which the library passes to
  `onPick(ref)` and never treats as a link.
- **What every kind gets for free:** the summary above the chart and the title as the figure's
  name; "Show as table", the same data as a table, so a screen-reader user never needs the SVG;
  marks that are focusable buttons with their whole meaning in their names, whose values a click or
  Enter writes under the chart; axis labels with units, and which way is better.

## How a hill-climb plan names what it compares

Today a Monopole plan has `arms`, `steps`, and `primary_metric`, and the result always compares
arms with a base arm. Proposed: an optional `compare` block in the plan. Without it, the plan means
what it means today.

```json
"compare": {
  "what": "steps",
  "members": [
    { "step": "j_opus48_med", "label": "claude-opus-4-8-medium", "tags": { "family": "opus", "level": "medium", "provider": "devin" } },
    { "step": "j_swe2", "label": "swe-2-medium", "tags": { "family": "swe", "level": "medium", "provider": "devin" } }
  ],
  "score": "closeness",
  "reference": { "known_order": [["verbatim", "paraphrase"], "partial", "plausible", "offtopic"] },
  "metric": { "id": "rung_gap", "between": ["partial", "plausible"] }
}
```

| `what` | Members are | Arms are | Example |
| --- | --- | --- | --- |
| `arms` (today) | arms | the candidates | skill version vs base |
| `steps` | custom steps, each a judge or a panel | fixtures, such as a quality ladder | the judge study; chairs vs members |
| `models` | arms that differ only by model | the candidates | which drafter model writes best |
| `prompts` | arms that differ only by prompt or skill | the candidates | prompt A/B/C |

| `reference` | Built-in metrics | What the metric measures | Watch out |
| --- | --- | --- | --- |
| `{ "base": "plausible" }` (today) | `delta_vs_base` | mean per-item difference from the base, with a 95% range from resampling items | meaningless when arms are fixtures |
| `{ "known_order": [...] }` | `rung_gap` (two named rungs) | mean score of one rung minus the other | picks one pair; say which |
| | `pairwise_order` | share of rung pairs, per item, the member scores in the right order; ties count as not right | punishes ties, as swe-2's 0.91 vs opus-4-8's 0.80 shows |
| | `spearman_of_means` | rank correlation of rung means with the order | 1.0 for every judge on an easy ladder |
| `{ "labels": "answers/label.json" }` (a correct score per item) | `exact`, `within_one`, `mean_abs_error`, `kappa` | agreement with the labeled score | needs labeled items |
| `{ "member": "j_opus55_med" }` | `agreement` | agreement with another member, such as a replicate | gives the noise floor |

From the `compare` block, Monopole's result gains one generic `leaderboard`:

```json
"leaderboard": { "what": "steps", "metric": { "id": "rung_gap", "label": "partial − plausible gap", "unit": "points", "better": "higher" },
  "rows": [{ "id": "j_opus48_med", "label": "claude-opus-4-8-medium", "value": 2.2, "lo": null, "hi": null, "n": 5 }] }
```

and the page draws it as a `ranking`, plus a `ladder` when the reference is a known order, plus a
`heatmap` over two tags when members carry tags (family × level). The verdict line comes from the
leaderboard ("opus-4-8-medium leads sonnet-5-5-medium by 0.1, within noise"). Install and the
accept rule stay for `what: "arms"`; a judge study has nothing to install, so the page hides them.
Today's comparison becomes the special case `{ "what": "arms", "reference": { "base": … }, "metric":
{ "id": "delta_vs_base" } }`, drawn as `intervals`. The climb chart across hill climbs plots each
one's leaderboard top value, and only joins hill climbs that share a metric.

## How agents attach views

| Way | Where | Checked when | Works in |
| --- | --- | --- | --- |
| A fenced block in message text: ```` ```ditto-view ```` + JSON | any chat message | when the app draws it | every app, including transcripts from Claude, Codex, Devin |
| A Monopole action, `experiment-view-add <id> <file>` | the experiment's result, saved | when written; problems go back to the agent with codes, as plan problems do | Monopole |
| Derived from the plan's `compare` block | the experiment's result | never wrong: Monopole builds it | Monopole |
| A tool call, `show_view(view)` | the message's tool part | when called | apps whose agent can call app tools (Monopole chat) |

Apps keep their Markdown renderer and hand it one piece: for a code fence whose language is
`ditto-view`, draw `<ViewBlock source={code} streaming={…} />` (Ditto's `Markdown` takes a `fences`
prop for this). While the fence is still streaming and its JSON doesn't check yet, ViewBlock shows
"Drawing chart…". A view that fails the check shows its title, summary, problems, and the raw JSON,
so nothing is lost.

The library also exports `AGENT_GUIDE`, a short markdown text (kinds, fields, limits, one example
each; a test checks every example) for skills and system prompts, as json-render's
`catalog.prompt()` does.

## Safety: the view is untrusted input

| Rule | Why |
| --- | --- |
| No expressions, templates, HTML, CSS, or functions in any field; text renders as text nodes | nothing in a view runs |
| No URLs or `href`; `ref` is opaque and only reaches the app's `onPick` | a view can't send the reader anywhere or fetch anything |
| Colors only through `tone` and series order | no hex colors, no styling that breaks contrast |
| The JSON is at most 1 MB; nothing else has a count limit. Tables and heatmaps show their first rows with "Show all"; charts scroll in a box the reader can make taller | a hostile or confused agent can't freeze the page, and a large honest view still draws |
| Numbers must be finite; IDs unique per view; unknown fields rejected | the agent learns about a typo instead of a silent blank |
| No id, name, or key equal to an `Object.prototype` member such as `constructor` or `__proto__` | the charts look ids up in plain objects; such a name finds the built-in and draws NaN or wrong text |
| Over 1 MB: reject with `too_large`, showing the summary and the reason; never truncate | a cut chart can mislead; the agent can summarize and retry |
| Unknown `kind` or `ditto_view`: show `summary` and the raw JSON | old apps degrade to text |

`validateView(json)` returns `{ ok: true, view }` or `{ ok: false, problems: [{ code, path, message }] }`.
Its module (`src/viz/spec.ts`) imports nothing from Solid, so Node tools and tests can call it; it is
exported from `solid-ditto/viz`.

## Package

- `solid-ditto/viz`: `ViewFigure` (draws a checked view), `ViewBlock` (checks text, then draws),
  `validateView`, `AGENT_GUIDE`, `VIEW_FENCE`, and the TypeScript types. The per-kind
  components stay internal until an app needs one with typed props.
- No new runtime dependencies: SVG drawn by hand, ported from Golem's charts (`charts/common.ts`:
  `scale`, `niceStep`, `pressKeys`). The larger view's dialog uses the core's Zag.js dialog.
- Colors for the charts only, in Sigil's chart group: `--s-chart-series-1` … `--s-chart-series-16`,
  the tone colors (`--s-chart-positive`, `-negative`, `-warning`, `-neutral`), and `--s-chart-heat`
  (the color heat cells mix toward), light and dark, set in `theme.ts`.

| Monopole chart today | Becomes |
| --- | --- |
| `DiffChart` in `Result.tsx` | `intervals` |
| `ClimbHistory.tsx` | `series` with `derive: "best_so_far"`, `ref` per point to open a hill climb |
| `ItemArmHeatmap.tsx` | `heatmap` (row click opens the item via `onPick`) |
| `JudgeAgreement.tsx` | `scatter` with `diagonal` |
| `RunTimeline.tsx` | `series` with `x.kind: "time"` |
| `ScoreDistributions.tsx` | stays in Monopole for now; a `dots` kind later if a second app needs it |

## The choices as posed on 2026-12-09

### 1. How expressive is the format?

| Option | For | Against |
| --- | --- | --- |
| **A. Seven fixed kinds (proposed)** | one right way per chart; agents get it right; every kind has a table form and tested accessibility | a chart outside the seven needs a new kind or a table |
| B. A Vega-Lite subset | agents already know Vega-Lite; many charts | many specs per chart; hard to make accessible and validate; we'd own a subset that drifts from Vega-Lite |
| C. A mark grammar like Observable Plot (dot, rule, line, cell, text + channels) | flexible, still no code | the agent assembles charts from parts and gets axes, ties, and words wrong; accessibility per mark, not per chart |

### 2. Who computes a hill climb's metric?

| Option | For | Against |
| --- | --- | --- |
| A. Monopole only, from the plan's `compare` block | checked, reproducible, the same on every page | each new reference or metric is Rust work |
| B. The agent only, attaching views | no Monopole change; any analysis | numbers aren't reproducible; each chat re-does the math; the result page still says "arms vs base" |
| **C. Both (proposed)**: Monopole computes the built-in metrics above; agents attach extra views for the rest | the common cases are right by default; agents aren't boxed in | two places views come from; the page has to label agent views as the agent's |

### 3. Where does a view in a chat live?

| Option | For | Against |
| --- | --- | --- |
| **A. Fenced `ditto-view` block (then `sc-view`) in text (proposed default)** | works in every transcript and every harness; survives copy and export | the agent can write broken JSON; checked late |
| B. A tool call | checked at call time; typed | needs a tool the agent can call; transcripts from other harnesses have none |
| Both | best of each | two paths to test |

### 4. More colors in the library

DESIGN.md allows three meanings of color: danger, the accent, and neutrals. Charts need green for
"better", orange for "check", and up to 8 series colors.

| Option | For | Against |
| --- | --- | --- |
| **A. Add good, warn, and series colors for viz only (proposed; built as `--dt-*`)** | matches Monopole's charts and Braintrust/LangSmith green and red | breaks the three-meanings rule for the chat components unless scoped to viz |
| B. Keep three meanings; use shapes and words for good and warn | the rule stays | weaker at a glance; most trackers readers know use green and red |

## Decided 2026-12-10

1. **Fixed kinds** (option 1A): `ranking` (leaderboard with optional ranges), `intervals`, `ladder`
   (one line per member across the rungs in their known order, which shows above the chart),
   `heatmap` (a click on a cell or a row writes its values), `series` (with a dashed best-so-far
   option), `scatter` (with an optional agreement diagonal), `table`, and an `experiment` composite:
   question, what is compared, verdict, leaderboard, and child views, drawn compact in chat or full
   in a panel.
2. **Metrics are computed by the app** (Golem) and passed in; agents may attach extra views
   (option 2C). The library computes only what drawing needs: sorting, best so far, ranks, and
   rungs out of order.
3. **Fenced `ditto-view` blocks** in chat (option 3A), renamed from `sc-view`, with `parseViewBlocks`,
   `ViewBlock`, `validateView`, and `AGENT_GUIDE`.
4. **More colors, scoped to viz** (beyond option 4A): 16 categorical colors in light and dark, each
   with a marker shape and the item's number so color is never the only signal, and green, red,
   orange, and gray tone words written beside the mark.
5. **Large views are never cut silently.** Instead of the per-kind limits above: tables and
   heatmaps show their first rows with "Show all N rows"; charts scroll inside their box; every
   view's box has a drag handle that also takes the arrow keys, and "Open larger" (since 2026-12-10 "Maximize", see DESIGN.md) calls the app's
   `onOpenLarger(view)` (Golem shows it in its right panel) or opens a full-size dialog. Only views
   over 1 MB are rejected, with the summary and the reason.
6. The code lives in this repository as `solid-ditto/viz`, a separate entry, so chat-only apps don't
   load it.

Still open: Golem's `compare` block (section "How a hill-climb plan names what it compares") and
which metric the judge study should lead with, `rung_gap` or `pairwise_order`. The gallery's
leaderboard uses `pairwise_order`.

## Added 2026-12-11: one answer per question

Golem's judge-study result was redesigned as one answer per question: the verdict as the
experiment's title, "What we tested" open on the first visit and folded after, then one folded
section per question, each with its one-line answer, the terms it needs (one line each, with an
example from the data), a chart, and a closed "How to read this". The pieces it needed are generic:

- **`section`**, a question folded to its answer, with its open state kept under a key the app
  passes (`ViewFigure`'s `remember`), since only the app knows which experiment it is showing.
  Sections draw in place even in a compact experiment: folded, each costs two lines.
- **`outcomes`**, a bar per row split into counted outcomes, the counts written in words, so "9 in
  the wrong order" is read, not estimated from a bar. Only outcomes with a tone get a color.
- **`items`**, the items worth reading: flagged items by reason, then items × columns with the
  outlying value bold, because per-item disagreement is where people act (Braintrust sorts by
  regressions; LangSmith's Align Evals sorts to the unaligned cases).
- The heatmap matrix gained `count` per cell and `numbered` columns, so the agreement table reads as
  counts with their n, as MT-Bench reports judge agreement, and long names fit a side panel.
- A ranking or intervals mark with a tone word takes the tone's color, so the leader is green beside
  "first"; the marks are larger.
