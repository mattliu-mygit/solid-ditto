import { createMemo, For, Show } from "solid-js";
import { formatNumber, toneWord } from "./common";
import { firstRows, Frame, MoreInLarger, ToneWord, type TableModel, type ViewContext } from "./Frame";
import type { Outcome, OutcomeRow, OutcomesView } from "./spec";

const percent = (part: number, whole: number) => `${whole ? ((part / whole) * 100).toFixed(2) : 0}%`;

/**
 * outcomes: one bar per row, split into its outcomes' counts left to right in the view's order,
 * such as a judge's rung pairs in the right order, tied, and in the wrong order. Under each bar the
 * counts are written in words, each after a swatch of its part's color, then the total and the
 * row's tone word. An outcome with a tone draws in the tone's color; the first without one in gray,
 * and any later ones as gray outlines, so parts without a tone stay apart. A click or Enter
 * highlights a row and writes it under the chart. Compact, the first 5 rows show.
 */
export function Outcomes(props: { view: OutcomesView; ctx: ViewContext }) {
  const data = () => props.view.data;
  const total = (row: OutcomeRow) => data().outcomes.reduce((sum, o) => sum + (row.counts[o.id] ?? 0), 0);
  /** How a part draws: its tone, else "neutral" for the first toneless outcome and "outline" for later ones. */
  const look = createMemo(() => {
    let plain = 0;
    return new Map(data().outcomes.map((o) => [o.id, o.tone && o.tone !== "neutral" ? o.tone : plain++ === 0 ? "neutral" : "outline"]));
  });
  const unit = () => (data().unit ? ` ${data().unit}` : "");
  const counts = (row: OutcomeRow) => data().outcomes.map((o) => `${formatNumber(row.counts[o.id] ?? 0)} ${o.label}`);
  const words = (row: OutcomeRow) => {
    const tone = toneWord(row.tone, row.words);
    return `${counts(row).join(", ")}, of ${formatNumber(total(row))}${unit()}${tone ? `; ${tone}` : ""}`;
  };
  /** The row's name: its label and counts as drawn, so it starts with what the row shows. */
  const name = (row: OutcomeRow) => {
    const tone = toneWord(row.tone, row.words);
    return `${row.label} ${counts(row).join(" · ")} · of ${formatNumber(total(row))}${unit()}${tone ? ` · ${tone}` : ""}`;
  };
  const on = (row: OutcomeRow) => props.ctx.choice.highlight().includes(row.id);
  const anyOn = () => data().rows.some(on);
  const drawn = createMemo(() => firstRows(data().rows, props.ctx, on));
  const picked = () => data().rows.find(on) ?? null;
  const table = (): TableModel => ({
    columns: [{ label: "Name" }, ...data().outcomes.map((o) => ({ label: o.label, numeric: true })), { label: `Total${unit()}`, numeric: true }],
    rows: data().rows.map((row) => [
      { text: row.label, tone: row.tone, words: row.words },
      ...data().outcomes.map((o) => ({ text: formatNumber(row.counts[o.id] ?? 0), numeric: true })),
      { text: formatNumber(total(row)), numeric: true },
    ]),
  });
  const Swatch = (swatch: { outcome: Outcome }) => <i class="dt-outcome-swatch" data-look={look().get(swatch.outcome.id)} aria-hidden="true" />;
  return (
    <Frame
      view={props.view}
      ctx={props.ctx}
      table={table}
      hint="Click a row, or focus it and press Enter, for its counts."
      picked={picked() !== null}
      details={
        <Show when={picked()}>
          {(row) => (
            <p>
              <strong>{row().label}</strong>: {words(row())}.
            </p>
          )}
        </Show>
      }
    >
      <ol class="dt-outcomes">
        <For each={drawn()}>
          {(row) => (
            <li>
              <button
                type="button"
                class="dt-outcome-row"
                aria-pressed={on(row) ? "true" : "false"}
                aria-label={name(row)}
                onClick={() => props.ctx.choice.setHighlight(on(row) ? [] : [row.id])}
              >
                <span class="dt-label">{row.label}</span>{" "}
                <span class={{ "dt-outcome-bar": true, "dt-muted": anyOn() && !on(row) }} aria-hidden="true">
                  <For each={data().outcomes}>
                    {(o) => (
                      <Show when={(row.counts[o.id] ?? 0) > 0}>
                        <i class="dt-outcome-part" data-look={look().get(o.id)} style={{ "inline-size": percent(row.counts[o.id] ?? 0, total(row)) }} />
                      </Show>
                    )}
                  </For>
                </span>
                {/* The separators sit between the parts, not inside them, so the row's text, which its name starts with, keeps the spaces around them. */}
                <span class="dt-outcome-counts" aria-hidden="true">
                  <For each={data().outcomes}>
                    {(o, index) => (
                      <>
                        {index() > 0 ? " · " : ""}
                        <span class="dt-outcome-count">
                          <Swatch outcome={o} />
                          {` ${formatNumber(row.counts[o.id] ?? 0)} ${o.label}`}
                        </span>
                      </>
                    )}
                  </For>
                  {` · of ${formatNumber(total(row))}${unit()}`}
                  <Show when={toneWord(row.tone, row.words)}>
                    {" · "}
                    <ToneWord tone={row.tone} words={row.words} />
                  </Show>
                </span>
              </button>
            </li>
          )}
        </For>
      </ol>
      <MoreInLarger total={data().rows.length} shown={drawn().length} />
    </Frame>
  );
}
