import { children, createUniqueId, omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

export interface FieldProps {
  /**
   * The field's name: text, or markup such as a Highlight of a settings search's words. It is drawn
   * in the control's <label>, so the control's accessible name is its text without the markup.
   */
  label: JSX.Element;
  /** Gray text under the control, such as "5 to 120", or markup such as a Highlight. It describes the control. */
  hint?: JSX.Element;
  /** Text in the error color under the control. It also marks the control invalid. */
  error?: string;
}

/** The label, control, hint, and error that TextField, NumberField, and Select share. */
export function Field(props: FieldProps & { id: string; class?: JSX.HTMLAttributes<HTMLDivElement>["class"]; children: JSX.Element }) {
  // Read once and kept: it is read in a condition too, and each read of a JSX prop builds it anew.
  const hint = children(() => props.hint);
  return (
    <div class={["pt-field", props.class]}>
      <label class="pt-field-label" for={props.id}>
        {props.label}
      </label>
      <div class="pt-field-control">{props.children}</div>
      <Show when={shows(hint())}>
        <p id={`${props.id}-hint`} class="pt-field-hint">
          {hint()}
        </p>
      </Show>
      <Show when={props.error}>
        <p id={`${props.id}-error`} class="pt-field-error">
          {props.error}
        </p>
      </Show>
    </div>
  );
}

/**
 * The ids of the hint and error paragraphs that describe a field's control, if it has either.
 * `hint` is the hint already built, with `children`, so that Field draws the same elements.
 */
export function describedBy(id: string, hint: JSX.Element, error: string | undefined): string | undefined {
  const ids = [shows(hint) && `${id}-hint`, error && `${id}-error`].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

/** Whether built JSX draws anything: not nothing, a boolean, or empty text, such as a Highlight of "". */
function shows(element: unknown): boolean {
  if (Array.isArray(element)) return element.some(shows);
  return element !== null && element !== undefined && typeof element !== "boolean" && element !== "";
}

export interface TextFieldProps extends FieldProps, Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "type" | "id"> {}

/** A one-line text input with its label. */
export function TextField(props: TextFieldProps) {
  const id = createUniqueId();
  const rest = omit(props, "label", "hint", "error", "class");
  // Built once and handed to Field, which draws the same elements the description counts.
  const hint = children(() => props.hint);
  return (
    <Field id={id} label={props.label} hint={hint()} error={props.error} class={props.class}>
      <input
        {...rest}
        type="text"
        id={id}
        class="pt-input"
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={describedBy(id, hint(), props.error)}
      />
    </Field>
  );
}

export interface NumberFieldProps extends FieldProps, Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "type" | "id"> {
  /** The unit after the input, such as "minutes". */
  unit?: string;
}

/** A native number input with its label and an optional unit. `min`, `max`, and `step` work as on any number input. */
export function NumberField(props: NumberFieldProps) {
  const id = createUniqueId();
  const rest = omit(props, "label", "hint", "error", "unit", "class");
  const hint = children(() => props.hint);
  return (
    <Field id={id} label={props.label} hint={hint()} error={props.error} class={props.class}>
      <input
        {...rest}
        type="number"
        id={id}
        class="pt-input"
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={[props.unit && `${id}-unit`, describedBy(id, hint(), props.error)].filter(Boolean).join(" ") || undefined}
      />
      <Show when={props.unit}>
        <span id={`${id}-unit`} class="pt-field-unit">{props.unit}</span>
      </Show>
    </Field>
  );
}
