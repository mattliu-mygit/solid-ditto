import { omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { isApple } from "./time";

/** A shortcut, as aria-keyshortcuts writes it, for a Button or IconButton. */
interface Shortcut {
  /**
   * The keys that press the button, as aria-keyshortcuts takes them: modifiers and a key joined by
   * "+", alternatives by a space, such as "Meta+Enter Control+Enter". The button's
   * aria-keyshortcuts says so to assistive technology; the page still listens for the keys itself.
   */
  shortcut?: string;
  /** The hint's own words in place of the keys written for the platform, such as "⌘↵". */
  shortcutHint?: string;
}

export interface ButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement>, Shortcut {
  /** "primary" for the main action on a screen, such as Submit review; "plain" (the default) for the rest. */
  variant?: "primary" | "plain";
}

const APPLE_KEYS: Record<string, string> = { Meta: "⌘", Control: "⌃", Alt: "⌥", Shift: "⇧" };
const KEYS: Record<string, string> = { Enter: "↵", Escape: "Esc", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Backspace: "⌫", Delete: "Del", Space: "Space", " ": "Space" };
const MODIFIERS = new Set(["Meta", "Control", "Alt", "Shift"]);

/**
 * A shortcut's keys as a hint for the platform: of the alternatives, on Apple's the first without
 * Control alone (⌘ rather than Ctrl), elsewhere the first without Meta, written "⌘↵" on Apple's
 * and "Ctrl+Enter" elsewhere; a single letter is upper case.
 */
export function shortcutText(shortcut: string, apple = isApple()): string {
  const alternatives = shortcut.trim().split(/\s+/).map((one) => one.split("+"));
  const fits = (keys: string[]) => (apple ? !keys.includes("Control") || keys.includes("Meta") : !keys.includes("Meta"));
  const keys = alternatives.find(fits) ?? alternatives[0] ?? [];
  const written = keys.map((key) => {
    const word = key === "Enter" && !apple ? key : (KEYS[key] ?? (key.length === 1 ? key.toUpperCase() : key));
    if (!MODIFIERS.has(key)) return word;
    return apple ? APPLE_KEYS[key]! : key === "Control" ? "Ctrl" : key;
  });
  return written.join(apple ? "" : "+");
}

/** The hint drawn after a button's label: hidden from screen readers, which read aria-keyshortcuts. */
function ShortcutHint(props: Shortcut) {
  return (
    <Show when={props.shortcut || props.shortcutHint}>
      <kbd class="pt-button-shortcut" aria-hidden="true">
        {props.shortcutHint ?? shortcutText(props.shortcut!)}
      </kbd>
    </Show>
  );
}

/**
 * A text button. It is type="button" unless told otherwise, so it never submits a form by accident.
 * With `shortcut`, it says its keys in aria-keyshortcuts and draws them after its label.
 */
export function Button(props: ButtonProps) {
  const rest = omit(props, "variant", "class", "children", "shortcut", "shortcutHint");
  return (
    <button type="button" {...rest} class={["pt-button", props.class]} data-variant={props.variant ?? "plain"} aria-keyshortcuts={props.shortcut ?? props["aria-keyshortcuts"]}>
      {props.children}
      <ShortcutHint shortcut={props.shortcut} shortcutHint={props.shortcutHint} />
    </button>
  );
}

export interface IconButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement>, Shortcut {
  /** What the button does, such as "Search". It names the button and shows as its tooltip. */
  label: string;
  /** The icon, usually an SVG. */
  children: JSX.Element;
}

/** A square button that shows only an icon. With `shortcut`, its tooltip ends with the keys, "Search (⌘K)", and aria-keyshortcuts says them. */
export function IconButton(props: IconButtonProps) {
  const rest = omit(props, "label", "class", "children", "shortcut", "shortcutHint");
  const title = () => (props.shortcut || props.shortcutHint ? `${props.label} (${props.shortcutHint ?? shortcutText(props.shortcut!)})` : props.label);
  return (
    <button type="button" {...rest} class={["pt-icon-button", props.class]} aria-label={props.label} title={title()} aria-keyshortcuts={props.shortcut ?? props["aria-keyshortcuts"]}>
      {props.children}
    </button>
  );
}
