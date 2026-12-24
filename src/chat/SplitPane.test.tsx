import { fireEvent, screen } from "@testing-library/dom";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SplitPane, type SplitPaneProps } from "./SplitPane";
import { axeViolations, render } from "../test/render";

/** The split's width, which the stand-in ResizeObserver reports through clientWidth. */
let width = 1000;
const observers = new Set<() => void>();
const clientWidth = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;

beforeEach(() => {
  width = 1000;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: () => void) {}
      observe() {
        observers.add(this.callback);
      }
      unobserve() {}
      disconnect() {
        observers.delete(this.callback);
      }
    },
  );
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => width });
});

afterEach(() => {
  vi.unstubAllGlobals();
  observers.clear();
  Object.defineProperty(Element.prototype, "clientWidth", clientWidth);
});

/** Fires an event and applies the update it causes, as the browser does before the next event. */
const act = <A extends unknown[]>(fire: (...args: A) => unknown, ...args: A) => {
  fire(...args);
  flush();
};

/** The container resizes to `next` pixels. */
const resizeTo = (next: number) => {
  width = next;
  for (const callback of observers) callback();
  flush();
};

/** Whether jsdom's localStorage reaches a test depends on the Node version, so a test that needs one stubs it. */
const withStorage = () => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  });
  return saved;
};

// At 1000 pixels wide, the pane is 280 to 680 pixels: the main content keeps 320.
function setup(more: Partial<SplitPaneProps> = {}) {
  const onResize = vi.fn();
  const container = render(() => (
    <SplitPane side="end" label="Resize the chat" onResize={onResize} pane={<p>Chat</p>} {...more}>
      <p>Page</p>
    </SplitPane>
  ));
  const split = container.querySelector<HTMLElement>(".sc-split")!;
  const border = () => screen.getByRole("separator", { name: "Resize the chat" });
  const size = () => Number(border().getAttribute("aria-valuenow"));
  return { onResize, split, border, size };
}

