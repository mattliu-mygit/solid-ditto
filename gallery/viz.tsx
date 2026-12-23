import { render, type JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import "../src/styles.css";
import "./gallery.css";
import { Markdown } from "../src";
import { Treemap, validateView, ViewBlock, ViewFigure, type View } from "../src/viz";
import { Study, studyOnly, Switcher, themes } from "./study";
import { STUDY } from "./study-fixtures";
import { agreement, agreementCounts, answers, bump, counts, diskMap, edges, edgeValues, experiment, freeSpace, frontier, heatmap, intervals, items, judges, ladder, latency, order, outcomes, ranking, REPLY, scatter, section, series, strips, table } from "./viz-fixtures";

// The viz gallery: every view kind with the judge-ladder study's data, in a light and a dark theme,
// an experiment drawn compact (as in chat) and full (as in a panel), and an agent's reply with
// ditto-view blocks drawn through Markdown's fences. Every fixture passes validateView. At the top,
// Golem's judge study, full or compact as the dev switcher picks (gallery/study.tsx).
for (const view of [ranking, intervals, ladder, heatmap, series, freeSpace, scatter, table, judges, agreement, strips, counts, latency, frontier, bump, experiment, edges, edgeValues, order, outcomes, agreementCounts, items, section, answers, ...STUDY.map(([, view]) => view)]) {
  const result = validateView(view);
  if (!result.ok) throw new Error(`${view.title}: ${JSON.stringify(result.problems)}`);
}

function Section(props: { title: string; children: JSX.Element }) {
  return (
    <section class="g-section">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  );
}

function Theme(props: { mode: "light" | "dark" }) {
  const [picked, setPicked] = createSignal<string | null>(null);
  const [panel, setPanel] = createSignal<View | null>(null);
  const kinds: [string, View][] = [
    ["ranking", ranking],
    ["intervals", intervals],
    ["ladder", ladder],
    ["heatmap", heatmap],
    ["series", series],
    ["series over time, labeled in your time zone", freeSpace],
    ["scatter", scatter],
    ["table", table],
    ["ranking with metrics: pick the metric and the order", judges],
    ["bump: ranks across the two metrics", bump],
    ["heatmap, matrix mode: agreement", agreement],
    ["dist, points in small multiples: one highlight across the facets", strips],
    ["dist, auto: counts for 1–5 scores", counts],
    ["dist, auto: raincloud for 60 values a row", latency],
    ["scatter: frontier, log cost, thinking levels joined", frontier],
    ["ranking: the leader's dot in its tone's color, beside its word", order],
    ["outcomes: right order, tied, wrong order", outcomes],
    ["heatmap, matrix mode, numbered, with counts", agreementCounts],
    ["items: flagged items and the drafts the judges split on", items],
    ["section: a question folded to its answer", section],
  ];
  return (
    <div class="g-theme" data-theme={props.mode} role="group" aria-label={`${props.mode} theme`}>
      <h1>Ditto viz · {props.mode}</h1>
      <Study />
      <Show when={!studyOnly}>
      <For each={kinds}>
        {([kind, view]) => (
          <Section title={kind}>
            <ViewFigure view={view} mode="full" onPick={setPicked} pickLabel="Open the step" />
          </Section>
        )}
      </For>
      <p class="g-note" role="status">
        {picked() ? `Picked: ${picked()}` : "Nothing picked yet."}
      </p>
      <DiskMap mode={props.mode} />
      <Section title="values at the axis ends, full and compact 430 pixels wide (a side panel)">
        <div class="g-edges" data-edges="">
          <For each={[edges, edgeValues, { ...edgeValues, title: "Pass rates at the axis ends, as boxes", data: { ...edgeValues.data, mode: "box" as const } }]}>
            {(view) => (
              <>
                <ViewFigure view={view} mode="full" />
                <div class="g-side-panel">
                  <ViewFigure view={view} />
                </div>
              </>
            )}
          </For>
        </div>
      </Section>
      <Section title="series over time, compact and 120 pixels tall (chartHeight), as on a summary card">
        <div data-chart-height="">
          <ViewFigure view={{ ...freeSpace, title: "Free space since the first scan, 120 pixels tall" }} chartHeight={120} />
        </div>
      </Section>
      <Section title="experiment of sections: one answer per question, compact 430 pixels wide (a side panel) and full">
        <div class="g-edges" data-answers="">
          <ViewFigure view={answers} mode="full" remember={`gallery.${props.mode}.answers-full`} />
          <div class="g-side-panel">
            <ViewFigure view={answers} remember={`gallery.${props.mode}.answers-panel`} />
          </div>
        </div>
      </Section>
      <Section title="experiment, full: one metric picker and one highlight for every view">
        <ViewFigure view={{ ...experiment, title: "Which judge orders the quality ladder best, in full" }} mode="full" />
      </Section>
      <Section title="experiment, compact; Maximize goes to the panel beside it">
        <ViewFigure view={experiment} onOpenLarger={setPanel} />
      </Section>
      <Section title="The app's panel (onOpenLarger)">
        {panel() ? <ViewFigure view={panel()!} mode="full" /> : <p class="g-note">Maximize on the experiment above shows it here.</p>}
      </Section>
      <Section title="An agent's reply: ditto-view blocks through Markdown's fences">
        <Markdown content={REPLY} fences={{ "ditto-view": (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }} />
      </Section>
      </Show>
    </div>
  );
}

/** The treemap: a disk map with groups, a busy tile, a legend, and the picked tile marked. */
function DiskMap(props: { mode: "light" | "dark" }) {
  const [picked, setPicked] = createSignal<string | undefined>(undefined);
  return (
    <Section title="treemap: a disk map, area = size, click a tile to pick it">
      <div data-treemap={props.mode}>
        <Treemap
          label="Disk map"
          tiles={diskMap}
          format={(gib) => `${Number(gib.toFixed(1))} GiB`}
          selected={picked()}
          onSelect={setPicked}
          legend={[
            { tone: "danger", label: "Can be deleted" },
            { tone: "warning", label: "Check first" },
            { tone: "neutral", label: "In use or not labeled" },
            { tone: "success", label: "Freed" },
          ]}
        />
      </div>
      <p class="g-note">{picked() ? `Tile picked: ${picked()}` : "No tile picked yet."}</p>
    </Section>
  );
}

render(
  () => (
    <main class="g-page g-viz">
      <For each={themes}>{(mode) => <Theme mode={mode} />}</For>
      <Switcher />
    </main>
  ),
  document.getElementById("root")!,
);
