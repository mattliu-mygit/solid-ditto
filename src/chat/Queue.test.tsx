import { fireEvent, screen, within } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Queue, type QueueItem } from "./Queue";
import { axeViolations, render } from "../test/render";

function setup(paused?: { reason?: string }) {
  const [items, setItems] = createSignal<QueueItem[]>([
    { id: 1, text: "Why does the TTL default to 18?" },
    { id: 2, text: "Does anything read it before init?" },
  ]);
  const [editing, setEditing] = createSignal<QueueItem["id"] | null>(null);
  const calls = { sendNow: vi.fn(), remove: vi.fn(), resume: vi.fn(), clear: vi.fn(), save: vi.fn() };
  render(() => (
    <Queue
      items={items()}
      paused={paused}
      onSendNow={calls.sendNow}
      onRemove={calls.remove}
      onResume={calls.resume}
      onClear={calls.clear}
      editing={editing()}
      onEdit={setEditing}
      onSaveEdit={(id, text) => {
        calls.save(id, text);
        setItems((all) => all.map((item) => (item.id === id ? { ...item, text } : item)));
        setEditing(null);
      }}
      onCancelEdit={() => setEditing(null)}
    />
  ));
  return { calls, setItems, editing };
}

describe("Queue", () => {
  it("lists the queued messages under a count, each opening whole on click", async () => {
    setup();
    const section = screen.getByRole("region", { name: "Queued messages" });
    expect(within(section).getByText("Queued · 2")).toBeInTheDocument();
    const row = screen.getByRole("button", { name: "Why does the TTL default to 18?" });
    expect(row).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(row);
    flush();
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(await axeViolations()).toEqual([]);
  });

  it("calls Send now and Remove with the row's id", () => {
    const { calls } = setup();
    const second = screen.getAllByRole("listitem")[1];
    fireEvent.click(within(second).getByRole("button", { name: "Send now" }));
    fireEvent.click(within(second).getByRole("button", { name: "Remove" }));
    expect(calls.sendNow).toHaveBeenCalledWith(2);
    expect(calls.remove).toHaveBeenCalledWith(2);
  });

  it("edits a row in place: ⌘↵ saves the trimmed text, and the editor took the focus at the end", async () => {
    const { calls } = setup();
    fireEvent.click(within(screen.getAllByRole("listitem")[0]).getByRole("button", { name: "Edit" }));
    flush();
    const editor = screen.getByRole("textbox", { name: "Queued message" }) as HTMLTextAreaElement;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(editor);
    expect(editor.selectionStart).toBe(editor.value.length);
    fireEvent.input(editor, { target: { value: "  Why 18 and not 20?  " } });
    flush();
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    flush();
    expect(calls.save).toHaveBeenCalledWith(1, "Why 18 and not 20?");
    expect(screen.getByRole("button", { name: "Why 18 and not 20?" })).toBeInTheDocument();
  });

  it("cancels an edit with Esc and marks the key handled, so a panel's Esc leaves the running answer alone", () => {
    setup();
    fireEvent.click(within(screen.getAllByRole("listitem")[1]).getByRole("button", { name: "Edit" }));
    flush();
    const editor = screen.getByRole("textbox", { name: "Queued message" });
    fireEvent.input(editor, { target: { value: "changed" } });
    expect(fireEvent.keyDown(editor, { key: "Escape" })).toBe(false);
    flush();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Does anything read it before init?" })).toBeInTheDocument();
  });

  it("keeps an emptied editor open on ⌘↵ instead of saving nothing", () => {
    const { calls } = setup();
    fireEvent.click(within(screen.getAllByRole("listitem")[0]).getByRole("button", { name: "Edit" }));
    flush();
    const editor = screen.getByRole("textbox", { name: "Queued message" });
    fireEvent.input(editor, { target: { value: "   " } });
    flush();
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    flush();
    expect(calls.save).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Queued message" })).toBe(editor);
  });

  it("leaves Esc and ⌘↵ to an IME while it composes", () => {
    const { calls } = setup();
    fireEvent.click(within(screen.getAllByRole("listitem")[0]).getByRole("button", { name: "Edit" }));
    flush();
    const editor = screen.getByRole("textbox", { name: "Queued message" });
    fireEvent.input(editor, { target: { value: "にほん" } });
    expect(fireEvent.keyDown(editor, { key: "Escape", isComposing: true })).toBe(true);
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true, keyCode: 229 });
    flush();
    expect(calls.save).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Queued message" })).toBe(editor);
  });

  it("keeps an open editor and its text when the app hands a new copy of the queue", () => {
    const { setItems } = setup();
    fireEvent.click(within(screen.getAllByRole("listitem")[0]).getByRole("button", { name: "Edit" }));
    flush();
    const editor = screen.getByRole("textbox", { name: "Queued message" }) as HTMLTextAreaElement;
    fireEvent.input(editor, { target: { value: "half typed" } });
    flush();
    setItems((all) => all.map((item) => ({ ...item })));
    flush();
    expect(screen.getByRole("textbox", { name: "Queued message" })).toBe(editor);
    expect(editor.value).toBe("half typed");
  });

  it("says why a paused queue waits, with Resume and Clear", () => {
    const { calls } = setup({ reason: "whooper ask refused: the review is locked" });
    expect(screen.getByText("Queue paused:")).toHaveClass("sc-danger");
    expect(screen.getByText(/the review is locked/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(calls.resume).toHaveBeenCalled();
    expect(calls.clear).toHaveBeenCalled();
  });

  it("says a failure paused it when there is no reason", () => {
    setup({});
    expect(screen.getByText(/Queue paused after a failure/)).toBeInTheDocument();
  });
});
