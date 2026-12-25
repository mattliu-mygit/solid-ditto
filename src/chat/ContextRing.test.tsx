import { fireEvent, screen, waitFor, within } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import type { ContextTokens } from "./agentChat.gen";
import { ContextRing, type ContextRingProps } from "./ContextRing";
import * as chat from "./index";
import { axeViolations, render } from "../test/render";

/** A context whose turns said no usage yet, with fields given. */
const context = (fields: Pick<ContextTokens, "used" | "window" | "compacts_at"> & Partial<ContextTokens>): ContextTokens => ({
  last_turn: null,
  turns_total: { input: 0, cache_read: 0, cache_write: 0, output: 0 },
  ...fields,
});

function setup(initial: ContextTokens | null, more: Partial<ContextRingProps> = {}) {
  const [context, setContext] = createSignal(initial);
  const [budget, setBudget] = createSignal<number | undefined>(more.budget);
  const onBudget = vi.fn((size: number | undefined) => setBudget(size));
  render(() => <ContextRing context={context()} {...more} budget={budget()} onBudget={more.budgets ? onBudget : undefined} />);
  const ring = () => document.querySelector<HTMLElement>(".sc-context-ring");
  const filled = () => ring()?.querySelector(".sc-context-ring-fill")?.getAttribute("stroke-dasharray");
  const set = (next: ContextTokens | null) => {
    setContext(next);
    flush();
  };
  const open = async () => {
    fireEvent.click(ring()!);
    return screen.findByRole("dialog", { name: "Context" });
  };
  return { ring, filled, set, open, onBudget };
}

/** The key under the bar, each part's words and tokens. */
const legend = () => [...document.querySelectorAll<HTMLElement>(".sc-context-legend li")].map((entry) => entry.textContent?.replace(/\s+/g, " ").trim());

const bar = () => [...document.querySelectorAll<HTMLElement>(".sc-context-bar > span")].map((part) => part.style.inlineSize);

