import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Highlight, SettingsSearch, SettingsSearchNotes } from "./SettingsSearchBox";
import { axeViolations, cleanup, render } from "./test/render";

describe("SettingsSearch", () => {
  it("slash focuses the box unless typing in a field", async () => {
    render(() => (
      <main>
        <SettingsSearch value="" onInput={vi.fn()} count={37} total={37} />
        <label>
          Note <input type="text" />
        </label>
      </main>
    ));
    const box = screen.getByRole("searchbox", { name: "Search settings" });
    const note = screen.getByRole("textbox", { name: "Note" });

    // "/" anywhere else focuses the box and isn't typed into it.
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(false);
    expect(box).toHaveFocus();

    // "/" in another text field types a slash there: the key goes on, and the focus stays.
    note.focus();
    expect(fireEvent.keyDown(note, { key: "/" })).toBe(true);
    expect(note).toHaveFocus();

    // A shortcut with a modifier, such as ⌘/, is someone else's.
    note.blur();
    expect(fireEvent.keyDown(document.body, { key: "/", metaKey: true })).toBe(true);
    expect(box).not.toHaveFocus();
    expect(await axeViolations()).toEqual([]);
  });

  it("stops listening for slash when it unmounts", () => {
    render(() => <SettingsSearch value="" onInput={vi.fn()} count={0} total={0} />);
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(false);
    cleanup();
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(true);
  });

  it("escape clears", () => {
    const onInput = vi.fn();
    render(() => <SettingsSearch value="x" onInput={onInput} count={4} total={37} />);
    const box = screen.getByRole("searchbox", { name: "Search settings" });
    fireEvent.input(box, { target: { value: "xy" } });
    expect(onInput).toHaveBeenLastCalledWith("xy");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onInput).toHaveBeenLastCalledWith("");
  });

  it("the count shows only with a query, in a status that is always there", () => {
    const [value, setValue] = createSignal("");
    const [count, setCount] = createSignal(37);
    render(() => <SettingsSearch value={value()} onInput={vi.fn()} count={count()} total={37} />);
    const box = screen.getByRole("searchbox", { name: "Search settings" });
    // The status is on the page before the first query, so a screen reader announces its first words.
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/^$/);
    expect(box).not.toHaveAccessibleDescription();

    setValue("x");
    setCount(4);
    flush();
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(/^4 of 37 settings$/);
    expect(box).toHaveAccessibleDescription("4 of 37 settings");

    setValue("xy");
    setCount(1);
    flush();
    expect(status).toHaveTextContent(/^1 of 37 settings$/);

    setValue("");
    setCount(37);
    flush();
    expect(status).toHaveTextContent(/^$/);
    expect(box).not.toHaveAccessibleDescription();
  });

  it("highlight marks words and never renders markup", () => {
    const container = render(() => <Highlight text="<b>Review</b> timeout" words={["timeout"]} />);
    const marks = container.querySelectorAll("mark");
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent("timeout");
    expect(container.querySelector("b")).toBeNull();
    expect(container).toHaveTextContent("<b>Review</b> timeout");
  });

  it("highlight marks every word in any case, and punctuation literally", () => {
    const container = render(() => <Highlight text="Stop a review after (minutes). Reviews" words={["review", "(min", "zzz"]} />);
    flush();
    expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(["review", "(min", "Review"]);
    expect(container).toHaveTextContent("Stop a review after (minutes). Reviews");
    const plain = render(() => <Highlight text="No words" words={[]} />);
    expect(plain.querySelector("mark")).toBeNull();
    expect(plain).toHaveTextContent("No words");
  });
});

describe("SettingsSearchNotes", () => {
  it("says no setting matches, with the query as text, and Clear clears", async () => {
    const onClear = vi.fn();
    const container = render(() => <main><SettingsSearchNotes query="<b>poll</b>" count={0} hiddenEdits={0} onClear={onClear} /></main>);
    expect(container).toHaveTextContent("No settings match “<b>poll</b>”.");
    expect(container.querySelector("b")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });

  it("says how many changed settings the search hides, in one or many", () => {
    const one = render(() => <SettingsSearchNotes query="poll" count={3} hiddenEdits={1} onClear={vi.fn()} />);
    expect(one).toHaveTextContent(/^1 changed setting is hidden by the search\.$/);
    expect(one.querySelector("button")).toBeNull();
    const two = render(() => <SettingsSearchNotes query="poll" count={3} hiddenEdits={2} onClear={vi.fn()} />);
    expect(two).toHaveTextContent(/^2 changed settings are hidden by the search\.$/);
  });

  it("says both when nothing matches and edits are hidden", () => {
    const both = render(() => <SettingsSearchNotes query="zzz" count={0} hiddenEdits={3} onClear={vi.fn()} />);
    expect(both).toHaveTextContent("No settings match “zzz”.");
    expect(both).toHaveTextContent("3 changed settings are hidden by the search.");
  });

  it("says nothing with matches and no hidden edits, or with a blank query", () => {
    for (const [query, count] of [["poll", 3], ["", 0], ["   ", 0]] as const) {
      const container = render(() => <SettingsSearchNotes query={query} count={count} hiddenEdits={0} onClear={vi.fn()} />);
      expect([query, container.textContent, container.querySelector("button")]).toEqual([query, "", null]);
    }
  });
});
