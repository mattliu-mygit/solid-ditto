import * as menu from "@zag-js/menu";
import { createEffect, createMemo, createSignal, createUniqueId, For, Show, untrack } from "solid-js";
import { IconButton } from "../Button";
import { Checkbox } from "../Checkbox";
import { CheckIcon, RefreshIcon } from "../icons";
import { fitWindow } from "../Menu";
import { spread, useMachine } from "../zag";
import type { Ai, Choice, Choices, ModelOption } from "./agentChat.gen";
import { budgetSizes, formatTokens, MAKERS, makerOf, readableModel, shortModel } from "./names";

/**
 * The models an AI offers, as eevee-chat's `chat-choices` lists them: families, such as Claude Opus
 * 5.5, each with its options, one per model, effort, and fast pairing. `stale` while eevee-chat
 * fetches them again.
 */
export type AgentChoices = Choices;
/** One model the AI can run, at one effort, fast or not, and its context window when the CLI lists it. */
export type AgentChoiceOption = ModelOption;
/** The AI a chat runs, its model and effort, and the context size it compacts at; no model means the AI's default. */
export type AgentChoice = Choice;

export interface AgentPickerProps {
  /** The AIs to choose from, in order, each named by the caller, such as { id: "claude", label: "Claude Code" }. */
  ais: readonly { id: Ai; label: string }[];
  /** What the chat runs now. */
  choice: AgentChoice;
  /** The models `choice.ai` offers; undefined until they load. Choices for another AI count as not loaded. */
  choices?: AgentChoices;
  /** A refresh of `choices` is running: the refresh button spins and ignores clicks. */
  loading?: boolean;
  /** The user chose a model, an effort, or Fast, resolved to one of the family's options. */
  onChoose(choice: AgentChoice): void;
  /** The user chose another AI. A conversation can't move between AIs, so this starts a new chat. */
  onNewChat(ai: Ai): void;
  /** Fetch `choices` again. */
  onRefresh(): void;
  /** The group's accessible name, or the compact button's first word. Default "Agent". */
  label?: string;
  /**
   * row: a select for each, in a row that wraps, for the chat's header. compact: the chosen option's
   * label as plain text without a maker's name its family repeats, such as "Opus 5.5 Medium Fast"
   * for Claude Opus 5.5 Medium Fast, the whole name in its tooltip, which opens a menu of the same
   * choices and Refresh models, for the right end of a composer's bottom row (Composer's
   * toolbarEnd). Read once. Default "row".
   */
  variant?: "row" | "compact";
  /** compact: put the AI before the option, "Devin · Opus 5.5 Medium Fast". Default: the AI shows only in the menu and the tooltip. */
  showAi?: boolean;
  /**
   * compact: the context sizes, in tokens, the menu offers under "Compacts at", after "Default";
   * choosing one calls onChoose with the choice and its `context_budget`. Pass the AI's own, such
   * as `CONTEXT_BUDGETS[choice.ai]`. Without it, the menu has no such section. In AgentChat, pass
   * them as its `contextBudgets` instead, which offers them in the ContextRing's popover.
   */
  budgets?: readonly number[];
  class?: string;
}

type Family = AgentChoices["families"][number];

/**
 * The context sizes, in tokens, eevee-chat lets each AI compact at, for AgentPicker's `budgets`:
 * Claude Code and Codex take these four; Devin takes any size from 50k to 1M, of which these are
 * a few steps.
 */
export const CONTEXT_BUDGETS: Record<Ai, readonly number[]> = {
  claude: [200_000, 300_000, 400_000, 500_000],
  codex: [200_000, 300_000, 400_000, 500_000],
  devin: [200_000, 300_000, 500_000, 750_000, 1_000_000],
};
type SelectOption = { value: string; label: string };

const NEW_CHAT = "Changing the AI starts a new chat: a conversation can't move from one AI's CLI to another.";

/**
 * The AI, model family, effort, and Fast of a chat-only plugin's agent, for the chat's header,
 * with a button that fetches the models again. Changing the AI calls onNewChat; the others call
 * onChoose with the option they pick. It keeps no choice: each select shows `choice` until the
 * caller passes a new one. It wraps onto more rows in a narrow pane; `variant="compact"` draws one
 * button that opens a menu instead, for a composer's toolbar.
 */
