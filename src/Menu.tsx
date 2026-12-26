import * as menu from "@zag-js/menu";
import { createSignal, createUniqueId, For, Show, type Accessor } from "solid-js";
import { Portal, type JSX } from "@solidjs/web";
import { IconButton } from "./Button";
import { CheckIcon, ChevronDownIcon } from "./icons";
import { spread, useMachine } from "./zag";

export interface MenuItem {
  value: string;
  label: string;
  disabled?: boolean;
  /**
   * Makes the item a choice that shows whether it is on: "radio" for one choice among several, such
   * as a status filter, or "checkbox" for an independent switch. Leave it out for an action.
   */
  type?: "radio" | "checkbox";
  /** Whether a radio or checkbox item is on. The menu shows it; `onSelect` reports a choice. */
  checked?: boolean;
  /** One line under the label that says what the item does, such as what a view shows. */
  description?: string;
  /**
   * Draws an icon before the label, such as `ShieldIcon`: a function rather than an element, so a
   * ComposerChip can draw the chosen item's icon on its button too.
   */
  icon?: () => JSX.Element;
}

interface MenuBase {
  /** The icon trigger's accessible name and tooltip, such as "More actions"; a text trigger's tooltip. */
  label: string;
  items: readonly MenuItem[];
  onSelect: (value: string) => void;
  /** Whether choosing an item closes the list, as it does by default; false keeps a list of switches open. */
  closeOnSelect?: boolean;
  /**
   * The trigger's tabindex: -1 takes it out of the Tab order, for a row whose menu opens with
   * Shift+F10 or the context-menu key on the row, so a list of rows stays one Tab stop. A click
   * still opens it. Default: in the Tab order.
   */
  tabIndex?: number;
}

/** A menu's trigger is an icon button or a text button with a chevron, never both. */
export type MenuProps = MenuBase &
  (
    | {
        /** The trigger's icon, for an icon button. */
        icon: JSX.Element;
        text?: never;
      }
    | {
        /** Text for a text button with a chevron, such as the version of a review a page shows; the text names the button and the list. */
        text: JSX.Element;
        icon?: never;
      }
  );

/**
 * An icon button, or a text button, that opens a list of actions or choices, with Zag.js's menu behavior: arrow keys
 * and typeahead move between items, Enter or a click runs one, and Escape or an outside click closes
 * the list and returns focus to the button. A radio or checkbox item is a menuitemradio or
 * menuitemcheckbox with aria-checked, and shows a check mark while it is on. The list stays in the
 * window, scrolling when it is short, with the checked item in view (`fitWindow`).
 */
export function Menu(props: MenuProps) {
  const id = createUniqueId();
  // Fixed to the window, so a landmark that scrolls or clips, which the list is drawn in, doesn't cut it.
  const positioning = fitWindow("bottom-start", "fixed");
  const api = useMachine(menu.machine, () => ({ id, positioning, closeOnSelect: props.closeOnSelect ?? true, onSelect: (details) => props.onSelect(details.value) }), menu.connect);
  const triggerProps = spread(() => api().getTriggerProps());
  // The list is drawn in the landmark or dialog the button is in, so its items are inside the
  // page's landmarks (axe's "region") and a dialog's focus trap; with none, at the end of the body.
  const [mount, setMount] = createSignal<HTMLElement | null>(null);
  const trigger = (element: HTMLElement) => {
    triggerProps(element);
    queueMicrotask(() => setMount(landmarkOf(element)));
  };
  return (
    <>
      <Show
        when={props.text}
        fallback={
          <IconButton ref={trigger} label={props.label} tabindex={props.tabIndex}>
            {props.icon}
          </IconButton>
        }
      >
        <button ref={trigger} type="button" class="pt-button pt-menu-text-trigger" title={props.label} tabindex={props.tabIndex}>
          <span class="pt-menu-text">{props.text}</span>
          <ChevronDownIcon />
        </button>
      </Show>
      <Show when={mount()}>
        {(at) => (
          <Portal mount={at()}>
            <MenuList api={api} items={props.items} />
          </Portal>
        )}
      </Show>
    </>
  );
}

/** Elements that are landmarks, or dialogs, a popup drawn in stays inside of. */
const LANDMARK =
  'main, nav, aside, search, [role="main"], [role="navigation"], [role="complementary"], [role="search"], [role="banner"], [role="contentinfo"], section[aria-label], section[aria-labelledby], form[aria-label], form[aria-labelledby], [role="region"][aria-label], [role="region"][aria-labelledby], [role="form"][aria-label], dialog, [role="dialog"], [role="alertdialog"], body > header, body > footer';

/** The nearest landmark or dialog around `element`, else the document's body. */
export function landmarkOf(element: HTMLElement): HTMLElement {
  return element.parentElement?.closest<HTMLElement>(LANDMARK) ?? element.ownerDocument.body;
}

/**
 * A menu's positioning that keeps its list in the window. Floating UI, which Zag.js positions with,
 * puts the list on `placement`'s side of its button, or on the other side when the list doesn't fit
 * there and that side has more room; its size middleware sets `--available-height` to the room on
 * the list's side less 8 pixels, which `.pt-menu` takes as its max height and scrolls past. Each
 * time the menu opens, once the list is placed, the first item `reveal` matches, by default the
 * first checked one, scrolls into view. Make one per menu, outside the machine's props function,
 * so the opening it tracks survives the props changing.
 */
export function fitWindow(placement: menu.PositioningOptions["placement"] = "bottom-start", strategy: "absolute" | "fixed" = "absolute", reveal = '[aria-checked="true"]'): menu.PositioningOptions {
  let opening = true;
  return {
    placement,
    strategy,
    async updatePosition({ updatePosition, floatingElement }) {
      await updatePosition();
      if (!opening) return;
      opening = false;
      floatingElement?.querySelector(reveal)?.scrollIntoView?.({ block: "nearest" });
    },
    // Zag ends the positioning, saying it isn't placed, when the menu closes.
    onPositioned({ placed }) {
      if (!placed) opening = true;
    },
  };
}

/**
 * A menu's positioner and list of `items`, for a menu machine's `api`: Menu draws it in a portal, and
 * ComposerChip beside its button, so it keeps the theme of the page part around it.
 */
export function MenuList(props: { api: Accessor<menu.Api>; items: readonly MenuItem[] }) {
  const api = () => props.api();
  const itemProps = (item: MenuItem) =>
    item.type
      ? api().getOptionItemProps({ type: item.type, value: item.value, checked: item.checked ?? false, disabled: item.disabled })
      : api().getItemProps({ value: item.value, disabled: item.disabled });
  return (
    <div ref={spread(() => api().getPositionerProps())} class="pt-menu-positioner">
      <ul ref={spread(() => api().getContentProps())} class="pt-menu">
        {/* Keyed by value, so a caller that rebuilds its items keeps the same rows. */}
        <For each={props.items} keyed={(item) => item.value}>
          {(item) => (
            <li ref={spread(() => itemProps(item()))} class="pt-menu-item">
              <Show when={item().type}>
                <span class="pt-menu-item-check" aria-hidden="true">
                  <Show when={item().checked}>
                    <CheckIcon />
                  </Show>
                </span>
              </Show>
              <Show when={item().icon}>{(icon) => <span class="pt-menu-item-icon">{icon()()}</span>}</Show>
              <Show when={item().description} fallback={item().label}>
                <span class="pt-menu-item-text">
                  <span>{item().label}</span>
                  <span class="pt-menu-item-description">{item().description}</span>
                </span>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
