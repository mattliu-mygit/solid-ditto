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

/**
 * An "Auto" entry before the AIs, for a product that routes each turn between them: the router,
 * not the user, picks the AI and its model while Auto is chosen.
 */
export interface AgentPickerAuto {
  /** The compact face while Auto is chosen, such as "Auto · Best fit". */
  label: string;
  /** The Auto row's line under its name in the compact menu, such as "Picks the AI for each turn". */
  description?: string;
  /** Auto is chosen: no AI is checked, the models are hidden, and the efforts are `efforts`. */
  chosen: boolean;
  /** The user chose Auto while it wasn't chosen. */
  onChoose(): void;
  /** The compact face's tooltip while Auto is chosen, such as what Auto ran last turn. Default the picker's `title`, else `label`. */
  detail?: string;
  /** The efforts offered while Auto is chosen, such as ["low", "high"]; choosing one calls onChoose with `choice` at that effort. */
  efforts?: readonly string[];
  /** compact: the ways Auto can route, listed under "Routes by" after Auto while it is chosen, such as Best fit and Balanced. */
  profiles?: readonly { value: string; label: string; description?: string }[];
  /** The `value` of the profile Auto routes by now, checked among `profiles`. */
  profile?: string;
  /** The user chose another of `profiles`. */
  onProfile?(value: string): void;
  /**
   * Auto and its profiles can't be chosen now, such as while switching the AI waits on something:
   * the Auto row, the row's Auto option, and the "Routes by" profiles show disabled, and onChoose
   * and onProfile aren't called. As with a disabled AI in `ais`.
   */
  disabled?: boolean;
  /** Why Auto can't be chosen, shown in place of `description` on the Auto row while `disabled`, and as the Auto option's title. */
  disabledReason?: string;
}

