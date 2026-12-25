import * as menu from "@zag-js/menu";
import { createMemo, createUniqueId, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ChevronDownIcon } from "../icons";
import { fitWindow, MenuList, type MenuItem } from "../Menu";
import { spread, useMachine } from "../zag";

export interface ComposerChipProps {
  /** An icon before the text, such as ShieldIcon for a permission level. With `value`, the chosen item's own `icon` takes its place. */
  icon?: JSX.Element;
  /** The short text, such as "Auto". Leave it out for an icon alone, and pass `label`; with `value`, it defaults to the chosen item's label. */
  children?: JSX.Element;
  /** The accessible name, such as "Permissions: Auto"; start it with the text. Default: the text. */
  label?: string;
  /** The tooltip, such as what the level lets the agent do. Default: `label`. */
  title?: string;
  /** Called on a click, as to switch between two levels. Ignored with `items`. Without it or `items`, the chip is no button: its words and tooltip only. */
  onClick?(): void;
  /**
   * Makes the chip open a menu of these, upward, as Menu's items, with onSelect, and puts a chevron
   * after its text. Each item may say what it does in `description` and carry an `icon`. Read once.
   */
  items?: readonly MenuItem[];
  /**
   * With `items`, the value of the item in effect: the menu lists the items as one choice with a
   * check on this one, and the chip shows its icon and label. Without it, the items are drawn as
   * given.
   */
  value?: string;
  /** Called with the value of the menu item the user picked. */
  onSelect?(value: string): void;
  class?: string;
}

/**
 * A small quiet button for the left of a composer's bottom row (Composer's toolbar), saying how the
 * agent runs, such as "⛉ Auto" for its permission level: an icon and a word or two. A click calls
 * onClick, or, with `items`, opens a menu upward from the chip, fixed to the window so a pane that
 * clips doesn't cut it, and beside the chip in the DOM so it keeps the theme around it. With `value`
 * the menu is a choice: "⛉ Auto ▾" opens Auto and Ask, each with what it lets the agent do, Auto
 * checked. With neither onClick nor `items`, as for a level the user can't change there, it is no
 * button but the same words with the tooltip, which a screen reader reads as `label`.
 */
export function ComposerChip(props: ComposerChipProps) {
  const chosen = () => (props.value === undefined ? undefined : props.items?.find((item) => item.value === props.value));
  const text = () => props.children ?? chosen()?.label;
  const face = () => (
    <>
      {chosen()?.icon?.() ?? props.icon}
      <Show when={text()}>{(shown) => <span class="sc-composer-chip-text">{shown()}</span>}</Show>
    </>
  );
  if (!untrack(() => props.items))
    return (
      // With no onClick, the chip only says how the agent runs: words with the tooltip, no button
      // that does nothing, and the label read in place of the words. It follows onClick, so a
      // handler that arrives later, as once a product's settings load, makes it a button.
      <Show
        when={props.onClick}
        fallback={
          <span class={["sc-composer-chip", props.class]} data-static="" title={props.title ?? props.label}>
            {props.icon}
            <Show when={props.label}>{(label) => <span class="sc-visually-hidden">{label()}</span>}</Show>
            <Show when={text()}>
              {(shown) => (
                <span class="sc-composer-chip-text" aria-hidden={props.label ? "true" : undefined}>
                  {shown()}
                </span>
              )}
            </Show>
          </span>
        }
      >
        <button type="button" class={["sc-composer-chip", props.class]} aria-label={props.label} title={props.title ?? props.label} onClick={() => props.onClick?.()}>
          {face()}
        </button>
      </Show>
    );
  const id = createUniqueId();
  const positioning = fitWindow("top-start", "fixed");
  const api = useMachine(menu.machine, () => ({ id, positioning, onSelect: (details) => props.onSelect?.(details.value) }), menu.connect);
  const items = createMemo(() =>
    props.value === undefined ? (props.items ?? []) : (props.items ?? []).map((item): MenuItem => ({ ...item, type: "radio", checked: item.value === props.value })),
  );
  const label = () => props.label ?? chosen()?.label;
  return (
    <span class="sc-composer-chip-menu">
      <button ref={spread(() => api().getTriggerProps())} type="button" class={["sc-composer-chip", props.class]} aria-label={label()} title={props.title ?? label()}>
        {face()}
        <span class="sc-composer-chip-chevron">
          <ChevronDownIcon />
        </span>
      </button>
      <MenuList api={api} items={items()} />
    </span>
  );
}
