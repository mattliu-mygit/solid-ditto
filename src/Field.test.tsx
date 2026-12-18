import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./Checkbox";
import { NumberField, TextField } from "./Field";
import { Select } from "./Select";
import { Highlight } from "./SettingsSearchBox";
import { axeViolations, render } from "./test/render";

describe("form controls", () => {
  it("label their controls and describe them with the unit, the hint, and the error", async () => {
    render(() => (
      <>
        <NumberField label="Poll every" unit="minutes" min={5} max={120} value="15" hint="5 to 120" />
        <NumberField label="Stop a poll after" unit="minutes" value="3" error="Must be at least 5." />
        <TextField label="Review skills" value="multi-angle-review" />
        <Select label="Review agent" options={[{ value: "devin", label: "Devin" }, { value: "claude", label: "Claude" }]} />
        <Checkbox label="Untagged team asks" />
      </>
    ));
    const interval = screen.getByRole("spinbutton", { name: "Poll every" });
    expect(interval).toHaveAttribute("min", "5");
    expect(interval).toHaveAttribute("max", "120");
    expect(interval).toHaveAccessibleDescription("minutes 5 to 120");
    expect(interval).not.toHaveAttribute("aria-invalid");
    const limit = screen.getByRole("spinbutton", { name: "Stop a poll after" });
    expect(limit).toHaveAttribute("aria-invalid", "true");
    expect(limit).toHaveAccessibleDescription("minutes Must be at least 5.");
    expect(screen.getAllByText("minutes")).toHaveLength(2);
    expect(screen.getByRole("textbox", { name: "Review skills" })).toHaveValue("multi-angle-review");
    expect(screen.getByRole("combobox", { name: "Review agent" })).toHaveValue("devin");
    expect(screen.getByRole("checkbox", { name: "Untagged team asks" })).not.toBeChecked();
    expect(await axeViolations()).toEqual([]);
  });

  it("take a highlighted label and hint, and keep the control's name and description plain text", async () => {
    let built = 0;
    const Counted = (props: { text: string; words: string[] }) => {
      built += 1;
      return <Highlight text={props.text} words={props.words} />;
    };
    const container = render(() => (
      <main>
        <NumberField label={<Counted text="Poll every" words={["ev"]} />} hint={<Counted text="5 to 120" words={["120"]} />} unit="minutes" value="15" />
        <TextField label={<Counted text="Review skills" words={["skill"]} />} hint={<Counted text="Comma separated" words={["comma"]} />} />
        <Select label={<Counted text="Review agent" words={["agent"]} />} hint={<Counted text="Who reviews" words={["who"]} />} options={[{ value: "devin", label: "Devin" }]} />
      </main>
    ));
    expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(["ev", "120", "skill", "Comma", "agent", "Who"]);
    // Each JSX prop is built once, not once per read.
    expect(built).toBe(6);
    // A mark inside a word doesn't split the name: "Poll every", not "Poll ev ery".
    const interval = screen.getByRole("spinbutton", { name: "Poll every" });
    expect(interval).toHaveAccessibleDescription("minutes 5 to 120");
    expect(screen.getByRole("textbox", { name: "Review skills" })).toHaveAccessibleDescription("Comma separated");
    expect(screen.getByRole("combobox", { name: "Review agent" })).toHaveAccessibleDescription("Who reviews");
    expect(await axeViolations()).toEqual([]);
  });

  it("draw a hint that is empty markup as no hint", () => {
    const container = render(() => <TextField label="Review skills" hint={<Highlight text="" words={["x"]} />} />);
    const box = screen.getByRole("textbox", { name: "Review skills" });
    expect(box).not.toHaveAttribute("aria-describedby");
    expect(container.querySelector(".pt-field-hint")).toBeNull();
  });

  it("draw schema text with markup in it as text, highlighted or not", () => {
    const container = render(() => (
      <>
        <TextField label="<b>Plain</b> label" hint="<b>Plain</b> hint" />
        <Select label={<Highlight text="<b>Marked</b> label" words={["label"]} />} hint={<Highlight text="<b>Marked</b> hint" words={["hint"]} />} options={[]} />
      </>
    ));
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByRole("textbox", { name: "<b>Plain</b> label" })).toHaveAccessibleDescription("<b>Plain</b> hint");
    expect(screen.getByRole("combobox", { name: "<b>Marked</b> label" })).toHaveAccessibleDescription("<b>Marked</b> hint");
  });

  it("report changes through the native events", () => {
    const onInput = vi.fn();
    const onSelect = vi.fn();
    const onCheck = vi.fn();
    render(() => (
      <>
        <TextField label="Message" onInput={(event) => onInput(event.currentTarget.value)} />
        <Select label="Agent" options={[{ value: "devin", label: "Devin" }, { value: "claude", label: "Claude" }]} onChange={(event) => onSelect(event.currentTarget.value)} />
        <Checkbox label="Include in review" onChange={(event) => onCheck(event.currentTarget.checked)} />
      </>
    ));
    fireEvent.input(screen.getByRole("textbox", { name: "Message" }), { target: { value: "Pre-approving to unblock" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Agent" }), { target: { value: "claude" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Include in review" }));
    expect(onInput).toHaveBeenCalledWith("Pre-approving to unblock");
    expect(onSelect).toHaveBeenCalledWith("claude");
    expect(onCheck).toHaveBeenCalledWith(true);
  });
  it("keep a select's value when its options are drawn again", () => {
    // A caller that builds the options on each read, as a settings form does, replaces every
    // <option>, and a select whose chosen option is removed falls back to its first.
    const [value, setValue] = createSignal("devin");
    const [extra, setExtra] = createSignal<string | null>(null);
    const options = () => [
      { value: "claude", label: "Claude" },
      { value: "devin", label: "Devin" },
      ...(extra() ? [{ value: extra()!, label: extra()! }] : []),
    ];
    render(() => <Select label="Agent" options={options()} value={value()} onChange={(event) => setValue(event.currentTarget.value)} />);
    const select = screen.getByRole("combobox", { name: "Agent" });
    expect(select).toHaveValue("devin");

    setExtra("codex");
    flush();
    expect(select).toHaveValue("devin");

    fireEvent.change(select, { target: { value: "codex" } });
    flush();
    expect(select).toHaveValue("codex");

    // A value set before its option exists shows once the option arrives.
    setExtra(null);
    setValue("astra");
    flush();
    setExtra("astra");
    flush();
    expect(select).toHaveValue("astra");
  });
});
