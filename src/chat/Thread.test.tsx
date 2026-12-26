import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush, For } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { axeViolations, render } from "../test/render";
import { Thread, type ThreadHandle } from "./Thread";
import { Message } from "./Message";
import { CopyButton } from "../CopyButton";

/** Gives the scroller a fake size, since jsdom lays nothing out. */
function size(box: HTMLElement, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(box, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(box, "clientHeight", { configurable: true, value: clientHeight });
}

describe("Thread", () => {
  it("is a labeled, focusable log by default and a region when not live", async () => {
    render(() => (
      <>
        <Thread label="Conversation">
          <p>Hello</p>
        </Thread>
        <Thread label="History" live={false}>
          <p>Old</p>
        </Thread>
      </>
    ));
    expect(screen.getByRole("log", { name: "Conversation" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("region", { name: "History" })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it("stops following when the reader scrolls up and shows Jump to latest, which returns to the end", () => {
    const changes: boolean[] = [];
    render(() => (
      <Thread label="Conversation" onFollowingChange={(on) => changes.push(on)}>
        <p>Hello</p>
      </Thread>
    ));
    const box = screen.getByRole("log");
    size(box, 500, 100);
    box.scrollTop = 400;
    fireEvent.scroll(box);
    flush();
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
    box.scrollTop = 300;
    fireEvent.scroll(box);
    flush();
    expect(changes).toEqual([false]);
    fireEvent.click(screen.getByRole("button", { name: "Jump to latest" }));
    flush();
    expect(box.scrollTop).toBe(500);
    expect(document.activeElement).toBe(box);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
    expect(changes).toEqual([false, true]);
  });

  it("keeps following when the content grows under a scroll that didn't move up", () => {
    render(() => <Thread label="Conversation"><p>Hi</p></Thread>);
    const box = screen.getByRole("log");
    size(box, 500, 100);
    box.scrollTop = 400;
    fireEvent.scroll(box);
    size(box, 800, 100);
    box.scrollTop = 450;
    fireEvent.scroll(box);
    flush();
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
  });

  it("follows again when the reader reaches the end, and a larger window that clamps the position counts as the end", () => {
    render(() => <Thread label="Conversation" jumpLabel="Back to the end"><p>Hi</p></Thread>);
    const box = screen.getByRole("log");
    size(box, 500, 100);
    box.scrollTop = 400;
    fireEvent.scroll(box);
    box.scrollTop = 200;
    fireEvent.scroll(box);
    flush();
    expect(screen.getByRole("button", { name: "Back to the end" })).toBeInTheDocument();
    size(box, 500, 300);
    box.scrollTop = 199;
    fireEvent.scroll(box);
    flush();
    expect(screen.queryByRole("button", { name: "Back to the end" })).toBeNull();
  });

  it("gives the app a handle that scrolls without counting as the reader scrolling up", () => {
    let thread!: ThreadHandle;
    render(() => <Thread label="Conversation" autoFollow={false} initialFollowing={false} ref={(t) => (thread = t)}><p>Hi</p></Thread>);
    const box = screen.getByRole("log");
    size(box, 1000, 100);
    expect(thread.following()).toBe(false);
    expect(screen.getByRole("button", { name: "Jump to latest" })).toBeInTheDocument();
    thread.scrollTo(300);
    fireEvent.scroll(box);
    expect(box.scrollTop).toBe(300);
    thread.scrollToEnd();
    flush();
    expect(thread.following()).toBe(true);
    expect(box.scrollTop).toBe(1000);
    expect(thread.element).toBe(box);
  });

  it("keeps the end in view when the content grows while following, and not after the reader scrolled up", () => {
    const observers: ResizeObserverCallback[] = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    });
    const [rows, setRows] = createSignal(["one"]);
    render(() => <Thread label="Conversation"><For each={rows()}>{(row) => <p>{row}</p>}</For></Thread>);
    const box = screen.getByRole("log");
    size(box, 800, 100);
    setRows(["one", "two"]);
    flush();
    observers.forEach((callback) => callback([], {} as ResizeObserver));
    expect(box.scrollTop).toBe(800);
    box.scrollTop = 100;
    fireEvent.scroll(box);
    size(box, 900, 100);
    observers.forEach((callback) => callback([], {} as ResizeObserver));
    expect(box.scrollTop).toBe(100);
    vi.unstubAllGlobals();
  });

  it("with roveHeaderActions, makes the messages' header actions one Tab stop that ↑ ↓ Home End move along", () => {
    const [count, setCount] = createSignal(3);
    render(() => (
      <Thread label="Conversation" roveHeaderActions>
        <For each={Array.from({ length: count() }, (_, index) => index + 1)}>
          {(n) => (
            <Message role="assistant" headerActions={<CopyButton content={`reply ${n}`} label={`Copy reply ${n}`} iconOnly />}>
              <p>Reply {n}</p>
              <CopyButton content="code" label="Copy code" />
            </Message>
          )}
        </For>
      </Thread>
    ));
    const copy = (n: number) => screen.getByRole("button", { name: `Copy reply ${n}` });
    const stops = () => [1, 2, 3].filter((n) => n <= count() && copy(n).tabIndex === 0);
    // The newest message's is the stop; a code block's Copy keeps its own.
    expect(stops()).toEqual([3]);
    expect(screen.getAllByRole("button", { name: "Copy code" }).every((button) => button.tabIndex === 0)).toBe(true);
    copy(3).focus();
    fireEvent.keyDown(copy(3), { key: "ArrowUp" });
    expect(copy(2)).toHaveFocus();
    expect(stops()).toEqual([2]);
    fireEvent.keyDown(copy(2), { key: "Home" });
    expect(copy(1)).toHaveFocus();
    fireEvent.keyDown(copy(1), { key: "End" });
    expect(copy(3)).toHaveFocus();
    fireEvent.keyDown(copy(3), { key: "ArrowDown" });
    expect(copy(3)).toHaveFocus();
    // A message that arrives takes no stop while the reader's is still there.
    fireEvent.keyDown(copy(3), { key: "ArrowUp" });
    setCount(4);
    flush();
    return new Promise<void>((done) =>
      setTimeout(() => {
        expect(screen.getByRole("button", { name: "Copy reply 4" }).tabIndex).toBe(-1);
        expect(copy(2).tabIndex).toBe(0);
        done();
      }, 0),
    );
  });
});
