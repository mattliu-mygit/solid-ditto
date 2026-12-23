import * as menu from "@zag-js/menu";
import { createUniqueId, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { fitWindow, MenuList, type MenuItem } from "../Menu";
import { spread, useMachine } from "../zag";

export interface ComposerChipProps {
  /** An icon before the text, such as ShieldIcon for a permission level. */
  icon?: JSX.Element;
  /** The short text, such as "Auto". Leave it out for an icon alone, and pass `label`. */
  children?: JSX.Element;
  /** The accessible name, such as "Permissions: Auto"; start it with the text. Default: the text. */
  label?: string;
  /** The tooltip, such as what the level lets the agent do. Default: `label`. */
  title?: string;
  /** Called on a click, as to switch between two levels. Ignored with `items`. */
  onClick?(): void;
  /** Makes the chip open a menu of these, upward, as Menu's items, with onSelect. Read once. */
  items?: readonly MenuItem[];
  /** Called with the value of the menu item the user picked. */
  onSelect?(value: string): void;
  class?: string;
}

/**
 * A small quiet button for the left of a composer's bottom row (Composer's toolbar), saying how the
 * agent runs, such as "⛉ Auto" for its permission level: an icon and a word or two. A click calls
 * onClick, or, with `items`, opens a menu upward from the chip, fixed to the window so a pane that
 * clips doesn't cut it, and beside the chip in the DOM so it keeps the theme around it.
 */
export function ComposerChip(props: ComposerChipProps) {
  const face = () => (
    <>
      {props.icon}
      <Show when={props.children}>{(text) => <span class="sc-composer-chip-text">{text()}</span>}</Show>
    </>
  );
  if (!untrack(() => props.items))
    return (
      <button type="button" class={["sc-composer-chip", props.class]} aria-label={props.label} title={props.title ?? props.label} onClick={() => props.onClick?.()}>
        {face()}
      </button>
    );
  const id = createUniqueId();
  const positioning = fitWindow("top-start", "fixed");
  const api = useMachine(menu.machine, () => ({ id, positioning, onSelect: (details) => props.onSelect?.(details.value) }), menu.connect);
  return (
    <span class="sc-composer-chip-menu">
      <button ref={spread(() => api().getTriggerProps())} type="button" class={["sc-composer-chip", props.class]} aria-label={props.label} title={props.title ?? props.label}>
        {face()}
      </button>
      <MenuList api={api} items={props.items ?? []} />
    </span>
  );
}