export function AgentPicker(props: AgentPickerProps) {
  if (untrack(() => props.variant) === "compact") return <CompactPicker {...props} />;
  const { families, current, efforts, choose, effort, fast, unlisted } = picking(props);
  const familyOptions = createMemo<SelectOption[]>(() => {
    const listed = (families() ?? []).map((family) => ({ value: family.id, label: family.label }));
    // A model the list doesn't have, in words, or none (the AI's default), shows before the families.
    return current() ? listed : [{ value: "", label: unlisted() }, ...listed];
  });

  return (
    <div role="group" aria-label={props.label ?? "Agent"} class={["sc-agent-picker", props.class]}>
      <PickerSelect
        label="AI"
        title={NEW_CHAT}
        value={props.choice.ai}
        options={props.ais.map((ai) => ({ value: ai.id, label: ai.label }))}
        onChoose={(ai) => props.onNewChat(ai as Ai)}
      />
      <PickerSelect
        label="Model"
        value={current()?.family.id ?? ""}
        options={familyOptions()}
        disabled={!families()}
        onChoose={(id) => {
          const family = families()?.find((f) => f.id === id);
          if (family) choose(family, (o) => o.effort === effort(), (o) => o.fast === fast());
        }}
      />
      <Show
        when={current()}
        fallback={
          <Show when={!families() && props.choice.effort}>
            {(shown) => <PickerSelect label="Effort" value={shown()} options={[{ value: shown(), label: capitalize(shown()) }]} disabled onChoose={() => {}} />}
          </Show>
        }
      >
        {(now) => (
          <>
            <Show when={efforts().length > 0}>
              <PickerSelect
                label="Effort"
                value={effort() ?? ""}
                options={efforts().map((e) => ({ value: e, label: capitalize(e) }))}
                onChoose={(e) => choose(now().family, (o) => o.effort === e, (o) => o.fast === fast())}
              />
            </Show>
            <Show when={now().family.options.some((o) => o.fast)}>
              <Checkbox
                label="Fast"
                checked={fast()}
                onChange={(event) => {
                  const picked = event.currentTarget.checked;
                  event.currentTarget.checked = fast();
                  choose(now().family, (o) => o.fast === picked, (o) => o.effort === effort());
                }}
              />
            </Show>
          </>
        )}
      </Show>
      <IconButton
        label="Refresh models"
        class="sc-agent-picker-refresh"
        aria-busy={props.loading ? "true" : undefined}
        aria-disabled={props.loading ? "true" : undefined}
        onClick={() => {
          if (!props.loading) props.onRefresh();
        }}
      >
        <RefreshIcon />
      </IconButton>
      {/* On the page while empty, so the words it gets are announced. */}
      <span role="status" class="sc-agent-picker-hint">
        {props.choices?.stale ? "updating…" : ""}
      </span>
    </div>
  );
}

/** What both variants read from the props: the families listed for `choice.ai`, the option `choice` names, and how to choose. */
function picking(props: AgentPickerProps) {
  const families = () => (props.choices?.ai === props.choice.ai ? props.choices.families : undefined);
  // The family and option `choice` names: its model, and its effort when it has one.
  const current = createMemo(() => {
    for (const family of families() ?? []) {
      const option = family.options.find((o) => o.model === props.choice.model && (props.choice.effort === undefined || o.effort === props.choice.effort));
      if (option) return { family, option };
    }
    return undefined;
  });
  // Least to most, as Devin's and the CLIs' efforts go; one this doesn't know goes after them.
  const efforts = createMemo(() => [...new Set(current()?.family.options.flatMap((o) => (o.effort === null ? [] : [o.effort])))].sort((a, b) => rank(a) - rank(b)));
  // Effort goes in the choice only when the model alone doesn't name the option, as with Claude
  // Code's and Codex's efforts, which share a model; Devin's each have their own model.
  const choose = (family: Family, ...prefer: ((option: AgentChoiceOption) => boolean)[]) => {
    const option = narrow(family.options, prefer);
    if (!option) return;
    const shared = family.options.some((other) => other !== option && other.model === option.model);
    const budget = props.choice.context_budget === undefined ? {} : { context_budget: props.choice.context_budget };
    props.onChoose(shared && option.effort !== null ? { ai: props.choice.ai, model: option.model, effort: option.effort, ...budget } : { ai: props.choice.ai, model: option.model, ...budget });
  };
  const effort = () => current()?.option.effort;
  const fast = () => current()?.option.fast ?? false;
  // The choice's model when the list doesn't have it, in words, or the AI's default.
  const unlisted = () => (props.choice.model ? readableModel(props.choice.model) : "Default model");
  return { families, current, efforts, choose, effort, fast, unlisted };
}

