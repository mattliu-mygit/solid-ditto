import { fireEvent, screen } from "@testing-library/dom";
import { flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Highlight, SettingsSearch } from "./SettingsSearchBox";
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

  it("the count shows only with a query", () => {
    render(() => (
      <>
        <SettingsSearch value="x" onInput={vi.fn()} count={4} total={37} />
        <SettingsSearch value="" onInput={vi.fn()} count={37} total={37} />
      </>
    ));
    const [withQuery, empty] = screen.getAllByRole("searchbox", { name: "Search settings" });
    expect(screen.getAllByText(/^\d+ of \d+ settings?$/)).toHaveLength(1);
    expect(screen.getByText("4 of 37 settings")).toBeInTheDocument();
    expect(withQuery).toHaveAccessibleDescription("4 of 37 settings");
    expect(empty).not.toHaveAccessibleDescription();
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
