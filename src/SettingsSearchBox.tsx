import { createUniqueId, onSettled } from "solid-js";
import { describedBy, Field } from "./Field";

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
 * it holds a query. `/` focuses it from anywhere on the page but a text field, and Esc clears it.
 */
export function SettingsSearch(props: SettingsSearchProps) {
  const id = createUniqueId();
  let input!: HTMLInputElement;
  const hint = () => (props.value ? `${props.count} of ${props.total} ${props.total === 1 ? "setting" : "settings"}` : undefined);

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
    <Field id={id} label="Search settings" hint={hint()} class="pt-settings-search">
      <input
        ref={input}
        type="search"
        id={id}
        class="pt-input"
        value={props.value}
        autocomplete="off"
        spellcheck={false}
        aria-keyshortcuts="/"
        aria-describedby={describedBy(id, { label: "Search settings", hint: hint() })}
        onInput={(event) => props.onInput(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !props.value) return;
          // Esc with a query clears it; with none, it goes on to whatever holds the form, such as a dialog.
          event.preventDefault();
          props.onInput("");
        }}
      />
    </Field>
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
 * title with the words of a search. The text is drawn as text, never as markup.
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