export interface AgentPickerProps {
  /**
   * The AIs to choose from, in order, each named by the caller, such as { id: "claude", label: "Claude Code" }.
   * A `disabled` one can't be chosen, and its `description`, such as why it can't run, shows on its row.
   */
  ais: readonly { id: Ai; label: string; disabled?: boolean; description?: string }[];
  /** What the chat runs now. */
  choice: AgentChoice;
  /** The models `choice.ai` offers; undefined until they load. Choices for another AI count as not loaded. */
  choices?: AgentChoices;
  /** A refresh of `choices` is running: the refresh button spins and ignores clicks. */
  loading?: boolean;
  /** The user chose a model, an effort, or Fast, resolved to one of the family's options. */
  onChoose(choice: AgentChoice): void;
  /** The user chose another AI. A conversation can't move between AIs, so this starts a new chat. Pass it or onSwitchAi. */
  onNewChat?(ai: Ai): void;
  /**
   * The user chose another AI, for a product whose conversation moves between AIs turn by turn:
   * when given, choosing an AI calls this instead of onNewChat, and the picker says the change
   * applies from the next turn rather than that it starts a new chat.
   */
  onSwitchAi?(ai: Ai): void;
  /**
   * Efforts the caller offers before the model's own, or Auto's, such as one the product picks
   * each turn: choosing one calls onChoose with `choice` at that `value`, and a later model or Fast
   * keeps it. A `choice.effort` equal to one's `value` checks it and shows its `label`. A
   * `description` is its tooltip.
   */
  extraEfforts?: readonly { value: string; label: string; description?: string }[];
  /** Fetch `choices` again. */
  onRefresh(): void;
  /** The group's accessible name, or the compact button's first word. Default "Agent". */
  label?: string;
  /**
   * compact: the face's tooltip, such as why the AI is the one it is, in place of the chosen
   * option's whole name. While Auto is chosen, `auto.detail` wins over it. row: the group's title.
   */
  title?: string;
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
  /** An "Auto" entry before the AIs, for a product that routes turns between them. Without it, the picker offers the AIs alone. */
  auto?: AgentPickerAuto;
  /**
   * What a choice with no model runs, for a product where that isn't the AI's own default, such as
   * Wooper's configured ask model: `label` names the Default row in the compact menu, the Model
   * select's Default option in the row, and the compact face while the choice has no model, and a
   * search keeps the row only when `label` starts with the words; `description` is the row's line
   * under its name. Default "Default", described "The AI's own default model", with the face
   * "Default model".
   */
  defaultModel?: { label?: string; description?: string };
  /**
   * Why a model can't be chosen now, or nothing when it can, such as "Codex's shared app server
   * runs its own model" for every model of Prompting Time's Codex on a Mac: the model is listed
   * but disabled, with the reason as its line under its name in the compact menu and its option's
   * title in the row, and choosing it calls nothing. A search's Enter skips it. Default and an
   * effort or Fast of the model chosen stay choosable.
   */
  modelUnavailable?: (family: AgentChoices["families"][number]) => string | null | undefined;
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
type SelectOption = { value: string; label: string; disabled?: boolean; title?: string };

/** The AI select's value for Auto, which no AI's id is. */
const AUTO = "auto";
const NEW_CHAT = "Changing the AI starts a new chat: a conversation can't move from one AI's CLI to another.";
/** The AI select's tooltip with onSwitchAi, where the conversation goes on with the new AI. */
const NEXT_TURN = "Applies from the next turn.";
/** The Model select's value, and the menu row's, for a model the list doesn't have, which no family's id is. */
const UNLISTED = "unlisted:";
/** The menu row's value for Default, the AI's own model. */
const DEFAULT_MODEL = "model:";
/** Default's name, unless `defaultModel.label` gives another. */
const DEFAULT_LABEL = "Default";
/** Default's line under its name in the compact menu, unless `defaultModel.description` gives another. */
const DEFAULT_DESCRIPTION = "The AI's own default model";

/**
 * The AI, model family, effort, and Fast of a chat-only plugin's agent, for the chat's header,
 * with a button that fetches the models again. Changing the AI calls onSwitchAi when given, else
 * onNewChat; the others call onChoose with the option they pick. It keeps no choice: each select
 * shows `choice` until the caller passes a new one. It wraps onto more rows in a narrow pane;
 * `variant="compact"` draws one button that opens a menu instead, for a composer's toolbar. With
 * `auto`, the AI select lists Auto first; while it is chosen, the Model select and Fast go, and
 * Effort lists Auto's efforts. With `extraEfforts`, Effort lists them first. The Model select
 * lists Default, the AI's own model or `defaultModel`'s, first, then a model the list doesn't have, which can't be
 * chosen again once left.
 */
export function AgentPicker(props: AgentPickerProps) {
  if (untrack(() => props.variant) === "compact") return <CompactPicker {...props} />;
  const { families, current, efforts, choose, chooseModelEffort, chooseDefault, defaultLabel, effort, fast, unlisted, autoChosen, chooseEffort, extra, switchAi } = picking(props);
  const extraOptions = (): SelectOption[] => (props.extraEfforts ?? []).map((e) => ({ value: e.value, label: e.label, title: e.description }));
  const familyOptions = createMemo<SelectOption[]>(() => {
    const listed = (families() ?? []).map((family) => {
      const reason = props.modelUnavailable?.(family);
      return reason ? { value: family.id, label: family.label, disabled: true, title: reason } : { value: family.id, label: family.label };
    });
    // Default first, then a model the list doesn't have, in words, before the families.
    const gone = props.choice.model !== undefined && !current() ? [{ value: UNLISTED, label: unlisted(), disabled: true }] : [];
    return [{ value: "", label: defaultLabel() }, ...gone, ...listed];
  });

  return (
    <div role="group" aria-label={props.label ?? "Agent"} title={props.title} class={["sc-agent-picker", props.class]}>
      <PickerSelect
        label="AI"
        title={props.onSwitchAi ? NEXT_TURN : NEW_CHAT}
        value={autoChosen() ? AUTO : props.choice.ai}
        options={[...(props.auto ? [{ value: AUTO, label: "Auto", disabled: props.auto.disabled, title: props.auto.disabled ? props.auto.disabledReason : undefined }] : []), ...props.ais.map((ai) => ({ value: ai.id, label: ai.label, disabled: ai.disabled, title: ai.description }))]}
        onChoose={(ai) => {
          if (ai !== AUTO) switchAi(ai as Ai);
          else if (!autoChosen() && !props.auto?.disabled) props.auto?.onChoose();
        }}
      />
      <Show
        when={!autoChosen()}
        fallback={
          <Show when={props.extraEfforts?.length || props.auto?.efforts?.length}>
            <PickerSelect
              label="Effort"
              value={props.choice.effort ?? ""}
              options={[...extraOptions(), ...(props.auto?.efforts ?? []).map((e) => ({ value: e, label: capitalize(e) }))]}
              onChoose={chooseEffort}
            />
          </Show>
        }
      >
        <>
          <PickerSelect
            label="Model"
            value={current()?.family.id ?? (props.choice.model === undefined ? "" : UNLISTED)}
            options={familyOptions()}
            disabled={!families()}
            onChoose={(id) => {
              if (id === "") return chooseDefault();
              const family = families()?.find((f) => f.id === id);
              if (family && !props.modelUnavailable?.(family)) choose(family, (o) => o.effort === effort(), (o) => o.fast === fast());
            }}
          />
          <Show
            when={current()}
            fallback={
              <Show
                when={props.extraEfforts?.length}
                fallback={
                  <Show when={!families() && props.choice.effort}>
                    {(shown) => <PickerSelect label="Effort" value={shown()} options={[{ value: shown(), label: capitalize(shown()) }]} disabled onChoose={() => {}} />}
                  </Show>
                }
              >
                {/* The extra efforts need no model, so they can be chosen; the choice's own effort shows after them, but can't be. */}
                <PickerSelect
                  label="Effort"
                  value={props.choice.effort ?? ""}
                  options={[...extraOptions(), ...(props.choice.effort && !extra() ? [{ value: props.choice.effort, label: capitalize(props.choice.effort), disabled: true }] : [])]}
                  onChoose={chooseEffort}
                />
              </Show>
            }
          >
            {(now) => (
              <>
                <Show when={props.extraEfforts?.length || efforts().length > 0}>
                  <PickerSelect
                    label="Effort"
                    value={extra()?.value ?? effort() ?? ""}
                    options={[...extraOptions(), ...efforts().map((e) => ({ value: e, label: capitalize(e) }))]}
                    onChoose={(e) => (props.extraEfforts?.some((x) => x.value === e) ? chooseEffort(e) : chooseModelEffort(now().family, e))}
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
        </>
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
  // The extra effort `choice` names, if any.
  const extra = createMemo(() => props.extraEfforts?.find((e) => e.value === props.choice.effort));
  // The family and option `choice` names: its model, and its effort when it has one of the model's own.
  const current = createMemo(() => {
    const effort = extra() ? undefined : props.choice.effort;
    for (const family of families() ?? []) {
      const option = family.options.find((o) => o.model === props.choice.model && (effort === undefined || o.effort === effort));
      if (option) return { family, option };
    }
    return undefined;
  });
  // Least to most, as Devin's and the CLIs' efforts go; one this doesn't know goes after them.
  const efforts = createMemo(() => [...new Set(current()?.family.options.flatMap((o) => (o.effort === null ? [] : [o.effort])))].sort((a, b) => rank(a) - rank(b)));
  // Effort goes in the choice only when the model alone doesn't name the option, as with Claude
  // Code's and Codex's efforts, which share a model; Devin's each have their own model. An extra
  // effort the choice has stays, unless the user picks one of the model's own.
  const pick = (family: Family, keepExtra: boolean, prefer: ((option: AgentChoiceOption) => boolean)[]) => {
    const option = narrow(family.options, prefer);
    if (!option) return;
    const shared = family.options.some((other) => other !== option && other.model === option.model);
    const budget = props.choice.context_budget === undefined ? {} : { context_budget: props.choice.context_budget };
    const chosen = (keepExtra ? extra()?.value : undefined) ?? (shared && option.effort !== null ? option.effort : undefined);
    props.onChoose(chosen === undefined ? { ai: props.choice.ai, model: option.model, ...budget } : { ai: props.choice.ai, model: option.model, effort: chosen, ...budget });
  };
  // A model, or Fast.
  const choose = (family: Family, ...prefer: ((option: AgentChoiceOption) => boolean)[]) => pick(family, true, prefer);
  // One of the model's own efforts, keeping Fast.
  const chooseModelEffort = (family: Family, chosen: string) => pick(family, false, [(o) => o.effort === chosen, (o) => o.fast === fast()]);
  // The AI's own model, keeping an extra effort, which needs no model, and dropping the model's own.
  const chooseDefault = () => {
    if (props.choice.model === undefined) return;
    const kept = extra()?.value;
    const budget = props.choice.context_budget === undefined ? {} : { context_budget: props.choice.context_budget };
    props.onChoose(kept === undefined ? { ai: props.choice.ai, ...budget } : { ai: props.choice.ai, effort: kept, ...budget });
  };
  const effort = () => current()?.option.effort;
  const fast = () => current()?.option.fast ?? false;
  // Default's name: the product's, or "Default".
  const defaultLabel = () => props.defaultModel?.label ?? DEFAULT_LABEL;
  // The choice's model when the list doesn't have it, in words, or the default: the product's name for it, or "Default model".
  const unlisted = () => (props.choice.model ? readableModel(props.choice.model) : (props.defaultModel?.label ?? "Default model"));
  const autoChosen = () => !!props.auto?.chosen;
  // While Auto is chosen, or for an extra effort, the effort goes with the choice as it stands: the
  // router, or the product, picks the rest.
  const chooseEffort = (chosen: string) => {
    if (chosen !== props.choice.effort) props.onChoose({ ...props.choice, effort: chosen });
  };
  const switchAi = (ai: Ai) => (props.onSwitchAi ?? props.onNewChat)?.(ai);
  return { families, current, efforts, choose, chooseModelEffort, chooseDefault, defaultLabel, effort, fast, unlisted, autoChosen, chooseEffort, extra, switchAi };
}

/** One choice in the compact picker's menu. */
type MenuRow = { value: string; label: string; checked: boolean; disabled?: boolean; description?: string };
/** A list of rows under a label in the compact picker's menu: Auto, its profiles, the AIs, or one maker's models. */
type MenuGroup = { id: string; label: string; rows: MenuRow[] };
/** A group of models, rather than Auto, its profiles, or the AIs. */
const listsModels = (group: MenuGroup) => group.id === "model" || group.id.startsWith("maker-");

/**
 * The compact variant: the chosen option's label as plain text, opening a menu upward, aligned to
 * its end. The menu has a search box at its top, then the AIs and the models, under their makers'
 * names when there are several makers, after Default, the AI's own model, which comes first under
 * Model; then the efforts on one line with Fast at its end, and with
 * `budgets` the sizes it compacts at on another; then Refresh models. In a short window the models
 * scroll, the search staying at the top and the lines and Refresh models at the bottom.
 *
 * With `auto`, a Route group with Auto comes before the AIs. While Auto is chosen a Routes by group
 * with its profiles follows it, the face is its label, no AI is checked, the search box, the models,
 * and Fast go, and the effort line lists Auto's efforts. With `extraEfforts`, the effort line starts
 * with them.
 *
 * The tooltip is `auto.detail` while Auto is chosen, else `title`, else the whole choice: Auto's
 * label, or the AI and the option.
 *
 * The focus starts in the search box. Typing keeps the models whose family or option label holds
 * the words, and Default if its name (`defaultModel.label`) starts with them, and hides the AIs and any maker left
 * empty; Enter chooses the first model left, Default only when it is alone, ↓ goes into the list, and Esc empties the box, or closes the menu once it is empty. In the list ↑ and ↓
 * move between the rows and the lines, landing on a line's chosen one, ↑ from the top going back to
 * the search, and ← and → move along a line. Choosing an AI closes the menu, as it starts a new
 * chat, or with onSwitchAi a new turn; the other choices leave it open, so the effort and Fast can
 * follow the model.
 */
function CompactPicker(props: AgentPickerProps) {
  const id = createUniqueId();
  const { families, current, efforts, choose, chooseModelEffort, chooseDefault, defaultLabel, effort, fast, unlisted, autoChosen, chooseEffort, extra, switchAi } = picking(props);
  const aiLabel = () => props.ais.find((ai) => ai.id === props.choice.ai)?.label ?? props.choice.ai;
  // Until the list loads, the model and the effort the choice names. With an extra effort, the
  // model's family, Fast when it is, and the extra effort's label.
  const optionLabel = () => {
    const now = current();
    const added = extra();
    if (now && added) return [now.family.label, ...(now.option.fast ? ["Fast"] : []), added.label].join(" · ");
    if (now) return now.option.label;
    if (added) return `${unlisted()} · ${added.label}`;
    const shown = !families() && props.choice.effort;
    return shown ? `${unlisted()} · ${capitalize(shown)}` : unlisted();
  };
  const autoLabel = () => (autoChosen() ? props.auto?.label : undefined);
  const summary = () => autoLabel() ?? (props.showAi ? `${aiLabel()} · ${shortModel(optionLabel())}` : shortModel(optionLabel()));
  const spoken = () => autoLabel() ?? (props.showAi ? `${aiLabel()} · ${optionLabel()}` : optionLabel());
  const tooltip = () => (autoChosen() ? props.auto?.detail : undefined) ?? props.title ?? (autoChosen() ? props.auto?.label : `${aiLabel()} · ${optionLabel()}`);
  const hasFast = () => !autoChosen() && !!current()?.family.options.some((o) => o.fast);
  const [query, setQuery] = createSignal("");
  let input: HTMLInputElement | undefined;
  // The search box while it is on the page: Auto, while chosen, has no models to search.
  const searchBox = () => (input?.isConnected ? input : undefined);
  let list: HTMLElement | undefined;

  const lists = createMemo<MenuGroup[]>(() => {
    const words = query().trim().toLowerCase();
    const matches = (family: Family) => !words || [family.label, ...family.options.map((o) => o.label)].some((label) => label.toLowerCase().includes(words));
    const row = (family: Family): MenuRow => {
      const reason = props.modelUnavailable?.(family);
      return { value: `model:${family.id}`, label: family.label, checked: family.id === current()?.family.id, ...(reason ? { disabled: true, description: reason } : {}) };
    };
    const all = families() ?? [];
    const makers = new Set(all.map(makerOf));
    // One maker's models are just "Model"; several makers' each go under the maker's name.
    const models: MenuGroup[] =
      makers.size < 2
        ? [{ id: "model", label: "Model", rows: all.filter(matches).map(row) }]
        : MAKERS.filter((maker) => makers.has(maker)).map((maker) => ({ id: `maker-${maker}`, label: maker, rows: all.filter((f) => makerOf(f) === maker && matches(f)).map(row) }));
    // As in the row: Default, then a model the list doesn't have, checked and not choosable, show
    // first; under Model before the makers when there are several.
    const first: MenuRow[] = [
      // A search keeps Default only when its name starts with the words, so "fa", on the way to "fast", doesn't.
      ...(defaultLabel().toLowerCase().startsWith(words)
        ? [{ value: DEFAULT_MODEL, label: defaultLabel(), description: props.defaultModel?.description ?? DEFAULT_DESCRIPTION, checked: props.choice.model === undefined }]
        : []),
      ...(props.choice.model !== undefined && !current() ? [{ value: UNLISTED, label: unlisted(), checked: true, disabled: true }] : []),
    ];
    if (models[0]?.id === "model") models[0].rows.unshift(...first);
    else models.unshift({ id: "model", label: "Model", rows: first });
    const auto = props.auto;
    const route: MenuGroup[] = auto
      ? [
          {
            id: "route",
            label: "Route",
            rows: [{ value: AUTO, label: "Auto", description: (auto.disabled ? auto.disabledReason : undefined) ?? auto.description, checked: auto.chosen, disabled: auto.disabled }],
          },
          // The profile is how Auto routes, so it shows only while Auto is chosen.
          {
            id: "profile",
            label: "Routes by",
            rows: (auto.chosen ? (auto.profiles ?? []) : []).map((p) => ({ value: `profile:${p.value}`, label: p.label, description: p.description, checked: p.value === auto.profile, disabled: auto.disabled })),
          },
        ]
      : [];
    const ais: MenuGroup = {
      id: "ai",
      label: "AI",
      rows: props.ais.map((ai) => ({ value: `ai:${ai.id}`, label: ai.label, description: ai.description, disabled: ai.disabled, checked: !autoChosen() && ai.id === props.choice.ai })),
    };
    // A search names models, so it hides Auto and the AIs; while Auto is chosen the router picks
    // the model, so the models go; a group left empty goes.
    return [...(words ? [] : [...route, ais]), ...(autoChosen() ? [] : models)].filter((group) => group.rows.length > 0);
  });
  // A model the search matched counts though it can't be chosen; one the list lacks doesn't.
  const anyModel = () => lists().some((group) => listsModels(group) && group.rows.some((row) => !row.disabled || row.value.startsWith("model:")));
  // The efforts Auto or the model offers: Auto's own while it is chosen, else the model's.
  const ownEffortRows = (): MenuRow[] => {
    if (autoChosen()) return (props.auto?.efforts ?? []).map((e) => ({ value: `effort:${e}`, label: capitalize(e), checked: e === props.choice.effort }));
    if (current()) return efforts().map((e) => ({ value: `effort:${e}`, label: capitalize(e), checked: !extra() && e === effort() }));
    const shown = !families() && !extra() && props.choice.effort;
    return shown ? [{ value: `effort:${shown}`, label: capitalize(shown), checked: true, disabled: true }] : [];
  };
  // The caller's extra efforts first; they need no model, so they show before the list loads too.
  const effortRows = createMemo<MenuRow[]>(() => [
    ...(props.extraEfforts ?? []).map((e) => ({ value: `extra:${e.value}`, label: e.label, description: e.description, checked: e.value === props.choice.effort })),
    ...ownEffortRows(),
  ]);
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
    } else if (value === AUTO) {
      // Zag calls this for no disabled row, Auto's and its profiles' with `auto.disabled` as an AI's.
      if (!autoChosen()) props.auto?.onChoose();
    } else if (kind === "profile") {
      if (rest !== props.auto?.profile) props.auto?.onProfile?.(rest);
    } else if (value === "fast") {
      if (now) choose(now.family, (o) => o.fast === !fast(), (o) => o.effort === effort());
    } else if (kind === "ai") {
      // Choosing the AI Auto last ran leaves Auto, so it counts too.
      if (rest !== props.choice.ai || autoChosen()) switchAi(rest as Ai);
    } else if (kind === "extra" || (kind === "effort" && autoChosen())) {
      chooseEffort(rest);
    } else if (value === DEFAULT_MODEL) {
      chooseDefault();
    } else if (kind === "model") {
      const family = families()?.find((f) => f.id === rest);
      if (family && family !== now?.family && !props.modelUnavailable?.(family)) choose(family, (o) => o.effort === effort(), (o) => o.fast === fast());
    } else if (kind === "effort" && now && (rest !== effort() || extra())) {
      chooseModelEffort(now.family, rest);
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
      initialFocusEl: () => searchBox() ?? null,
      onInteractOutside: (event: menu.InteractOutsideEvent) => {
        if (searchBox()?.parentElement?.contains(event.detail.originalEvent.target as Node)) event.preventDefault();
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
  // ↓ from the search box puts the focus in the list, on its first row; Enter chooses the first
  // model, or Default when it is all that is left, so a search never drops the model by Enter.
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
      const models = '.sc-agent-menu-models [role^="menuitem"]';
      const value = first(`${models}:not([data-value="${DEFAULT_MODEL}"])`) ?? first(models);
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
      const search = searchBox();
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
        aria-label={`${props.label ?? "Agent"}: ${spoken()}`}
        title={tooltip()}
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
          <Show when={!autoChosen()}>
            <div class="sc-agent-menu-search">
              <input
                ref={(element: HTMLInputElement) => (input = element)}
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
          </Show>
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
                  class={["sc-agent-menu-group", listsModels(group()) ? "sc-agent-menu-models" : group().id === "ai" ? "sc-agent-menu-ais" : "sc-agent-menu-route"]}
                >
                  <div ref={spread(() => api().getItemGroupLabelProps({ htmlFor: group().id }))} class="sc-agent-menu-label">
                    {group().label}
                    <Show when={group().id === "ai"}>
                      <span class="sc-agent-menu-note">{props.onSwitchAi ? " · applies from the next turn" : " · a new AI starts a new chat"}</span>
                    </Show>
                  </div>
                  <For each={group().rows} keyed={(item) => item.value}>
                    {(item) => {
                      // A row with a description is named by its label alone, and described by the line under it.
                      const described = createUniqueId();
                      const named = () => (item().description ? { "aria-label": item().label, "aria-describedby": described } : {});
                      return (
                        <div ref={spread(() => ({ ...row(item(), "radio", group().id === "ai"), ...named() }))} class="pt-menu-item">
                          <MenuCheck on={item().checked} />
                          <Show when={item().description} fallback={item().label}>
                            {(description) => (
                              <span class="pt-menu-item-text">
                                <span>{item().label}</span>
                                <span id={described} class="pt-menu-item-description">
                                  {description()}
                                </span>
                              </span>
                            )}
                          </Show>
                        </div>
                      );
                    }}
                  </For>
                </div>
              )}
            </For>
            <Show when={!autoChosen() && query().trim() && !anyModel()}>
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
                        <div ref={spread(() => row(item(), "radio"))} class="sc-agent-menu-segment" title={item().description}>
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
        <For each={props.options}>{(option) => (
            <option value={option.value} disabled={option.disabled} title={option.title}>
              {option.label}
            </option>
          )}</For>
      </select>
    </span>
  );
}