/** One choice in the compact picker's menu. */
type MenuRow = { value: string; label: string; checked: boolean; disabled?: boolean };
/** A list of rows under a label in the compact picker's menu: the AIs, or one maker's models. */
type MenuGroup = { id: string; label: string; rows: MenuRow[] };

/**
 * The compact variant: the chosen option's label as plain text, opening a menu upward, aligned to
 * its end. The menu has a search box at its top, then the AIs and the models, under their makers'
 * names when there are several makers; then the efforts on one line with Fast at its end, and with
 * `budgets` the sizes it compacts at on another; then Refresh models. In a short window the models
 * scroll, the search staying at the top and the lines and Refresh models at the bottom.
 *
 * The focus starts in the search box. Typing keeps the models whose family or option label holds
 * the words, and hides the AIs and any maker left empty; Enter chooses the first model left, ↓ goes
 * into the list, and Esc empties the box, or closes the menu once it is empty. In the list ↑ and ↓
 * move between the rows and the lines, landing on a line's chosen one, ↑ from the top going back to
 * the search, and ← and → move along a line. Choosing an AI closes the menu, as it starts a new
 * chat; the other choices leave it open, so the effort and Fast can follow the model.
 */
function CompactPicker(props: AgentPickerProps) {
  const id = createUniqueId();
  const { families, current, efforts, choose, effort, fast, unlisted } = picking(props);
  const aiLabel = () => props.ais.find((ai) => ai.id === props.choice.ai)?.label ?? props.choice.ai;
  // Until the list loads, the model and the effort the choice names.
  const optionLabel = () => {
    const now = current();
    if (now) return now.option.label;
    const shown = !families() && props.choice.effort;
    return shown ? `${unlisted()} · ${capitalize(shown)}` : unlisted();
  };
  const summary = () => (props.showAi ? `${aiLabel()} · ${shortModel(optionLabel())}` : shortModel(optionLabel()));
  const hasFast = () => !!current()?.family.options.some((o) => o.fast);
  const [query, setQuery] = createSignal("");
  let search: HTMLInputElement | undefined;
  let list: HTMLElement | undefined;

  const lists = createMemo<MenuGroup[]>(() => {
    const words = query().trim().toLowerCase();
    const matches = (family: Family) => !words || [family.label, ...family.options.map((o) => o.label)].some((label) => label.toLowerCase().includes(words));
    const row = (family: Family): MenuRow => ({ value: `model:${family.id}`, label: family.label, checked: family.id === current()?.family.id });
    const all = families() ?? [];
    const makers = new Set(all.map(makerOf));
    // One maker's models are just "Model"; several makers' each go under the maker's name.
    const models: MenuGroup[] =
      makers.size < 2
        ? [{ id: "model", label: "Model", rows: all.filter(matches).map(row) }]
        : MAKERS.filter((maker) => makers.has(maker)).map((maker) => ({ id: `maker-${maker}`, label: maker, rows: all.filter((f) => makerOf(f) === maker && matches(f)).map(row) }));
    // As in the row: a model the list doesn't have, or none, shows first, checked and not choosable.
    if (!current()) {
      const unknown = { value: "model:", label: unlisted(), checked: true, disabled: true };
      if (models[0]?.id === "model") models[0].rows.unshift(unknown);
      else models.unshift({ id: "model", label: "Model", rows: [unknown] });
    }
    const ais: MenuGroup = { id: "ai", label: "AI", rows: props.ais.map((ai) => ({ value: `ai:${ai.id}`, label: ai.label, checked: ai.id === props.choice.ai })) };
    // A search names models, so it hides the AIs; a group left empty goes.
    return [...(words ? [] : [ais]), ...models].filter((group) => group.rows.length > 0);
  });
  const anyModel = () => lists().some((group) => group.id !== "ai" && group.rows.some((row) => !row.disabled));
  const effortRows = createMemo<MenuRow[]>(() => {
    if (current()) return efforts().map((e) => ({ value: `effort:${e}`, label: capitalize(e), checked: e === effort() }));
    const shown = !families() && props.choice.effort;
    return shown ? [{ value: `effort:${shown}`, label: capitalize(shown), checked: true, disabled: true }] : [];
  });
  // Default, then each size, with the choice's own among them when the list lacks it.
  const budgetRows = createMemo<MenuRow[]>(() => {
    if (!props.budgets) return [];
    const chosen = props.choice.context_budget;
    const sizes = budgetSizes(props.budgets, chosen);
    return [
      { value: "budget:", label: "Default", checked: chosen === undefined },
      ...sizes.map((size) => ({ value: `budget:${size}`, label: formatTokens(size), checked: size === chosen })),
    ];
  });
  const lines = createMemo(() =>
    [
      { id: "effort", label: "Effort", rows: effortRows(), fast: hasFast() },
      { id: "budget", label: "Compacts at", rows: budgetRows(), fast: false },
    ].filter((line) => line.rows.length > 0 || line.fast),
  );

  const select = (value: string) => {
    const [kind, rest] = [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)];
    const now = current();
    if (value === "refresh") {
      if (!props.loading) props.onRefresh();
    } else if (value === "fast") {
      if (now) choose(now.family, (o) => o.fast === !fast(), (o) => o.effort === effort());
    } else if (kind === "ai") {
      if (rest !== props.choice.ai) props.onNewChat(rest as Ai);
    } else if (kind === "model") {
      const family = families()?.find((f) => f.id === rest);
      if (family && family !== now?.family) choose(family, (o) => o.effort === effort(), (o) => o.fast === fast());
    } else if (kind === "effort" && now && rest !== effort()) {
      choose(now.family, (o) => o.effort === rest, (o) => o.fast === fast());
    } else if (kind === "budget") {
      const { context_budget: chosen, ...choice } = props.choice;
      const size = rest ? Number(rest) : undefined;
      if (size !== chosen) props.onChoose(size === undefined ? choice : { ...choice, context_budget: size });
    }
  };
  // The item highlighted, as Zag says when it changes, or as a key here set it: the menu's API has
  // it only once Solid updates.
  let highlighted: string | null = null;
  const onHighlightChange = ({ highlightedValue }: menu.HighlightChangeDetails) => {
    highlighted = highlightedValue;
  };
  // Opening shows the chosen model in its list.
  const positioning = fitWindow("top-end", "fixed", '.sc-agent-menu-models [aria-checked="true"]');
  const api = useMachine(
    menu.machine,
    () => ({
      id,
      closeOnSelect: false,
      positioning,
      onHighlightChange,
      onSelect: (details: menu.SelectionDetails) => select(details.value),
      // The focus starts in the search box, which sits over the list, outside the menu's own element.
      initialFocusEl: () => search ?? null,
      onInteractOutside: (event: menu.InteractOutsideEvent) => {
        if (search?.parentElement?.contains(event.detail.originalEvent.target as Node)) event.preventDefault();
      },
      // Esc empties the search before it closes the menu.
      onEscapeKeyDown: (event: KeyboardEvent) => {
        if (!query()) return;
        event.preventDefault();
        setQuery("");
      },
      // Each opening starts with the whole list.
      onOpenChange: (details: menu.OpenChangeDetails) => {
        if (!details.open) setQuery("");
      },
    }),
    menu.connect,
  );
  // ↓ from the search box puts the focus in the list, on its first row; Enter chooses the first model.
  const searchKeys = (event: KeyboardEvent) => {
    const first = (selector: string) => list?.querySelector<HTMLElement>(`${selector}:not([data-disabled])`)?.dataset.value;
    if (event.key === "ArrowDown") {
      const value = first('[role^="menuitem"]');
      if (!value || !list) return;
      event.preventDefault();
      list.focus();
      highlighted = value;
      api().setHighlightedValue(value);
    } else if (event.key === "Enter" && query().trim()) {
      const value = first('.sc-agent-menu-models [role^="menuitem"]');
      event.preventDefault();
      if (value) select(value);
    }
  };
  const row = (item: MenuRow, type: "radio" | "checkbox", closeOnSelect = false) =>
    api().getOptionItemProps({ type, value: item.value, checked: item.checked, disabled: item.disabled, closeOnSelect, valueText: item.label });

  // ↑ and ↓ stop once on each line, at its chosen one; ← and → move along a line. Zag handles the
  // other keys, and skips a key handled here, which it sees as prevented.
  const move = (event: KeyboardEvent) => {
    const down = event.key === "ArrowDown";
    const along = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!along && !down && event.key !== "ArrowUp") return;
    const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-disabled])')];
    const now = items.find((item) => item.dataset.value === highlighted);
    const lineOf = (item: HTMLElement | undefined) => item?.closest(".sc-agent-menu-line") ?? undefined;
    const line = lineOf(now);
    let next: HTMLElement | undefined;
    if (along) {
      if (!line || !now) return;
      const onLine = items.filter((item) => line.contains(item));
      next = onLine[(onLine.indexOf(now) + along + onLine.length) % onLine.length];
    } else {
      const landing = (on: Element) => items.find((item) => on.contains(item) && item.getAttribute("role") === "menuitemradio" && item.getAttribute("aria-checked") === "true") ?? items.find((item) => on.contains(item));
      const stops = items.filter((item) => {
        const on = lineOf(item);
        return !on || item === landing(on);
      });
      const at = stops.findIndex((stop) => stop === now || (line !== undefined && lineOf(stop) === line));
      if (at === 0 && !down && search) {
        event.preventDefault();
        search.focus();
        return;
      }
      next = at === -1 ? (down ? stops[0] : stops.at(-1)) : stops[at + (down ? 1 : -1)];
    }
    event.preventDefault();
    if (!next?.dataset.value) return;
    // Zag takes the change a moment later, so a second key before then starts from it.
    highlighted = next.dataset.value;
    api().setHighlightedValue(highlighted);
  };
  const content = spread(() => {
    const zag = api().getContentProps();
    const keydown = zag.onkeydown as (event: KeyboardEvent) => void;
    return {
      ...zag,
      onkeydown: (event: KeyboardEvent) => {
        move(event);
        keydown(event);
      },
    };
  });

  return (
    <span class={["sc-agent-picker", "sc-agent-picker-compact", props.class]}>
      <button
        ref={spread(() => api().getTriggerProps())}
        type="button"
        class="sc-composer-chip"
        aria-label={`${props.label ?? "Agent"}: ${props.showAi ? `${aiLabel()} · ${optionLabel()}` : optionLabel()}`}
        title={`${aiLabel()} · ${optionLabel()}`}
      >
        <span class="sc-composer-chip-text">{summary()}</span>
      </button>
      {/* On the page while empty, so the words it gets are announced. */}
      <span role="status" class="sc-agent-picker-hint">
        {props.choices?.stale ? "updating…" : ""}
      </span>
      {/* Beside the button rather than in a portal, so it keeps the theme of the page part around it;
          fixed to the window, so a pane that scrolls or clips doesn't cut it. */}
      <div ref={spread(() => api().getPositionerProps())} class="pt-menu-positioner">
        <div class="pt-menu sc-agent-menu" hidden={!api().open}>
          <div class="sc-agent-menu-search">
            <input
              ref={(element: HTMLInputElement) => (search = element)}
              type="search"
              class="sc-agent-menu-search-input"
              aria-label="Search models"
              aria-controls={api().getContentProps().id as string}
              placeholder="Search models"
              autocomplete="off"
              spellcheck={false}
              value={query()}
              onInput={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={searchKeys}
            />
          </div>
          <div
            ref={(element: HTMLElement) => {
              list = element;
              content(element);
            }}
            class="sc-agent-menu-list"
          >
            <For each={lists()} keyed={(group) => group.id}>
              {(group) => (
                <div
                  ref={spread(() => api().getItemGroupProps({ id: group().id }))}
                  class={["sc-agent-menu-group", group().id === "ai" ? "sc-agent-menu-ais" : "sc-agent-menu-models"]}
                >
                  <div ref={spread(() => api().getItemGroupLabelProps({ htmlFor: group().id }))} class="sc-agent-menu-label">
                    {group().label}
                    <Show when={group().id === "ai"}>
                      <span class="sc-agent-menu-note"> · a new AI starts a new chat</span>
                    </Show>
                  </div>
                  <For each={group().rows} keyed={(item) => item.value}>
                    {(item) => (
                      <div ref={spread(() => row(item(), "radio", group().id === "ai"))} class="pt-menu-item">
                        <MenuCheck on={item().checked} />
                        {item().label}
                      </div>
                    )}
                  </For>
                </div>
              )}
            </For>
            <Show when={query().trim() && !anyModel()}>
              <div class="sc-agent-menu-empty">No models match “{query().trim()}”</div>
            </Show>
            {/* Kept at the bottom of the menu while the models scroll under it. */}
            <div class="sc-agent-menu-footer">
              <For each={lines()} keyed={(line) => line.id}>
                {(line) => (
                  <div ref={spread(() => api().getItemGroupProps({ id: line().id }))} class="sc-agent-menu-line">
                    <div ref={spread(() => api().getItemGroupLabelProps({ htmlFor: line().id }))} class="sc-agent-menu-label">
                      {line().label}
                    </div>
                    <For each={line().rows} keyed={(item) => item.value}>
                      {(item) => (
                        <div ref={spread(() => row(item(), "radio"))} class="sc-agent-menu-segment">
                          {item().label}
                        </div>
                      )}
                    </For>
                    <Show when={line().fast}>
                      <div ref={spread(() => row({ value: "fast", label: "Fast", checked: fast() }, "checkbox"))} class="sc-agent-menu-segment sc-agent-menu-fast">
                        Fast
                      </div>
                    </Show>
                  </div>
                )}
              </For>
              <div ref={spread(() => api().getSeparatorProps())} class="sc-agent-menu-separator" />
              <div
                ref={spread(() => ({ ...api().getItemProps({ value: "refresh", closeOnSelect: false }), "aria-busy": props.loading ? "true" : undefined, "aria-disabled": props.loading ? "true" : undefined }))}
                class="pt-menu-item sc-agent-menu-refresh"
              >
                <span class="pt-menu-item-check" aria-hidden="true">
                  <RefreshIcon />
                </span>
                {props.loading ? "Refreshing models…" : "Refresh models"}
              </div>
            </div>
          </div>
        </div>
      </div>
    </span>
  );
}

