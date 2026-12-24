import { createMemo, createUniqueId, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Button } from "./Button";
import { latest } from "./latest";

export interface SelectableListProps<T> {
  /** The rows to show, after your filter. Selected ids that none of them has count as "not shown". */
  items: readonly T[];
  /** Each item's id, the one the selection holds. */
  itemId: (item: T) => string;
  /**
   * The selected ids, which you keep: the list never drops one, so a selection survives a filter
   * that hides its row. Remove an id yourself once its item is gone.
   */
  selected: ReadonlySet<string>;
  /** Called with the whole new selection, a new Set, on every change. */
  onSelectedChange: (selected: Set<string>) => void;
  /** The list's accessible name, such as "Items to clean". */
  label: string;
  /**
   * Draws a row's content beside its checkbox. Its text names the checkbox unless `rowLabel` does.
   * Rows are kept by `itemId`, so what you draw in one, such as a field's text, survives new objects
   * for the same items; `item` reads the latest of them, so JSX that reads its fields stays current.
   */
  children: (item: T) => JSX.Element;
  /** The checkbox's accessible name for an item, such as its path. Default: the row's text. */
  rowLabel?: (item: T) => string;
  /** The selection's total, in your words, such as "170 GiB", after "2 selected". */
  total?: string;
  /** The one action's words, such as "Clean 2 items". */
  actionLabel: string;
  /** Called when the action's button is pressed. The button is off while nothing is selected. */
  onAction: () => void;
  /** Turns the action off, such as while it runs. */
  actionDisabled?: boolean;
  /** Controls before the count, such as a filter. */
  toolbar?: JSX.Element;
  /** The id of a row to mark as the current one, such as the one a treemap's tile points to. */
  current?: string;
  /** Shown in place of the rows when `items` is empty. Default "Nothing to show." */
  empty?: JSX.Element;
  /** The header checkbox's name. Default "Select all shown". */
  selectAllLabel?: string;
  class?: string;
}

/**
 * Rows with checkboxes, a header checkbox for the rows shown, "2 selected · 170 GiB · 1 not shown",
 * and one action. The selection is yours: the list reports each change and never drops an id, so
 * rows a filter hides stay selected. Space toggles the focused checkbox; a Shift-click (or
 * Shift+Space) sets every row from the last one toggled to this one as this one is set.
 */
export function SelectableList<T>(props: SelectableListProps<T>) {
  const id = createUniqueId();
  // The row last toggled, which a Shift-click's range starts from. Plain data: nothing draws it.
  let anchor: string | undefined;
  const keys = createMemo(() => props.items.map((item) => props.itemId(item)));
  const shownSelected = () => keys().filter((key) => props.selected.has(key)).length;
  const hidden = () => {
    const shown = new Set(keys());
    let count = 0;
    for (const key of props.selected) if (!shown.has(key)) count++;
    return count;
  };
  const all = () => keys().length > 0 && shownSelected() === keys().length;
  const some = () => shownSelected() > 0 && !all();
  const summary = () => [`${props.selected.size} selected`, props.selected.size > 0 && props.total, hidden() > 0 && `${hidden()} not shown`].filter(Boolean).join(" · ");

  const toggleAll = () => {
    const next = new Set(props.selected);
    // All shown are selected: clear them. Otherwise select every shown row. Hidden rows keep theirs.
    const on = !all();
    for (const key of keys()) on ? next.add(key) : next.delete(key);
    props.onSelectedChange(next);
  };
  const toggle = (key: string, event: MouseEvent) => {
    const on = !props.selected.has(key);
    const next = new Set(props.selected);
    const from = anchor === undefined ? -1 : keys().indexOf(anchor);
    const to = keys().indexOf(key);
    const range = event.shiftKey && from >= 0 ? keys().slice(Math.min(from, to), Math.max(from, to) + 1) : [key];
    for (const k of range) on ? next.add(k) : next.delete(k);
    anchor = key;
    props.onSelectedChange(next);
  };

  return (
    <div class={["pt-selectable", props.class]}>
      <div class="pt-selectable-head">
        <input
          type="checkbox"
          class="pt-selectable-check"
          aria-label={props.selectAllLabel ?? "Select all shown"}
          checked={all()}
          prop:indeterminate={some()}
          disabled={keys().length === 0}
          onClick={toggleAll}
        />
        <Show when={props.toolbar}>
          <div class="pt-selectable-toolbar">{props.toolbar}</div>
        </Show>
        <span class="pt-selectable-summary" role="status">
          {summary()}
        </span>
        <Button variant="primary" disabled={props.selected.size === 0 || props.actionDisabled} onClick={() => props.onAction()}>
          {props.actionLabel}
        </Button>
      </div>
      <Show when={keys().length > 0} fallback={<p class="pt-selectable-empty">{props.empty ?? "Nothing to show."}</p>}>
        <ul class="pt-selectable-rows" aria-label={props.label}>
          {/* Keyed by id: a page that reads its data again gets new objects, and a row they remounted
              would lose what the caller drew in it, such as a field's text or its focus. */}
          <For each={props.items} keyed={(item) => props.itemId(item)}>
            {(item) => {
              const key = () => props.itemId(item());
              const content = () => `${id}-${keys().indexOf(key())}`;
              return (
                <li class="pt-selectable-row" data-key={key()} data-selected={props.selected.has(key()) ? "" : undefined} aria-current={props.current === key() ? "true" : undefined}>
                  <input
                    type="checkbox"
                    class="pt-selectable-check"
                    checked={props.selected.has(key())}
                    aria-label={props.rowLabel?.(item())}
                    aria-labelledby={props.rowLabel ? undefined : content()}
                    onClick={(event: MouseEvent) => toggle(key(), event)}
                  />
                  <div id={content()} class="pt-selectable-content">
                    {props.children(latest(item))}
                  </div>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </div>
  );
}
