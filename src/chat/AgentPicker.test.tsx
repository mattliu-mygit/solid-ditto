import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { AgentPicker, type AgentChoice, type AgentChoices, type AgentPickerProps } from "./AgentPicker";
import { axeViolations, render } from "../test/render";

const AIS = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "devin", label: "Devin" },
];

/** Devin's way: each effort and fast pairing is its own model. */
const DEVIN: AgentChoices = {
  ai: "devin",
  stale: false,
  families: [
    {
      id: "opus",
      label: "Claude Opus 5.5",
      options: ["low", "medium", "high"].flatMap((effort) => [
        { model: `opus-${effort}`, effort, fast: false, label: `Claude Opus 5.5 ${effort}` },
        { model: `opus-${effort}-fast`, effort, fast: true, label: `Claude Opus 5.5 ${effort} fast` },
      ]),
    },
    { id: "swe", label: "SWE-2", options: [{ model: "swe-2", fast: false, label: "SWE-2" }] },
  ],
};

/** Claude Code's way: one model, its efforts given apart. */
const CLAUDE: AgentChoices = {
  ai: "claude",
  stale: false,
  families: [
    { id: "opus", label: "Opus 5.5", options: ["low", "high"].map((effort) => ({ model: "opus", effort, fast: false, label: `Opus 5.5 ${effort}` })) },
    { id: "haiku", label: "Haiku 4.5", options: [{ model: "haiku", fast: false, label: "Haiku 4.5" }] },
  ],
};

function setup(choice: AgentChoice, choices: AgentChoices | undefined, more: Partial<AgentPickerProps> = {}) {
  const [now, setNow] = createSignal(choice);
  const onChoose = vi.fn();
  const onNewChat = vi.fn();
  const onRefresh = vi.fn();
  render(() => <AgentPicker ais={AIS} choice={now()} choices={choices} onChoose={onChoose} onNewChat={onNewChat} onRefresh={onRefresh} {...more} />);
  const select = (name: string) => screen.getByRole<HTMLSelectElement>("combobox", { name });
  const pick = (name: string, value: string) => fireEvent.change(select(name), { target: { value } });
  const shown = (name: string) => [...select(name).options].map((o) => o.textContent);
  const choose = (next: AgentChoice) => {
    setNow(next);
    flush();
  };
  return { onChoose, onNewChat, onRefresh, select, pick, shown, choose };
}

describe("AgentPicker", () => {
  it("changes the AI by starting a new chat, and says so in the tooltip", () => {
    const { onChoose, onNewChat, select, pick, shown } = setup({ ai: "devin", model: "opus-medium" }, DEVIN);
    expect(shown("AI")).toEqual(["Claude Code", "Codex", "Devin"]);
    expect(select("AI")).toHaveAttribute("title", expect.stringContaining("starts a new chat"));
    pick("AI", "codex");
    expect(onNewChat).toHaveBeenCalledWith("codex");
    expect(onChoose).not.toHaveBeenCalled();
    // The caller hasn't passed the new AI, so the select still shows the chat's.
    expect(select("AI").value).toBe("devin");
  });

  it("picks a family's option that keeps the effort and Fast, or its first", () => {
    const { onChoose, select, pick, shown } = setup({ ai: "devin", model: "opus-high-fast" }, DEVIN);
    expect(shown("Model")).toEqual(["Claude Opus 5.5", "SWE-2"]);
    expect(select("Model").value).toBe("opus");
    pick("Model", "swe");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "swe-2" });
  });

  it("lists the family's efforts and picks the one chosen, keeping Fast", () => {
    const { onChoose, select, pick, shown } = setup({ ai: "devin", model: "opus-medium-fast" }, DEVIN);
    expect(shown("Effort")).toEqual(["Low", "Medium", "High"]);
    expect(select("Effort").value).toBe("medium");
    pick("Effort", "high");
    // Devin names each option by its model alone, so the choice has no effort.
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-high-fast" });
  });

  it("gives the effort with the model when the family's efforts share it", () => {
    const { onChoose, select, pick, choose } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE);
    expect(select("Effort").value).toBe("low");
    pick("Effort", "high");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "opus", effort: "high" });
    // A family with no efforts has no Effort select.
    choose({ ai: "claude", model: "haiku" });
    expect(screen.queryByRole("combobox", { name: "Effort" })).toBeNull();
  });

  it("shows Fast only for a family with fast options, and toggles it at the same effort", () => {
    const { onChoose, choose } = setup({ ai: "devin", model: "opus-low" }, DEVIN);
    const fast = screen.getByRole<HTMLInputElement>("checkbox", { name: "Fast" });
    expect(fast.checked).toBe(false);
    fireEvent.click(fast);
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-low-fast" });
    expect(fast.checked).toBe(false);
    choose({ ai: "devin", model: "swe-2" });
    expect(screen.queryByRole("checkbox", { name: "Fast" })).toBeNull();
  });

  it("refreshes, spinning and ignoring clicks while loading, and says when the list is stale", () => {
    const [loading, setLoading] = createSignal(false);
    const { onRefresh } = setup({ ai: "devin", model: "swe-2" }, { ...DEVIN, stale: true }, {
      get loading() {
        return loading();
      },
    });
    const refresh = screen.getByRole("button", { name: "Refresh models" });
    expect(screen.getByRole("status")).toHaveTextContent("updating…");
    fireEvent.click(refresh);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    setLoading(true);
    flush();
    expect(refresh).toHaveAttribute("aria-busy", "true");
    fireEvent.click(refresh);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("before the models load, or with another AI's, shows the choice alone and disabled", () => {
    const { select, shown } = setup({ ai: "claude", model: "opus", effort: "high" }, DEVIN);
    expect(shown("Model")).toEqual(["opus"]);
    expect(select("Model")).toBeDisabled();
    expect(shown("Effort")).toEqual(["High"]);
    expect(select("Effort")).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: "Fast" })).toBeNull();
    expect(select("AI")).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("shows a model the list doesn't have as itself, before the families", () => {
    const { select, shown } = setup({ ai: "devin", model: "gone-1" }, DEVIN);
    expect(shown("Model")).toEqual(["gone-1", "Claude Opus 5.5", "SWE-2"]);
    expect(select("Model").value).toBe("");
    expect(screen.queryByRole("combobox", { name: "Effort" })).toBeNull();
  });

  it("is axe-clean, loaded and not", async () => {
    setup({ ai: "devin", model: "opus-medium" }, DEVIN, { loading: true });
    setup({ ai: "claude" }, undefined, { label: "Second agent" });
    expect(await axeViolations()).toEqual([]);
  });
});