/** The check mark's column of a radio or checkbox row, kept while it is off so labels line up. */
function MenuCheck(props: { on: boolean }) {
  return (
    <span class="pt-menu-item-check" aria-hidden="true">
      <Show when={props.on}>
        <CheckIcon />
      </Show>
    </span>
  );
}

/**
 * The options that pass the most of `prefer`, in order: each test narrows the options to those
 * that pass it, unless none would. The first test is what the user picked, so it always holds.
 */
function narrow(options: readonly AgentChoiceOption[], prefer: readonly ((option: AgentChoiceOption) => boolean)[]): AgentChoiceOption | undefined {
  let left = options;
  for (const test of prefer) {
    const passing = left.filter(test);
    if (passing.length > 0) left = passing;
  }
  return left[0];
}

/** The efforts the CLIs name, least to most. */
const EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const rank = (effort: string) => {
  const at = EFFORT_ORDER.indexOf(effort);
  return at === -1 ? EFFORT_ORDER.length : at;
};

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * A native select named by `label` and controlled by `value`: a change calls onChoose and puts
 * `value` back, so the select shows the caller's value until the caller passes a new one.
 */
function PickerSelect(props: { label: string; title?: string; value: string; options: readonly SelectOption[]; disabled?: boolean; onChoose(value: string): void }) {
  let select: HTMLSelectElement | undefined;
  // New options replace the <option> elements, so the value is set again once they are in.
  createEffect(
    () => [props.options, props.value] as const,
    ([, value]) => {
      if (select) select.value = value;
    },
  );
  return (
    <span class="pt-select">
      <select
        ref={(element: HTMLSelectElement) => (select = element)}
        class="pt-select-input"
        aria-label={props.label}
        title={props.title}
        disabled={props.disabled}
        onChange={(event) => {
          const picked = event.currentTarget.value;
          event.currentTarget.value = props.value;
          props.onChoose(picked);
        }}
      >
        <For each={props.options}>{(option) => <option value={option.value}>{option.label}</option>}</For>
      </select>
    </span>
  );
}
