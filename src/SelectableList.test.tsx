import { fireEvent, screen, within } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { SelectableList } from "./SelectableList";
import { axeViolations, render } from "./test/render";

interface Item {
  id: string;
  path: string;
  gib: number;
  verdict: "Can be deleted" | "Check first";
}
const ITEMS: Item[] = [
  { id: "target", path: "repos/widgets/target", gib: 150, verdict: "Can be deleted" },
  { id: "uv", path: ".cache/uv", gib: 20, verdict: "Can be deleted" },
  { id: "npm", path: ".npm/_cacache", gib: 4, verdict: "Can be deleted" },
  { id: "sessions", path: ".codex/sessions", gib: 6, verdict: "Check first" },
];

/** The list over a filter the test changes, with the selection kept here, as an app keeps it. */
function setup(initial: string[] = []) {
  const [selected, setSelected] = createSignal(new Set(initial));
  const [show, setShow] = createSignal<Item["verdict"]>("Can be deleted");
  const onAction = vi.fn();
  render(() => (
    <SelectableList
      label="Items to clean"
      items={ITEMS.filter((item) => item.verdict === show())}
      itemId={(item) => item.id}
      selected={selected()}
      onSelectedChange={setSelected}
      total={`${ITEMS.filter((item) => selected().has(item.id)).reduce((sum, item) => sum + item.gib, 0)} GiB`}
      actionLabel={`Clean ${selected().size} ${selected().size === 1 ? "item" : "items"}`}
      onAction={onAction}
    >
      {(item) => (
        <>
          <code>{item.path}</code> {item.gib} GiB
        </>
      )}
    </SelectableList>
  ));
  const box = (name: RegExp | string) => screen.getByRole("checkbox", { name });
  const click = (el: HTMLElement, init: MouseEventInit = {}) => {
    fireEvent.click(el, init);
    flush();
  };
  return { selected, setShow: (verdict: Item["verdict"]) => (setShow(verdict), flush()), onAction, box, click };
}

describe("SelectableList", () => {
  it("names each checkbox by its row, counts the selection with the caller's total, and runs the one action", async () => {
    const { selected, box, click, onAction } = setup();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/^0 selected$/);
    const action = screen.getByRole("button", { name: "Clean 0 items" });
    expect(action).toBeDisabled();
    click(box("repos/widgets/target 150 GiB"));
    click(box(".cache/uv 20 GiB"));
    expect([...selected()]).toEqual(["target", "uv"]);
    expect(status).toHaveTextContent(/^2 selected · 170 GiB$/);
    expect(box(".cache/uv 20 GiB")).toBeChecked();
    expect(box(".cache/uv 20 GiB").closest("li")).toHaveAttribute("data-key", "uv");
    click(screen.getByRole("button", { name: "Clean 2 items" }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(within(screen.getByRole("list", { name: "Items to clean" })).getAllByRole("listitem")).toHaveLength(3);
    expect(await axeViolations()).toEqual([]);
  });

  it("keeps rows a filter hides selected, and says how many aren't shown", () => {
    const { selected, box, click, setShow } = setup(["target"]);
    setShow("Check first");
    click(box(".codex/sessions 6 GiB"));
    expect([...selected()].sort()).toEqual(["sessions", "target"]);
    expect(screen.getByRole("status")).toHaveTextContent(/^2 selected · 156 GiB · 1 not shown$/);
    setShow("Can be deleted");
    expect(box("repos/widgets/target 150 GiB")).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent(/^2 selected · 156 GiB · 1 not shown$/);
  });

  it("checks the header when every shown row is selected, half-checks it for some, and toggles only the shown rows", () => {
    const { selected, box, click, setShow } = setup(["sessions"]);
    const all = box("Select all shown");
    expect(all).not.toBeChecked();
    expect((all as HTMLInputElement).indeterminate).toBe(false);
    click(box(".cache/uv 20 GiB"));
    expect((all as HTMLInputElement).indeterminate).toBe(true);
    click(all);
    expect([...selected()].sort()).toEqual(["npm", "sessions", "target", "uv"]);
    expect(all).toBeChecked();
    expect((all as HTMLInputElement).indeterminate).toBe(false);
    // Clearing the shown rows leaves the hidden one selected.
    click(all);
    expect([...selected()]).toEqual(["sessions"]);
    setShow("Check first");
    expect(all).toBeChecked();
  });

  it("sets every row from the last one toggled to a Shift-clicked one, on or off", () => {
    const { selected, box, click } = setup();
    click(box(/^repos/));
    click(box(/^\.npm/), { shiftKey: true });
    expect([...selected()].sort()).toEqual(["npm", "target", "uv"]);
    click(box(/^\.cache/));
    click(box(/^repos/), { shiftKey: true });
    expect([...selected()]).toEqual(["npm"]);
  });

  it("keeps each row, and what its content holds, when the items come back as new objects with the same ids", () => {
    const [items, setItems] = createSignal<Item[]>(ITEMS.slice(0, 2));
    render(() => (
      <SelectableList label="Items" items={items()} itemId={(item) => item.id} rowLabel={(item) => item.path} selected={new Set<string>()} onSelectedChange={() => {}} actionLabel="Clean" onAction={() => {}}>
        {(item) => (
          <>
            <input aria-label={`Note on ${item.path}`} /> <span>{item.gib} GiB</span>
          </>
        )}
      </SelectableList>
    ));
    const note = screen.getByRole("textbox", { name: "Note on .cache/uv" }) as HTMLInputElement;
    note.focus();
    fireEvent.input(note, { target: { value: "keep for now" } });
    // A page reads its data again: equal items, new objects, one size changed.
    setItems(items().map((item) => ({ ...item, gib: item.id === "uv" ? 21 : item.gib })));
    flush();
    const after = screen.getByRole("textbox", { name: "Note on .cache/uv" });
    expect(after).toBe(note);
    expect(after).toHaveValue("keep for now");
    expect(after).toHaveFocus();
    // The kept row still shows the new object's values.
    expect(note.closest("li")).toHaveTextContent("21 GiB");
  });

  it("says so when no rows are shown, with the header checkbox off", () => {
    render(() => <SelectableList label="Items" items={[] as Item[]} itemId={(item) => item.id} selected={new Set(["x"])} onSelectedChange={() => {}} actionLabel="Clean" onAction={() => {}}>{(item) => item.path}</SelectableList>);
    expect(screen.getByText("Nothing to show.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select all shown" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(/^1 selected · 1 not shown$/);
    expect(screen.getByRole("button", { name: "Clean" })).toBeEnabled();
  });
});
