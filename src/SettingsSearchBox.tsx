import { createUniqueId, onSettled, Show } from "solid-js";
import { Button } from "./Button";
import { Field } from "./Field";

export interface SettingsSearchProps {
  /** The query the box shows. */
  value: string;
  /** Called with the new query as the user types, and with "" on Esc. */
  onInput: (value: string) => void;
  /** How many settings match, from searchSettingFields. */
  count: number;
  /** How many settings there are. */
  total: number;
}

/**
 * The "Search settings" box for the top of a settings form, with "4 of 37 settings" under it while
 * it holds a query, in a status screen readers announce as it changes. `/` focuses it unless the
 * focus is in any input (a checkbox too), textarea, select, or contenteditable element, a modifier
 * other than Shift is held, or another handler has already handled the key; Esc clears it.
 */
export function SettingsSearch(props: SettingsSearchProps) {
  const id = createUniqueId();
  let input!: HTMLInputElement;
  const countText = () => (props.value ? `${props.count} of ${props.total} ${props.total === 1 ? "setting" : "settings"}` : "");

  onSettled(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Shift isn't checked: some keyboard layouts need it to type "/".
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || typing(event.target)) return;
      event.preventDefault();
      input.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div class="pt-settings-search">
      <Field id={id} label="Search settings">
        <input
          ref={input}
          type="search"
          id={id}
          class="pt-input"
          value={props.value}
          autocomplete="off"
          spellcheck={false}
          aria-keyshortcuts="/"
          aria-describedby={countText() ? `${id}-count` : undefined}
          onInput={(event) => props.onInput(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !props.value) return;
            // Esc with a query clears it; with none, it goes on to whatever holds the form, such as a dialog.
            event.preventDefault();
            props.onInput("");
          }}
        />
      </Field>
      {/* Always on the page, empty without a query, so screen readers announce the count as it changes (WCAG 4.1.3). */}
      <p id={`${id}-count`} class="pt-field-hint pt-settings-search-count" role="status">
        {countText()}
      </p>
    </div>
  );
}

export interface SettingsSearchNotesProps {
  /** The query in the search box. */
  query: string;
  /** How many settings match it, from searchSettingFields. */
  count: number;
  /** How many changed settings the search hides; their edits stay in the form's draft. */
  hiddenEdits: number;
  /** Called by the Clear button shown when nothing matches. */
  onClear: () => void;
}

/**
 * The lines under a settings search: "No settings match “query”." with a Clear button when nothing
 * matches, and "2 changed settings are hidden by the search." while edited fields are hidden.
 * Nothing otherwise.
 */
export function SettingsSearchNotes(props: SettingsSearchNotesProps) {
  return (
    <>
      <Show when={props.query.trim() !== "" && props.count === 0}>
        <p class="pt-settings-search-note">
          No settings match “{props.query.trim()}”. <Button onClick={() => props.onClear()}>Clear</Button>
        </p>
      </Show>
      <Show when={props.hiddenEdits > 0}>
        <p class="pt-settings-search-note">
          {props.hiddenEdits === 1 ? "1 changed setting is hidden by the search." : `${props.hiddenEdits} changed settings are hidden by the search.`}
        </p>
      </Show>
    </>
  );
}

/** Whether a key pressed in `target` types into it. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select")) return true;
  return target.closest("[contenteditable]:not([contenteditable='false'])") !== null;
}

/**
 * `text` with each occurrence of any of `words`, ignoring case, in a `<mark>`, such as a setting's
 * title with the words of a search, passed as a field's `label` or `hint`. The text is drawn as
 * text, never as markup.
 */
export function Highlight(props: { text: string; words: readonly string[] }) {
  const parts = () => {
    const words = [...new Set(props.words.filter(Boolean))].sort((a, b) => b.length - a.length);
    if (words.length === 0) return [props.text];
    // With one capturing group, split puts each match at an odd index, between the text around it.
    return props.text.split(new RegExp(`(${words.map(escapeRegExp).join("|")})`, "i"));
  };
  return <>{parts().map((part, index) => (index % 2 === 1 ? <mark class="pt-highlight">{part}</mark> : part))}</>;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
