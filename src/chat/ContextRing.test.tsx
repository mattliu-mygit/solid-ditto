import { screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it } from "vitest";
import type { ContextTokens } from "./agentChat.gen";
import { ContextRing } from "./ContextRing";
import { axeViolations, render } from "../test/render";

function setup(initial: ContextTokens | null) {
  const [context, setContext] = createSignal(initial);
  render(() => <ContextRing context={context()} />);
  const ring = () => document.querySelector<HTMLElement>(".sc-context-ring");
  const filled = () => ring()?.querySelector(".sc-context-ring-fill")?.getAttribute("stroke-dasharray");
  const set = (next: ContextTokens | null) => {
    setContext(next);
    flush();
  };
  return { ring, filled, set };
}

describe("ContextRing", () => {
  it("says how far the context is from its compaction, in its name and tooltip", async () => {
    const { ring, filled } = setup({ used: 312_000, window: 1_000_000, compacts_at: 500_000 });
    expect(screen.getByRole("img", { name: "312k of 500k tokens before it compacts" })).toHaveAttribute("title", "312k of 500k tokens before it compacts");
    expect(filled()).toBe("62.4 100");
    expect(ring()).not.toHaveAttribute("data-level");
    expect(await axeViolations()).toEqual([]);
  });

  it("measures against the window when the session set no budget", () => {
    const { filled } = setup({ used: 312_000, window: 1_000_000, compacts_at: null });
    expect(screen.getByRole("img", { name: "312k of 1M tokens" })).toBeInTheDocument();
    expect(filled()).toBe("31.2 100");
  });

  it("turns to the text color from 70% and the warning color from 90%, full past the limit", () => {
    const { ring, filled, set } = setup({ used: 349_000, window: null, compacts_at: 500_000 });
    expect(ring()).not.toHaveAttribute("data-level");
    set({ used: 350_000, window: null, compacts_at: 500_000 });
    expect(ring()).toHaveAttribute("data-level", "noticed");
    set({ used: 450_000, window: null, compacts_at: 500_000 });
    expect(ring()).toHaveAttribute("data-level", "warning");
    set({ used: 600_000, window: null, compacts_at: 500_000 });
    expect(filled()).toBe("100 100");
  });

  it("hides while context is null, used is 0, or no limit is known", () => {
    const { ring, set } = setup(null);
    expect(ring()).toBeNull();
    set({ used: 0, window: 1_000_000, compacts_at: 500_000 });
    expect(ring()).toBeNull();
    set({ used: 12_000, window: null, compacts_at: null });
    expect(ring()).toBeNull();
    set({ used: 12_000, window: 200_000, compacts_at: null });
    expect(ring()).not.toBeNull();
  });
});