describe("ContextRing", () => {
  it("says how far the context is from its compaction, in its button's name and tooltip", async () => {
    const { ring, filled } = setup(context({ used: 312_000, window: 1_000_000, compacts_at: 500_000 }));
    expect(screen.getByRole("button", { name: "Context: 312k of 500k tokens before it compacts" })).toHaveAttribute("title", "312k of 500k tokens before it compacts");
    expect(ring()).toHaveAttribute("aria-haspopup", "dialog");
    expect(filled()).toBe("62.4 100");
    expect(ring()).not.toHaveAttribute("data-level");
    expect(await axeViolations()).toEqual([]);
  });

  it("draws a gauge, a wedge filling clockwise from 12 o'clock inside a circle, rather than an arc that reads as a spinner", () => {
    const { ring } = setup(context({ used: 46_000, window: 1_000_000, compacts_at: 500_000 }));
    const outline = ring()!.querySelector("circle.sc-context-ring-track")!;
    const wedge = ring()!.querySelector("circle.sc-context-ring-fill")!;
    expect(Number(outline.getAttribute("r"))).toBeGreaterThan(2 * Number(wedge.getAttribute("r")));
    // A stroke as wide as its circle's diameter fills from the center out: its dash is a wedge.
    expect(Number(wedge.getAttribute("stroke-width"))).toBe(2 * Number(wedge.getAttribute("r")));
  });

  it("measures against the window when the session set no budget", () => {
    const { filled } = setup(context({ used: 312_000, window: 1_000_000, compacts_at: null }));
    expect(screen.getByRole("button", { name: "Context: 312k of 1M tokens" })).toBeInTheDocument();
    expect(filled()).toBe("31.2 100");
  });

  it("turns to the text color from 70% and the warning color from 90%, full past the limit", () => {
    const { ring, filled, set } = setup(context({ used: 349_000, window: null, compacts_at: 500_000 }));
    expect(ring()).not.toHaveAttribute("data-level");
    set(context({ used: 350_000, window: null, compacts_at: 500_000 }));
    expect(ring()).toHaveAttribute("data-level", "noticed");
    set(context({ used: 450_000, window: null, compacts_at: 500_000 }));
    expect(ring()).toHaveAttribute("data-level", "warning");
    set(context({ used: 600_000, window: null, compacts_at: 500_000 }));
    expect(filled()).toBe("100 100");
  });

  it("without budgets, hides while context is null: empty right after a compaction or with no limit known", () => {
    const { ring, filled, set } = setup(null);
    expect(ring()).toBeNull();
    set(context({ used: 0, window: 1_000_000, compacts_at: 500_000 }));
    expect(filled()).toBe("0 100");
    set(context({ used: 12_000, window: null, compacts_at: null }));
    expect(screen.getByRole("button", { name: "Context: 12k tokens" })).toBeInTheDocument();
    expect(filled()).toBe("0 100");
  });

  it("opens a popover with the context in words, a bar of used, left before it compacts, and the rest of the window, and the turns' tokens", async () => {
    const { open, ring } = setup(context({
      used: 312_000,
      window: 1_000_000,
      compacts_at: 500_000,
      last_turn: { input: 18_000, cache_read: 290_000, cache_write: 4_000, output: 2_000 },
      turns_total: { input: 90_000, cache_read: 1_200_000, cache_write: 20_000, output: 15_000 },
    }));
    const popover = await open();
    expect(ring()).toHaveAttribute("aria-expanded", "true");
    expect([...popover.querySelectorAll("p")].map((line) => line.textContent)).toEqual([
      "312k of 500k before it compacts · window 1M",
      "Last turn: 290k read from cache · 18k new · 4k written to cache · 2k output",
      "This chat: 1.2M read from cache · 90k new · 20k written to cache · 15k output",
    ]);
    expect(bar()).toEqual(["31.2%", "18.8%", "50%"]);
    expect(legend()).toEqual(["Used 312k", "Left before it compacts 188k", "Rest of the window 500k"]);
    expect(within(popover).queryByRole("group", { name: "Compacts at" })).toBeNull();
    expect(await axeViolations()).toEqual([]);
    fireEvent.keyDown(popover, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says what is known without a budget or a window", async () => {
    const turn = { input: 1_000, cache_read: 0, cache_write: 0, output: 500 };
    const first = setup(context({ used: 312_000, window: 1_000_000, compacts_at: null, last_turn: turn, turns_total: turn }));
    const popover = await first.open();
    expect([...popover.querySelectorAll("p")].map((line) => line.textContent)).toEqual([
      "312k of the 1M window",
      "Last turn: 0 read from cache · 1k new · 0 written to cache · 500 output",
      "This chat: 0 read from cache · 1k new · 0 written to cache · 500 output",
    ]);
    expect(bar()).toEqual(["31.2%", "68.8%", "0%"]);
    expect(legend()).toEqual(["Used 312k", "Left in the window 688k"]);
    // No turn has said its usage: turns_total is all zeros, and neither line shows.
    first.set(context({ used: 312_000, window: null, compacts_at: null }));
    expect([...popover.querySelectorAll("p")].map((line) => line.textContent)).toEqual(["312k used"]);
    expect(legend()).toEqual([]);
  });

  it("offers the sizes it compacts at with budgets and onBudget, Default first and the chosen one checked", async () => {
    const { open, onBudget } = setup(context({ used: 100_000, window: 1_000_000, compacts_at: 250_000 }), { budgets: [200_000, 500_000], budget: 250_000 });
    const popover = await open();
    const sizes = within(within(popover).getByRole("group", { name: "Compacts at" }));
    expect(sizes.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Default", "200k", "250k", "500k"]);
    expect(sizes.getByRole("radio", { name: "250k" })).toBeChecked();
    fireEvent.click(sizes.getByRole("radio", { name: "500k" }));
    expect(onBudget).toHaveBeenLastCalledWith(500_000);
    flush();
    expect(sizes.getByRole("radio", { name: "500k" })).toBeChecked();
    fireEvent.click(sizes.getByRole("radio", { name: "Default" }));
    expect(onBudget).toHaveBeenLastCalledWith(undefined);
    expect(await axeViolations()).toEqual([]);
  });

  it("before any turn reports, with budgets and onBudget, draws an empty ring whose popover offers Compacts at", async () => {
    const { ring, filled, open, onBudget, set } = setup(null, { budgets: [200_000, 500_000], defaultBudget: 500_000 });
    expect(screen.getByRole("button", { name: "Context: no turn has reported yet" })).toHaveAttribute("title", "No turn has reported its context yet");
    expect(filled()).toBe("0 100");
    expect(ring()).not.toHaveAttribute("data-level");
    const popover = await open();
    expect([...popover.querySelectorAll("p")].map((line) => line.textContent)).toEqual(["No turn has reported its context yet."]);
    expect(popover.querySelector(".sc-context-bar")).toBeNull();
    expect(legend()).toEqual([]);
    const sizes = within(within(popover).getByRole("group", { name: "Compacts at" }));
    expect(sizes.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Default (500k)", "200k", "500k"]);
    expect(sizes.getByRole("radio", { name: "Default (500k)" })).toBeChecked();
    fireEvent.click(sizes.getByRole("radio", { name: "200k" }));
    expect(onBudget).toHaveBeenLastCalledWith(200_000);
    expect(await axeViolations()).toEqual([]);
    // The first turn's usage fills the same ring, the popover still open.
    set(context({ used: 46_000, window: 1_000_000, compacts_at: 200_000 }));
    expect(screen.getByRole("button", { name: "Context: 46k of 200k tokens before it compacts" })).toBe(ring());
    expect(filled()).toBe("23 100");
    expect([...popover.querySelectorAll("p")].map((line) => line.textContent)).toEqual(["46k of 200k before it compacts · window 1M"]);
  });

  it("names Default's size when defaultBudget says it", async () => {
    const { open, onBudget } = setup(context({ used: 100_000, window: 1_000_000, compacts_at: 200_000 }), { budgets: [200_000, 500_000], budget: 200_000, defaultBudget: 500_000 });
    const sizes = within(within(await open()).getByRole("group", { name: "Compacts at" }));
    expect(sizes.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Default (500k)", "200k", "500k"]);
    fireEvent.click(sizes.getByRole("radio", { name: "Default (500k)" }));
    expect(onBudget).toHaveBeenLastCalledWith(undefined);
  });
});

describe("ContextRing from solid-ditto/chat, in a page's own Composer", () => {
  /** A page on Composer, as Prompting Time's: the ring in toolbarEnd before the compact picker, here a button. */
  function page(initial: ContextTokens | null) {
    const [context, setContext] = createSignal(initial);
    const onBudget = vi.fn();
    render(() => (
      <chat.Composer
        value=""
        onInput={() => {}}
        onSubmit={() => {}}
        label="Message"
        toolbarEnd={
          <>
            <chat.ContextRing context={context()} budgets={[200_000, 500_000]} onBudget={onBudget} />
            <button type="button">Agent</button>
          </>
        }
      />
    ));
    return { onBudget, setContext };
  }

  it("draws the ring before the picker, and its popover's Compacts at calls onBudget", async () => {
    const { onBudget } = page(context({ used: 312_000, window: 1_000_000, compacts_at: null }));
    const end = document.querySelector<HTMLElement>(".sc-composer-toolbar-end")!;
    expect(within(end).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["Context: 312k of 1M tokens", "Agent"]);
    fireEvent.click(within(end).getByRole("button", { name: "Context: 312k of 1M tokens" }));
    const popover = await screen.findByRole("dialog", { name: "Context" });
    const sizes = within(within(popover).getByRole("group", { name: "Compacts at" }));
    fireEvent.click(sizes.getByRole("radio", { name: "500k" }));
    expect(onBudget).toHaveBeenLastCalledWith(500_000);
    fireEvent.click(sizes.getByRole("radio", { name: "Default" }));
    expect(onBudget).toHaveBeenLastCalledWith(undefined);
  });

  it("draws an empty ring while the context is null, its Compacts at already there", () => {
    const { setContext } = page(null);
    const end = document.querySelector<HTMLElement>(".sc-composer-toolbar-end")!;
    expect(within(end).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["Context: no turn has reported yet", "Agent"]);
    setContext(context({ used: 0, window: 1_000_000, compacts_at: null }));
    flush();
    expect(screen.getByRole("button", { name: "Context: 0 of 1M tokens" })).toBeInTheDocument();
  });
});
