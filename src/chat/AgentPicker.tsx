import { createEffect, createMemo, For, Show } from "solid-js";
import { IconButton } from "../Button";
import { Checkbox } from "../Checkbox";
import { RefreshIcon } from "../icons";

/**
 * The models an AI offers, as eevee-chat lists them: families, such as Claude Opus 5.5, each with
 * its options, one per model, effort, and fast pairing. `stale` while eevee-chat fetches them again.
 */
export type AgentChoices = {
  ai: string;
  fetchedAt?: string;
  stale: boolean;
  families: { id: string; label: string; options: AgentChoiceOption[] }[];
};
/** One model the AI can run, at one effort, fast or not. */
export type AgentChoiceOption = { model: string; effort?: string; fast: boolean; label: string };
/** The AI a chat runs, and its model and effort; no model means the AI's default. */
export type AgentChoice = { ai: string; model?: string; effort?: string };

export interface AgentPickerProps {
  /** The AIs to choose from, in order, each named by the caller, such as { id: "claude", label: "Claude Code" }. */
  ais: readonly { id: string; label: string }[];
  /** What the chat runs now. */
  choice: AgentChoice;
  /** The models `choice.ai` offers; undefined until they load. Choices for another AI count as not loaded. */
  choices?: AgentChoices;
  /** A refresh of `choices` is running: the refresh button spins and ignores clicks. */
  loading?: boolean;
  /** The user chose a model, an effort, or Fast, resolved to one of the family's options. */
  onChoose(choice: AgentChoice): void;
  /** The user chose another AI. A conversation can't move between AIs, so this starts a new chat. */
  onNewChat(ai: string): void;
  /** Fetch `choices` again. */
  onRefresh(): void;
  /** The group's accessible name. Default "Agent". */
  label?: string;
  class?: string;
}

type Family = AgentChoices["families"][number];
type SelectOption = { value: string; label: string };

const NEW_CHAT = "Changing the AI starts a new chat: a conversation can't move from one AI's CLI to another.";

/**
 * The AI, model family, effort, and Fast of a chat-only plugin's agent, for the chat's header,
 * with a button that fetches the models again. Changing the AI calls onNewChat; the others call
 * onChoose with the option they pick. It keeps no choice: each select shows `choice` until the
 * caller passes a new one. It wraps onto more rows in a narrow pane.
 */
export function AgentPicker(props: AgentPickerProps) {
  const families = () => (props.choices?.ai === props.choice.ai ? props.choices.families : undefined);
  // The family and option `choice` names: its model, and its effort when it has one.
  const current = createMemo(() => {
    for (const family of families() ?? []) {
      const option = family.options.find((o) => o.model === props.choice.model && (props.choice.effort === undefined || o.effort === props.choice.effort));
      if (option) return { family, option };
    }
    return undefined;
  });
  const efforts = createMemo(() => [...new Set(current()?.family.options.flatMap((o) => (o.effort === undefined ? [] : [o.effort])))]);
  const familyOptions = createMemo<SelectOption[]>(() => {
    const listed = (families() ?? []).map((family) => ({ value: family.id, label: family.label }));
    // A model the list doesn't have, or none (the AI's default), shows as itself before the families.
    return current() ? listed : [{ value: "", label: props.choice.model ?? "Default model" }, ...listed];
  });
  // Effort goes in the choice only when the model alone doesn't name the option, as with Claude
  // Code's and Codex's efforts, which share a model; Devin's each have their own model.
  const choose = (family: Family, ...prefer: ((option: AgentChoiceOption) => boolean)[]) => {
    const option = narrow(family.options, prefer);
    if (!option) return;
    const shared = family.options.some((other) => other !== option && other.model === option.model);
    props.onChoose(shared && option.effort !== undefined ? { ai: props.choice.ai, model: option.model, effort: option.effort } : { ai: props.choice.ai, model: option.model });
  };
  const effort = () => current()?.option.effort;
  const fast = () => current()?.option.fast ?? false;

  return (
    <div role="group" aria-label={props.label ?? "Agent"} class={["sc-agent-picker", props.class]}>
      <PickerSelect
        label="AI"
        title={NEW_CHAT}
        value={props.choice.ai}
        options={props.ais.map((ai) => ({ value: ai.id, label: ai.label }))}
        onChoose={(ai) => props.onNewChat(ai)}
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
