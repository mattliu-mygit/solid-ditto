import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNarrowFold } from "./narrowFold";
import { render } from "./test/render";

/** The stand-in ResizeObserver's callbacks, by element observed. */
const observed = new Map<Element, (entries: { contentRect: { width: number } }[]) => void>();

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: (entries: { contentRect: { width: number } }[]) => void) {}
      observe(element: Element) {
        observed.set(element, this.callback);
      }
      unobserve(element: Element) {
        observed.delete(element);
      }
      disconnect() {
        observed.clear();
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  observed.clear();
});

/** The element resizes to `width` pixels; the root font is jsdom's 16 pixels. */
const resize = (element: Element, width: number) => {
  observed.get(element)?.([{ contentRect: { width } }]);
  flush();
};

describe("createNarrowFold", () => {
  it("folds the column below minRem, keeps an unfolded column open while narrow, and forgets it once wide", () => {
    let fit!: ReturnType<typeof createNarrowFold>;
    let view!: HTMLDivElement;
    render(() => {
      fit = createNarrowFold(40);
      return <div ref={(element: HTMLDivElement) => fit.observe((view = element))} />;
    });
    resize(view, 800);
    expect([fit.narrow(), fit.folded(), fit.opened()]).toEqual([false, false, false]);
    // Unfolding does nothing while wide, where the column shows anyway.
    fit.open();
    resize(view, 600);
    expect([fit.narrow(), fit.folded(), fit.opened()]).toEqual([true, true, false]);
    fit.open();
    flush();
    expect([fit.folded(), fit.opened()]).toEqual([false, true]);
    // A hidden view measures 0 and keeps its fold.
    resize(view, 0);
    expect([fit.narrow(), fit.opened()]).toEqual([true, true]);
    fit.close();
    flush();
    expect(fit.folded()).toBe(true);
    fit.open();
    resize(view, 700);
    resize(view, 600);
    expect(fit.opened()).toBe(false);
  });

  it("observes the element its ref gives last, and stops observing the one before", () => {
    let fit!: ReturnType<typeof createNarrowFold>;
    const [first, second] = [document.createElement("div"), document.createElement("div")];
    render(() => {
      fit = createNarrowFold(40);
      fit.observe(first);
      return null;
    });
    expect(observed.has(first)).toBe(true);
    fit.observe(second);
    expect([observed.has(first), observed.has(second)]).toEqual([false, true]);
    resize(second, 300);
    expect(fit.narrow()).toBe(true);
  });
});