describe("SplitPane", () => {
  it("draws the pane at its default width, with the border's bounds", () => {
    const { split, border } = setup();
    expect(border()).toHaveAttribute("aria-orientation", "vertical");
    expect(border()).toHaveAttribute("aria-valuenow", "400");
    expect(border()).toHaveAttribute("aria-valuemin", "280");
    expect(border()).toHaveAttribute("aria-valuemax", "680");
    expect(border()).toHaveAttribute("aria-valuetext", "400 pixels wide");
    expect(document.getElementById(border().getAttribute("aria-controls")!)).toHaveTextContent("Chat");
    expect(split.style.getPropertyValue("--sc-split-size")).toBe("400px");
    expect([...split.children].map((child) => child.className)).toEqual(["sc-split-main", "sc-split-handle", "sc-split-pane"]);
  });

  it("resizes the pane as the border is dragged, within its bounds", () => {
    const { onResize, split, border, size } = setup();
    act(fireEvent.pointerDown, border(), { button: 0, clientX: 600, pointerId: 1 });
    expect(split).toHaveAttribute("data-dragging");
    // Left by 100 pixels widens a pane at the end.
    act(fireEvent.pointerMove, border(), { clientX: 500, pointerId: 1 });
    expect(size()).toBe(500);
    expect(split.style.getPropertyValue("--sc-split-size")).toBe("500px");
    expect(onResize).toHaveBeenLastCalledWith(500);
    act(fireEvent.pointerMove, border(), { clientX: 0, pointerId: 1 });
    expect(size()).toBe(680);
    act(fireEvent.pointerMove, border(), { clientX: 1000, pointerId: 1 });
    expect(size()).toBe(280);
    act(fireEvent.pointerUp, border(), { pointerId: 1 });
    expect(split).not.toHaveAttribute("data-dragging");
    act(fireEvent.pointerMove, border(), { clientX: 500, pointerId: 1 });
    expect(size()).toBe(280);
  });

  it("widens a pane at the start when the border is dragged right", () => {
    const { split, border, size } = setup({ side: "start" });
    expect([...split.children].map((child) => child.className)).toEqual(["sc-split-pane", "sc-split-handle", "sc-split-main"]);
    act(fireEvent.pointerDown, border(), { button: 0, clientX: 400, pointerId: 1 });
    act(fireEvent.pointerMove, border(), { clientX: 450, pointerId: 1 });
    expect(size()).toBe(450);
  });

  it("moves the border 16 pixels with Left and Right, and to the bounds with Home and End", () => {
    const { onResize, border, size } = setup();
    act(fireEvent.keyDown, border(), { key: "ArrowLeft" });
    expect(size()).toBe(416);
    act(fireEvent.keyDown, border(), { key: "ArrowRight" });
    act(fireEvent.keyDown, border(), { key: "ArrowRight" });
    expect(size()).toBe(384);
    act(fireEvent.keyDown, border(), { key: "Home" });
    expect(size()).toBe(280);
    act(fireEvent.keyDown, border(), { key: "End" });
    expect(size()).toBe(680);
    expect(onResize.mock.calls.map(([value]) => value)).toEqual([416, 400, 384, 280, 680]);
  });

  it("puts back the default width on a double-click", () => {
    const saved = withStorage();
    const { onResize, border, size } = setup({ storageKey: "chat-width" });
    act(fireEvent.keyDown, border(), { key: "End" });
    expect(saved.get("chat-width")).toBe("680");
    act(fireEvent.dblClick, border());
    expect(size()).toBe(400);
    expect(onResize).toHaveBeenLastCalledWith(400);
    expect(saved.has("chat-width")).toBe(false);
  });

  it("remembers the width under storageKey, and keeps it while storage throws", () => {
    const saved = withStorage();
    const first = setup({ storageKey: "chat-width" });
    act(fireEvent.keyDown, first.border(), { key: "ArrowLeft" });
    expect(saved.get("chat-width")).toBe("416");
    first.split.parentElement!.remove();
    expect(setup({ storageKey: "chat-width" }).size()).toBe(416);
    document.body.replaceChildren();
    // As in a sandboxed iframe, where reading localStorage throws.
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });
    const sandboxed = setup({ storageKey: "chat-width" });
    expect(sandboxed.size()).toBe(400);
    act(fireEvent.keyDown, sandboxed.border(), { key: "ArrowLeft" });
    expect(sandboxed.size()).toBe(416);
  });

  it("stacks with no border below stackBelow, and gives the pane back its width when wide again", () => {
    const { split, border, size } = setup({ stackBelow: 640 });
    act(fireEvent.keyDown, border(), { key: "End" });
    resizeTo(600);
    expect(split).toHaveAttribute("data-stacked");
    expect(screen.queryByRole("separator")).toBeNull();
    // Wide enough again, though not for 680: the main content keeps its 320.
    resizeTo(900);
    expect(split).not.toHaveAttribute("data-stacked");
    expect(size()).toBe(580);
    resizeTo(1200);
    expect(size()).toBe(680);
  });

  it("keeps the pane and its border in view, as tall as the scrolling view, until it stacks", () => {
    const { split, border } = setup();
    const pane = split.querySelector<HTMLElement>(".sc-split-pane")!;
    for (const stuck of [pane, border()]) {
      expect(stuck.style.position).toBe("sticky");
      expect(stuck.style.top).toBe("var(--sc-split-sticky-top, 0px)");
      expect(stuck.style.height).toBe("calc(var(--sc-split-sticky-height, 100dvh) - var(--sc-split-sticky-top, 0px))");
    }
    // The pane scrolls inside itself, so the chat's composer stays at its bottom.
    expect(pane.style.overflowY).toBe("auto");
    resizeTo(600);
    expect(split).toHaveAttribute("data-stacked");
    expect(pane.style.position).toBe("");
    expect(pane.style.height).toBe("");
  });

  it("doesn't stick with sticky false", () => {
    const { split, border } = setup({ sticky: false });
    expect(split.querySelector<HTMLElement>(".sc-split-pane")!.style.position).toBe("");
    expect(border().style.position).toBe("");
  });

  it("passes axe, side by side and stacked", async () => {
    const { split } = setup();
    expect(await axeViolations()).toEqual([]);
    resizeTo(500);
    expect(split).toHaveAttribute("data-stacked");
    expect(await axeViolations()).toEqual([]);
  });
});
