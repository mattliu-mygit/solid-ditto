import { fireEvent, screen, waitFor, within } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { AgentPicker, type AgentChoice, type AgentChoices, type AgentPickerProps } from "./AgentPicker";
import { axeViolations, cleanup, render } from "../test/render";

const AIS = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "devin", label: "Devin" },
] as const;

/** Devin's way: each effort and fast pairing is its own model. */
const DEVIN: AgentChoices = {
  ai: "devin",
  fetchedAt: "2026-12-24T09:30:00Z",
  stale: false,
  families: [
    {
      id: "opus",
      label: "Claude Opus 5.5",
      options: ["low", "medium", "high"].flatMap((effort) => [
        { model: `opus-${effort}`, effort, fast: false, label: `Claude Opus 5.5 ${effort}`, window: null },
        { model: `opus-${effort}-fast`, effort, fast: true, label: `Claude Opus 5.5 ${effort} fast`, window: null },
      ]),
    },
    { id: "swe", label: "SWE-2", options: [{ model: "swe-2", effort: null, fast: false, label: "SWE-2", window: null }] },
  ],
};

/** Claude Code's way: one model, its efforts given apart. */
const CLAUDE: AgentChoices = {
  ai: "claude",
  fetchedAt: "2026-12-24T09:30:00Z",
  stale: false,
  families: [
    { id: "opus", label: "Opus 5.5", options: ["low", "high"].map((effort) => ({ model: "opus", effort, fast: false, label: `Opus 5.5 ${effort}`, window: null })) },
    { id: "haiku", label: "Haiku 4.5", options: [{ model: "haiku", effort: null, fast: false, label: "Haiku 4.5", window: null }] },
  ],
};

const EXTRA = [
  { value: "auto", label: "Auto", description: "Picks the effort for each turn" },
  { value: "providerDefault", label: "Provider default" },
];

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
    expect(shown("Model")).toEqual(["Default", "Claude Opus 5.5", "SWE-2"]);
    expect(select("Model").value).toBe("opus");
    pick("Model", "swe");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "swe-2" });
  });

  it("lists the family's efforts least to most and picks the one chosen, keeping Fast", () => {
    // Devin lists a family's default effort first.
    const first = DEVIN.families[0]!;
    const medium = first.options.filter((o) => o.effort === "medium");
    const { onChoose, select, pick, shown } = setup(
      { ai: "devin", model: "opus-medium-fast" },
      { ...DEVIN, families: [{ ...first, options: [...medium, ...first.options.filter((o) => !medium.includes(o)), { model: "opus-turbo", effort: "turbo", fast: false, label: "Turbo", window: null }] }] },
    );
    expect(shown("Effort")).toEqual(["Low", "Medium", "High", "Turbo"]);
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
    expect(shown("Model")).toEqual(["Default", "Opus"]);
    expect(select("Model")).toBeDisabled();
    expect(shown("Effort")).toEqual(["High"]);
    expect(select("Effort")).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: "Fast" })).toBeNull();
    expect(select("AI")).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("shows a model the list doesn't have in words, before the families", () => {
    const { select, shown } = setup({ ai: "devin", model: "gone-model-1" }, DEVIN);
    expect(shown("Model")).toEqual(["Default", "Gone Model 1", "Claude Opus 5.5", "SWE-2"]);
    expect(select("Model").selectedOptions[0]).toHaveTextContent("Gone Model 1");
    expect(select("Model").selectedOptions[0]).toBeDisabled();
    expect(screen.queryByRole("combobox", { name: "Effort" })).toBeNull();
  });

  it("lists Default first in the Model select, which goes back to the AI's default model, keeping an extra effort and the budget", () => {
    const { onChoose, select, pick, shown, choose } = setup({ ai: "claude", model: "opus", effort: "high", context_budget: 300_000 }, CLAUDE, { extraEfforts: EXTRA });
    expect(shown("Model")).toEqual(["Default", "Opus 5.5", "Haiku 4.5"]);
    pick("Model", "");
    // A model's own effort goes with the model.
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: undefined, context_budget: 300_000 });
    expect(onChoose.mock.lastCall?.[0]).not.toHaveProperty("effort");
    choose({ ai: "claude", model: "opus", effort: "auto" });
    pick("Model", "");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", effort: "auto" });
    // With no model, Default is chosen, and choosing it again does nothing.
    choose({ ai: "claude", effort: "auto" });
    expect(select("Model").value).toBe("");
    expect(select("Model").selectedOptions[0]).toHaveTextContent("Default");
    expect(shown("Model")).toEqual(["Default", "Opus 5.5", "Haiku 4.5"]);
    fireEvent.change(select("Model"), { target: { value: "" } });
    expect(onChoose).toHaveBeenCalledTimes(2);
  });

  it("names Default by defaultModel's label", () => {
    const { shown, pick, onChoose } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { defaultModel: { label: "Ask model", description: "Wooper's ask model" } });
    expect(shown("Model")).toEqual(["Ask model", "Opus 5.5", "Haiku 4.5"]);
    pick("Model", "");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: undefined });
    cleanup();
    const second = setup({ ai: "claude" }, CLAUDE, { defaultModel: { label: "Ask model" } });
    expect(second.select("Model").selectedOptions[0]).toHaveTextContent(/^Ask model$/);
  });

  it("puts title on the group", () => {
    setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { title: "Last turn: Auto ran Claude Code at High effort" });
    expect(screen.getByRole("group", { name: "Agent" })).toHaveAttribute("title", "Last turn: Auto ran Claude Code at High effort");
  });

  it("lists Auto first in the AI select, and hides the Model while it is chosen", () => {
    const [chosen, setChosen] = createSignal(false);
    const auto = {
      label: "Auto · Best fit",
      get chosen() {
        return chosen();
      },
      onChoose: vi.fn(),
      efforts: ["medium", "high"],
    };
    const { onNewChat, onChoose, select, pick, shown } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto });
    expect(shown("AI")).toEqual(["Auto", "Claude Code", "Codex", "Devin"]);
    expect(select("AI").value).toBe("claude");
    expect(shown("Model")).toEqual(["Default", "Opus 5.5", "Haiku 4.5"]);
    pick("AI", "auto");
    expect(auto.onChoose).toHaveBeenCalledOnce();
    expect(onNewChat).not.toHaveBeenCalled();
    setChosen(true);
    flush();
    expect(select("AI").value).toBe("auto");
    expect(screen.queryByRole("combobox", { name: "Model" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Fast" })).toBeNull();
    // Auto's own efforts, in place of the model's.
    expect(shown("Effort")).toEqual(["Medium", "High"]);
    pick("Effort", "high");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "opus", effort: "high" });
    pick("AI", "claude");
    expect(onNewChat).toHaveBeenCalledExactlyOnceWith("claude");
  });

  it("does not choose Auto again while it is chosen", () => {
    const auto = { label: "Auto · Best fit", chosen: true, onChoose: vi.fn() };
    const { pick, onNewChat } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto });
    pick("AI", "auto");
    expect(auto.onChoose).not.toHaveBeenCalled();
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it("lists extra efforts first in the Effort select, for a model with efforts or none", () => {
    const { onChoose, select, pick, shown, choose } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { extraEfforts: EXTRA });
    expect(shown("Effort")).toEqual(["Auto", "Provider default", "Low", "High"]);
    expect(select("Effort").value).toBe("low");
    pick("Effort", "providerDefault");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "opus", effort: "providerDefault" });
    choose({ ai: "claude", model: "opus", effort: "auto" });
    expect(select("Effort").value).toBe("auto");
    // The model stays the one chosen, and a new model keeps the extra effort.
    expect(select("Model").value).toBe("opus");
    pick("Model", "haiku");
    expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "haiku", effort: "auto" });
    choose({ ai: "claude", model: "haiku", effort: "auto" });
    expect(shown("Effort")).toEqual(["Auto", "Provider default"]);
    expect(select("Effort").value).toBe("auto");
  });

  it("with auto.disabled, disables the Auto option, with why as its title, and doesn't choose it", () => {
    const auto = { label: "Auto · Best fit", chosen: false, onChoose: vi.fn(), disabled: true, disabledReason: "Waiting on the interruption" };
    const { select, pick, onNewChat, onChoose } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto });
    const option = [...select("AI").options].find((o) => o.value === "auto")!;
    expect(option.disabled).toBe(true);
    expect(option).toHaveAttribute("title", "Waiting on the interruption");
    pick("AI", "auto");
    expect(auto.onChoose).not.toHaveBeenCalled();
    expect(onNewChat).not.toHaveBeenCalled();
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("disables an unavailable AI's option, with why as its title", () => {
    const ais = [AIS[0], { ...AIS[1], disabled: true, description: "Not signed in" }, AIS[2]];
    const { select } = setup({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { ais });
    const codex = [...select("AI").options].find((option) => option.value === "codex")!;
    expect(codex.disabled).toBe(true);
    expect(codex).toHaveAttribute("title", "Not signed in");
  });

  it("disables a model modelUnavailable gives a reason for, with the reason as its title", () => {
    const { onChoose, select, pick } = setup({ ai: "claude" }, CLAUDE, { modelUnavailable: (family) => (family.id === "haiku" ? "Codex's app server ignores a chosen model" : undefined) });
    const haiku = [...select("Model").options].find((option) => option.value === "haiku")!;
    expect(haiku.disabled).toBe(true);
    expect(haiku).toHaveAttribute("title", "Codex's app server ignores a chosen model");
    expect([...select("Model").options].find((option) => option.value === "opus")!.disabled).toBe(false);
    pick("Model", "haiku");
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("with onSwitchAi, changing the AI switches in place and says it applies from the next turn", () => {
    const onSwitchAi = vi.fn();
    const { onNewChat, select, pick } = setup({ ai: "devin", model: "opus-medium" }, DEVIN, { onSwitchAi });
    expect(select("AI")).toHaveAttribute("title", expect.stringContaining("Applies from the next turn"));
    expect(select("AI")).not.toHaveAttribute("title", expect.stringContaining("new chat"));
    pick("AI", "codex");
    expect(onSwitchAi).toHaveBeenCalledExactlyOnceWith("codex");
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it("is axe-clean, loaded and not", async () => {
    setup({ ai: "devin", model: "opus-medium" }, DEVIN, { loading: true });
    setup({ ai: "claude" }, undefined, { label: "Second agent" });
    expect(await axeViolations()).toEqual([]);
  });

  describe('variant="compact"', () => {
    const compact = (choice: AgentChoice, choices: AgentChoices | undefined, more: Partial<AgentPickerProps> = {}) => {
      const result = setup(choice, choices, { variant: "compact", ...more });
      const trigger = screen.getByRole("button", { name: /^Agent: / });
      const open = async () => {
        fireEvent.click(trigger);
        const list = await screen.findByRole("menu");
        await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
        return list;
      };
      const group = (name: string) => within(screen.getByRole("group", { name: new RegExp(`^${name}`) }));
      return { ...result, trigger, open, group };
    };
    // A row's name: its label, without the description under it.
    const named = (item: HTMLElement) => item.getAttribute("aria-label") ?? item.textContent;

    it("is the chosen option's label as plain text without its maker's name, the whole name and the AI in its tooltip", () => {
      const { trigger, choose } = compact({ ai: "devin", model: "opus-medium-fast" }, DEVIN);
      expect(trigger).toHaveTextContent(/^Opus 5\.5 medium fast$/);
      expect(trigger).toHaveAccessibleName("Agent: Claude Opus 5.5 medium fast");
      expect(trigger).toHaveAttribute("title", "Devin · Claude Opus 5.5 medium fast");
      expect(trigger).toHaveAttribute("aria-haspopup", "menu");
      expect(trigger.querySelector("svg")).toBeNull();
      choose({ ai: "devin", model: "swe-2" });
      expect(trigger).toHaveAccessibleName("Agent: SWE-2");
    });

    it("puts the AI before the option with showAi", () => {
      const { trigger } = compact({ ai: "claude", model: "opus", effort: "high" }, CLAUDE, { showAi: true });
      expect(trigger).toHaveTextContent(/^Claude Code · Opus 5\.5 high$/);
      expect(trigger).toHaveAccessibleName("Agent: Claude Code · Opus 5.5 high");
    });

    it("opens a menu of the AIs, models, efforts, Fast, and Refresh models, the choice checked", async () => {
      const { open, group } = compact({ ai: "devin", model: "opus-medium" }, DEVIN);
      await open();
      expect(group("AI").getByRole("menuitemradio", { name: "Devin" })).toHaveAttribute("aria-checked", "true");
      expect(group("Model").getByRole("menuitemradio", { name: "Default" })).toHaveAttribute("aria-checked", "false");
      expect(group("Anthropic").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Claude Opus 5.5"]);
      expect(group("Anthropic").getByRole("menuitemradio", { name: "Claude Opus 5.5" })).toHaveAttribute("aria-checked", "true");
      expect(group("Cognition").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["SWE-2"]);
      expect(group("Effort").getByRole("menuitemradio", { name: "Medium" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("menuitemcheckbox", { name: "Fast" })).toHaveAttribute("aria-checked", "false");
      expect(screen.getByRole("menuitem", { name: "Refresh models" })).toBeInTheDocument();
      expect(await axeViolations()).toEqual([]);
    });

    it("chooses a model, an effort, and Fast with onChoose, keeping the menu open", async () => {
      const { open, group, onChoose, choose } = compact({ ai: "devin", model: "opus-medium" }, DEVIN);
      await open();
      // The menu's machine handles a click after the event, so each check waits.
      fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Fast" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-medium-fast" }));
      choose({ ai: "devin", model: "opus-medium-fast" });
      expect(screen.getByRole("menuitemcheckbox", { name: "Fast" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(group("Effort").getByRole("menuitemradio", { name: "High" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-high-fast" }));
      fireEvent.click(group("Cognition").getByRole("menuitemradio", { name: "SWE-2" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "swe-2" }));
      expect(onChoose).toHaveBeenCalledTimes(3);
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("from the keyboard: arrows move, Enter on another AI starts a new chat and closes the menu", async () => {
      const { open, trigger, onNewChat, onChoose } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE);
      trigger.focus();
      const list = await open();
      fireEvent.keyDown(list, { key: "ArrowDown" });
      fireEvent.keyDown(list, { key: "ArrowDown" });
      await waitFor(() => expect(screen.getByRole("menuitemradio", { name: "Codex" })).toHaveAttribute("data-highlighted"));
      fireEvent.keyDown(list, { key: "Enter" });
      await waitFor(() => expect(onNewChat).toHaveBeenCalledExactlyOnceWith("codex"));
      expect(onChoose).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    });

    it("refreshes unless loading, and shows the choice alone before the models load", async () => {
      const { open, group, onRefresh, trigger } = compact({ ai: "codex", model: "gpt-6-sol", effort: "high" }, undefined, { loading: true });
      expect(trigger).toHaveAccessibleName("Agent: GPT-6 Sol · High");
      await open();
      expect(group("Model").getByRole("menuitemradio", { name: "GPT-6 Sol" })).toHaveAttribute("aria-disabled", "true");
      const refresh = screen.getByRole("menuitem", { name: "Refreshing models…" });
      expect(refresh).toHaveAttribute("aria-busy", "true");
      fireEvent.click(refresh);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(onRefresh).not.toHaveBeenCalled();
    });

    it("offers the sizes it compacts at with budgets, Default first, keeping them across a model change", async () => {
      const { open, group, onChoose, choose } = compact({ ai: "devin", model: "opus-medium" }, DEVIN, { budgets: [200_000, 1_000_000] });
      await open();
      expect(group("Compacts at").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Default", "200k", "1M"]);
      expect(group("Compacts at").getByRole("menuitemradio", { name: "Default" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(group("Compacts at").getByRole("menuitemradio", { name: "1M" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-medium", context_budget: 1_000_000 }));
      choose({ ai: "devin", model: "opus-medium", context_budget: 1_000_000 });
      expect(group("Compacts at").getByRole("menuitemradio", { name: "1M" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(group("Effort").getByRole("menuitemradio", { name: "High" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-high", context_budget: 1_000_000 }));
      fireEvent.click(group("Compacts at").getByRole("menuitemradio", { name: "Default" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-medium" }));
    });

    it("lists a budget the choice has that budgets lack, and has no Compacts at without budgets", async () => {
      const first = compact({ ai: "claude", model: "opus", effort: "low", context_budget: 250_000 }, CLAUDE, { budgets: [200_000, 300_000] });
      await first.open();
      expect(first.group("Compacts at").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Default", "200k", "250k", "300k"]);
      expect(first.group("Compacts at").getByRole("menuitemradio", { name: "250k" })).toHaveAttribute("aria-checked", "true");
      cleanup();
      const second = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE);
      await second.open();
      expect(screen.queryByRole("group", { name: /^Compacts at/ })).toBeNull();
    });

    it("puts Effort, with Fast at its end, and Compacts at on a line each, which the arrows move along and between", async () => {
      const { open, onChoose } = compact({ ai: "devin", model: "opus-medium" }, DEVIN, { budgets: [200_000, 1_000_000] });
      const list = await open();
      expect([...screen.getByRole("group", { name: "Effort" }).querySelectorAll("[role^=menuitem]")].map((item) => `${item.getAttribute("role")} ${item.textContent}`)).toEqual([
        "menuitemradio Low",
        "menuitemradio Medium",
        "menuitemradio High",
        "menuitemcheckbox Fast",
      ]);
      const highlighted = () => list.querySelector("[data-highlighted]")?.textContent;
      const press = async (key: string, lands: string) => {
        fireEvent.keyDown(list, { key });
        await waitFor(() => expect(highlighted()).toBe(lands));
      };
      // ↑ from the end lands once on each line, at its chosen one.
      await press("ArrowUp", "Refresh models");
      await press("ArrowUp", "Default");
      await press("ArrowUp", "Medium");
      await press("ArrowUp", "SWE-2");
      await press("ArrowDown", "Medium");
      // ← and → stay on the line, round from its end to its start.
      await press("ArrowRight", "High");
      await press("ArrowRight", "Fast");
      await press("ArrowRight", "Low");
      await press("ArrowLeft", "Fast");
      fireEvent.keyDown(list, { key: "Enter" });
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-medium-fast" }));
      await press("ArrowDown", "Default");
      await press("ArrowRight", "200k");
      fireEvent.keyDown(list, { key: " " });
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-medium", context_budget: 200_000 }));
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("shows the chosen model when it opens", async () => {
      const shown = vi.fn();
      // jsdom has no scrollIntoView.
      HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
        shown(this.textContent);
      };
      try {
        const { open } = compact({ ai: "devin", model: "swe-2" }, DEVIN);
        await open();
        await waitFor(() => expect(shown).toHaveBeenCalledExactlyOnceWith("SWE-2"));
      } finally {
        delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
      }
    });

    it("groups the models under their makers in a fixed order, or under Model for one maker", async () => {
      const many: AgentChoices = {
        ...DEVIN,
        families: [
          { id: "swe-2", label: "SWE-2", options: [{ model: "swe-2", effort: null, fast: false, label: "SWE-2", window: null }] },
          { id: "fusion", label: "Fusion", options: [{ model: "fusion", effort: null, fast: false, label: "Fusion", window: null }] },
          { id: "gpt-6-sol", label: "GPT-6 Sol", options: [{ model: "gpt-6-sol", effort: null, fast: false, label: "GPT-6 Sol", window: null }] },
          { id: "grok-4.7", label: "Grok 4.7", options: [{ model: "grok-4-7", effort: null, fast: false, label: "Grok 4.7", window: null }] },
          { id: "claude-opus-5.5", label: "Claude Opus 5.5", options: [{ model: "claude-opus-5-5", effort: null, fast: false, label: "Claude Opus 5.5", window: null }] },
          { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", options: [{ model: "gemini-3-8-flash", effort: null, fast: false, label: "Gemini 3.8 Flash", window: null }] },
        ],
      };
      const first = compact({ ai: "devin", model: "swe-2" }, many);
      await first.open();
      const labels = () => [...document.querySelectorAll(".sc-agent-menu-group > .sc-agent-menu-label")].map((label) => label.textContent);
      // Default, which no maker makes, goes before them under Model.
      expect(labels()).toEqual(["AI · a new AI starts a new chat", "Model", "Anthropic", "OpenAI", "Google", "Cognition", "xAI", "Other"]);
      expect(first.group("Model").getAllByRole("menuitemradio").map(named)).toEqual(["Default"]);
      expect(first.group("Other").getByRole("menuitemradio", { name: "Fusion" })).toBeInTheDocument();
      cleanup();
      const second = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE);
      await second.open();
      expect(labels()).toEqual(["AI · a new AI starts a new chat", "Model"]);
    });

    it("searches the models from a box that has the focus on opening: groups left empty go, Enter chooses the first left", async () => {
      const { open, onChoose } = compact({ ai: "devin", model: "opus-medium" }, DEVIN);
      await open();
      const search = screen.getByRole("searchbox", { name: "Search models" });
      await waitFor(() => expect(search).toHaveFocus());
      // An option's label counts: "fast" matches only Opus's options.
      fireEvent.input(search, { target: { value: "FAST" } });
      flush();
      expect(screen.queryByRole("group", { name: /^AI/ })).toBeNull();
      expect(screen.queryByRole("group", { name: "Cognition" })).toBeNull();
      expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Claude Opus 5.5", "Low", "Medium", "High"]);
      fireEvent.input(search, { target: { value: "swe" } });
      flush();
      expect(screen.queryByRole("group", { name: "Anthropic" })).toBeNull();
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "swe-2" });
      fireEvent.input(search, { target: { value: "nothing like it" } });
      flush();
      expect(screen.getByRole("menu")).toHaveTextContent("No models match “nothing like it”");
      expect(await axeViolations()).toEqual([]);
    });

    it("from the search: ↓ goes into the list, ↑ at its top comes back, and Esc empties the box before it closes the menu", async () => {
      const { open, trigger } = compact({ ai: "devin", model: "opus-medium" }, DEVIN);
      const list = await open();
      const search = screen.getByRole("searchbox", { name: "Search models" });
      await waitFor(() => expect(search).toHaveFocus());
      fireEvent.input(search, { target: { value: "swe" } });
      flush();
      fireEvent.keyDown(search, { key: "ArrowDown" });
      expect(list).toHaveFocus();
      await waitFor(() => expect(list.querySelector("[data-highlighted]")?.textContent).toBe("SWE-2"));
      fireEvent.keyDown(list, { key: "ArrowUp" });
      expect(search).toHaveFocus();
      fireEvent.keyDown(search, { key: "Escape" });
      await waitFor(() => expect(search).toHaveValue(""));
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(screen.getByRole("group", { name: /^AI/ })).toBeInTheDocument();
      fireEvent.keyDown(search, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
    });

    it("lists Default first among the models, checked with no model, and goes back to it keeping an extra effort and the budget", async () => {
      const { open, group, trigger, onChoose, choose } = compact({ ai: "claude", model: "opus", effort: "high", context_budget: 300_000 }, CLAUDE, { extraEfforts: EXTRA });
      await open();
      const models = () => group("Model").getAllByRole("menuitemradio");
      expect(models().map(named)).toEqual(["Default", "Opus 5.5", "Haiku 4.5"]);
      const fallback = () => group("Model").getByRole("menuitemradio", { name: "Default" });
      expect(fallback()).toHaveAccessibleDescription("The AI's own default model");
      expect(fallback()).toHaveAttribute("aria-checked", "false");
      fireEvent.click(fallback());
      // A model's own effort goes with the model.
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: undefined, context_budget: 300_000 }));
      expect(onChoose.mock.lastCall?.[0]).not.toHaveProperty("effort");
      choose({ ai: "claude", model: "opus", effort: "auto", context_budget: 300_000 });
      fireEvent.click(fallback());
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", effort: "auto", context_budget: 300_000 }));
      choose({ ai: "claude", effort: "auto", context_budget: 300_000 });
      expect(trigger).toHaveTextContent(/^Default model · Auto$/);
      expect(models().filter((item) => item.getAttribute("aria-checked") === "true").map(named)).toEqual(["Default"]);
      // Chosen already, it does nothing.
      fireEvent.click(fallback());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(onChoose).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(await axeViolations()).toEqual([]);
    });

    it("lists Default before a model the list doesn't have, and before the models load", async () => {
      const { open, group, onChoose } = compact({ ai: "devin", model: "gone-model-1" }, DEVIN);
      await open();
      const rows = group("Model").getAllByRole("menuitemradio");
      expect(rows.map(named)).toEqual(["Default", "Gone Model 1"]);
      expect(rows.map((item) => item.getAttribute("aria-checked"))).toEqual(["false", "true"]);
      expect(rows[1]).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(rows[0]!);
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin" }));
      cleanup();
      // Before the list loads, with no model chosen, Default is checked.
      const second = compact({ ai: "claude" }, undefined);
      await second.open();
      expect(second.group("Model").getAllByRole("menuitemradio").map(named)).toEqual(["Default"]);
      expect(second.group("Model").getByRole("menuitemradio", { name: "Default" })).toHaveAttribute("aria-checked", "true");
    });

    it("keeps Default in a search only when it matches", async () => {
      const { open } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE);
      await open();
      const search = screen.getByRole("searchbox", { name: "Search models" });
      fireEvent.input(search, { target: { value: "opus" } });
      flush();
      expect(screen.getAllByRole("menuitemradio").map(named)).toEqual(["Opus 5.5", "Low", "High"]);
      fireEvent.input(search, { target: { value: "DEF" } });
      flush();
      expect(screen.getAllByRole("menuitemradio").map(named)).toEqual(["Default", "Low", "High"]);
    });

    it("names and describes Default by defaultModel, and searches its label", async () => {
      const { open, group, trigger, choose } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, {
        defaultModel: { label: "Ask model", description: "Wooper's configured ask model" },
      });
      await open();
      const fallback = () => group("Model").getByRole("menuitemradio", { name: "Ask model" });
      expect(group("Model").getAllByRole("menuitemradio").map(named)).toEqual(["Ask model", "Opus 5.5", "Haiku 4.5"]);
      expect(fallback()).toHaveAccessibleDescription("Wooper's configured ask model");
      const search = screen.getByRole("searchbox", { name: "Search models" });
      // The label's start, in any case, keeps it; "default" no longer does.
      fireEvent.input(search, { target: { value: "ASK M" } });
      flush();
      expect(screen.getAllByRole("menuitemradio").map(named)).toEqual(["Ask model", "Low", "High"]);
      fireEvent.input(search, { target: { value: "def" } });
      flush();
      expect(screen.queryByRole("menuitemradio", { name: "Ask model" })).toBeNull();
      fireEvent.input(search, { target: { value: "model" } });
      flush();
      expect(screen.queryByRole("menuitemradio", { name: "Ask model" })).toBeNull();
      fireEvent.input(search, { target: { value: "" } });
      flush();
      // With no model chosen, the face says the label too.
      choose({ ai: "claude" });
      expect(trigger).toHaveTextContent(/^Ask model$/);
      expect(fallback()).toHaveAttribute("aria-checked", "true");
    });

    it("from the search, Enter chooses the first model over Default, and Default only when it is all that is left", async () => {
      const { open, onChoose } = compact({ ai: "devin", model: "swe-2" }, DEVIN);
      await open();
      const search = screen.getByRole("searchbox", { name: "Search models" });
      // Default matches from the start of its name only: "fa", on the way to "fast", isn't it.
      fireEvent.input(search, { target: { value: "fa" } });
      flush();
      expect(screen.queryByRole("menuitemradio", { name: "Default" })).toBeNull();
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-low" });
      // "d" matches Default and Claude Opus 5.5; Enter takes the model.
      fireEvent.input(search, { target: { value: "d" } });
      flush();
      expect(screen.getAllByRole("menuitemradio").map(named)).toEqual(["Default", "Claude Opus 5.5"]);
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin", model: "opus-low" });
      fireEvent.input(search, { target: { value: "def" } });
      flush();
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onChoose).toHaveBeenLastCalledWith({ ai: "devin" });
      expect(onChoose).toHaveBeenCalledTimes(3);
    });

    it("takes its tooltip from title, but from Auto's detail while Auto is chosen", () => {
      const title = "Last turn: Auto ran Claude Code at High effort; your CLI is set to High.";
      const [chosen, setChosen] = createSignal(false);
      const [detail, setDetail] = createSignal<string | undefined>("Last turn ran Codex · GPT-6 Sol high");
      const auto = {
        label: "Auto · Best fit",
        get chosen() {
          return chosen();
        },
        get detail() {
          return detail();
        },
        onChoose: vi.fn(),
      };
      const { trigger } = compact({ ai: "claude", model: "opus", effort: "high" }, CLAUDE, { title, auto });
      expect(trigger).toHaveAttribute("title", title);
      // The face's text and name are the option's still.
      expect(trigger).toHaveAccessibleName("Agent: Opus 5.5 high");
      setChosen(true);
      flush();
      expect(trigger).toHaveAttribute("title", "Last turn ran Codex · GPT-6 Sol high");
      setDetail(undefined);
      flush();
      expect(trigger).toHaveAttribute("title", title);
    });

    it("lists Auto first and calls onChoose for it", async () => {
      const onChoose = vi.fn();
      const { open, group, onNewChat } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, {
        auto: { label: "Auto · Best fit", description: "Picks the AI for each turn", chosen: false, onChoose },
      });
      const list = await open();
      const first = list.querySelector("[role^=menuitem]")!;
      expect(first).toHaveAccessibleName("Auto");
      expect(first).toHaveAccessibleDescription("Picks the AI for each turn");
      expect(first).toHaveAttribute("aria-checked", "false");
      // Not chosen, the AI and its models show as before.
      expect(group("AI").getByRole("menuitemradio", { name: "Claude Code" })).toHaveAttribute("aria-checked", "true");
      expect(group("Model").getByRole("menuitemradio", { name: "Opus 5.5" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(screen.getByRole("menuitemradio", { name: "Auto" }));
      await waitFor(() => expect(onChoose).toHaveBeenCalledOnce());
      expect(onNewChat).not.toHaveBeenCalled();
      expect(await axeViolations()).toEqual([]);
    });

    it("while Auto is chosen shows its label and detail and hides the models", async () => {
      const auto = { label: "Auto · Best fit", chosen: true, onChoose: vi.fn(), detail: "Last turn ran Codex · GPT-6 Sol high", efforts: ["low", "medium", "high"] };
      const { open, group, trigger, onChoose, onNewChat } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto, showAi: true, budgets: [200_000] });
      expect(trigger).toHaveTextContent(/^Auto · Best fit$/);
      expect(trigger).toHaveAccessibleName("Agent: Auto · Best fit");
      expect(trigger).toHaveAttribute("title", auto.detail);
      const list = await open();
      // With no search box, the focus starts in the list.
      await waitFor(() => expect(list).toHaveFocus());
      expect(screen.getByRole("menuitemradio", { name: "Auto" })).toHaveAttribute("aria-checked", "true");
      // No AI is checked while Auto routes, and no model, search, or Fast shows: the router picks them.
      expect(group("AI").getAllByRole("menuitemradio").filter((item) => item.getAttribute("aria-checked") === "true")).toEqual([]);
      expect(screen.queryByRole("menuitemradio", { name: /Opus/ })).toBeNull();
      expect(screen.queryByRole("group", { name: "Model" })).toBeNull();
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(screen.queryByRole("menuitemcheckbox", { name: "Fast" })).toBeNull();
      expect(group("Effort").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Low", "Medium", "High"]);
      expect(group("Effort").getByRole("menuitemradio", { name: "Low" })).toHaveAttribute("aria-checked", "true");
      expect(group("Compacts at").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Default", "200k"]);
      fireEvent.click(group("Effort").getByRole("menuitemradio", { name: "High" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "opus", effort: "high" }));
      // Choosing the AI Auto last ran leaves Auto.
      fireEvent.click(group("AI").getByRole("menuitemradio", { name: "Claude Code" }));
      await waitFor(() => expect(onNewChat).toHaveBeenCalledExactlyOnceWith("claude"));
      expect(auto.onChoose).not.toHaveBeenCalled();
      cleanup();
      // Without detail, the tooltip is the label.
      const { trigger: second } = compact({ ai: "claude" }, CLAUDE, { auto: { label: "Auto · Balanced", chosen: true, onChoose: vi.fn() } });
      expect(second).toHaveAttribute("title", "Auto · Balanced");
    });

    it("switches the routing profile", async () => {
      const onProfile = vi.fn();
      const profiles = [
        { value: "bestFit", label: "Best fit", description: "The AI that suits the turn" },
        { value: "balanced", label: "Balanced" },
        { value: "usage", label: "Usage balance" },
      ];
      const { open, group } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, {
        auto: { label: "Auto · Best fit", chosen: true, onChoose: vi.fn(), profiles, profile: "bestFit", onProfile },
      });
      await open();
      const labels = [...document.querySelectorAll(".sc-agent-menu-group > .sc-agent-menu-label")].map((label) => label.textContent);
      expect(labels).toEqual(["Route", "Routes by", "AI · a new AI starts a new chat"]);
      const rows = group("Routes by").getAllByRole("menuitemradio");
      expect(["Best fit", "Balanced", "Usage balance"].map((name) => group("Routes by").getByRole("menuitemradio", { name }))).toEqual(rows);
      expect(group("Routes by").getByRole("menuitemradio", { name: "Best fit" })).toHaveAttribute("aria-checked", "true");
      expect(group("Routes by").getByRole("menuitemradio", { name: "Best fit" })).toHaveAccessibleDescription("The AI that suits the turn");
      fireEvent.click(group("Routes by").getByRole("menuitemradio", { name: "Best fit" }));
      fireEvent.click(group("Routes by").getByRole("menuitemradio", { name: "Balanced" }));
      await waitFor(() => expect(onProfile).toHaveBeenCalledExactlyOnceWith("balanced"));
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(await axeViolations()).toEqual([]);
      cleanup();
      // While an AI is chosen, Auto doesn't route, so its profiles don't show.
      const off = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, {
        auto: { label: "Auto · Best fit", chosen: false, onChoose: vi.fn(), profiles, profile: "bestFit", onProfile },
      });
      await off.open();
      expect(screen.queryByRole("group", { name: "Routes by" })).toBeNull();
      expect(screen.queryByRole("menuitemradio", { name: "Balanced" })).toBeNull();
      expect(screen.getByRole("menuitemradio", { name: "Auto" })).toHaveAttribute("aria-checked", "false");
    });

    it("with auto.disabled, shows Auto and its profiles disabled, says why, and calls neither", async () => {
      const profiles = [
        { value: "bestFit", label: "Best fit" },
        { value: "balanced", label: "Balanced" },
      ];
      const off = { label: "Auto · Best fit", description: "Picks the AI for each turn", chosen: false, onChoose: vi.fn(), disabled: true, disabledReason: "Waiting on the interruption" };
      const first = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto: off });
      await first.open();
      const row = screen.getByRole("menuitemradio", { name: "Auto" });
      expect(row).toHaveAttribute("aria-disabled", "true");
      expect(row).toHaveAccessibleDescription("Waiting on the interruption");
      fireEvent.click(row);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(off.onChoose).not.toHaveBeenCalled();
      expect(first.onNewChat).not.toHaveBeenCalled();
      // The AIs and models stay as they were.
      expect(first.group("AI").getByRole("menuitemradio", { name: "Codex" })).not.toHaveAttribute("aria-disabled");
      expect(await axeViolations()).toEqual([]);
      cleanup();
      // Chosen, Auto stays checked, and its profiles show disabled too; without a reason, its description stays.
      const onProfile = vi.fn();
      const on = { label: "Auto · Best fit", description: "Picks the AI for each turn", chosen: true, onChoose: vi.fn(), profiles, profile: "bestFit", onProfile, disabled: true };
      const second = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto: on });
      await second.open();
      const auto = screen.getByRole("menuitemradio", { name: "Auto" });
      expect(auto).toHaveAttribute("aria-checked", "true");
      expect(auto).toHaveAttribute("aria-disabled", "true");
      expect(auto).toHaveAccessibleDescription("Picks the AI for each turn");
      const balanced = second.group("Routes by").getByRole("menuitemradio", { name: "Balanced" });
      expect(second.group("Routes by").getAllByRole("menuitemradio").map((item) => item.getAttribute("aria-disabled"))).toEqual(["true", "true"]);
      fireEvent.click(balanced);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(onProfile).not.toHaveBeenCalled();
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(await axeViolations()).toEqual([]);
    });

    it("without auto, nothing changes", async () => {
      const { open, trigger } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE);
      expect(trigger).toHaveAttribute("title", "Claude Code · Opus 5.5 low");
      await open();
      const groups = [...document.querySelectorAll(".sc-agent-menu-group, .sc-agent-menu-line")].map((group) => group.getAttribute("id")?.split(":").at(-1));
      expect(groups).toEqual(["ai", "model", "effort"]);
      expect(screen.getAllByRole("menuitemradio").map(named)).toEqual(["Claude Code", "Codex", "Devin", "Default", "Opus 5.5", "Haiku 4.5", "Low", "High"]);
      expect(screen.getByRole("searchbox", { name: "Search models" })).toBeInTheDocument();
    });

    it("lists extra efforts first and chooses one", async () => {
      const { open, group, trigger, onChoose, choose } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { extraEfforts: EXTRA });
      await open();
      const efforts = () => group("Effort").getAllByRole("menuitemradio");
      expect(efforts().map((item) => item.textContent)).toEqual(["Auto", "Provider default", "Low", "High"]);
      expect(group("Effort").getByRole("menuitemradio", { name: "Low" })).toHaveAttribute("aria-checked", "true");
      expect(group("Effort").getByRole("menuitemradio", { name: "Auto" })).toHaveAttribute("title", "Picks the effort for each turn");
      fireEvent.click(group("Effort").getByRole("menuitemradio", { name: "Auto" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "opus", effort: "auto" }));
      choose({ ai: "claude", model: "opus", effort: "auto" });
      expect(trigger).toHaveTextContent(/^Opus 5\.5 · Auto$/);
      expect(efforts().filter((item) => item.getAttribute("aria-checked") === "true").map((item) => item.textContent)).toEqual(["Auto"]);
      // The model stays checked, and a new one keeps the extra effort.
      expect(group("Model").getByRole("menuitemradio", { name: "Opus 5.5" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(group("Model").getByRole("menuitemradio", { name: "Haiku 4.5" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "haiku", effort: "auto" }));
      // A model effort leaves the extra one, even the effort the model's option has.
      fireEvent.click(group("Effort").getByRole("menuitemradio", { name: "Low" }));
      await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith({ ai: "claude", model: "opus", effort: "low" }));
      expect(await axeViolations()).toEqual([]);
      cleanup();
      // With Auto routing, the extras come before Auto's own efforts.
      const routed = compact({ ai: "claude", effort: "providerDefault" }, undefined, {
        extraEfforts: EXTRA,
        auto: { label: "Auto · Best fit", chosen: true, onChoose: vi.fn(), efforts: ["low", "high"] },
      });
      await routed.open();
      expect(routed.group("Effort").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Auto", "Provider default", "Low", "High"]);
      expect(routed.group("Effort").getByRole("menuitemradio", { name: "Provider default" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(routed.group("Effort").getByRole("menuitemradio", { name: "High" }));
      await waitFor(() => expect(routed.onChoose).toHaveBeenLastCalledWith({ ai: "claude", effort: "high" }));
    });

    it("shows an extra effort by its label before the models load", () => {
      const { trigger } = compact({ ai: "claude", model: "opus", effort: "providerDefault" }, undefined, { extraEfforts: EXTRA });
      expect(trigger).toHaveTextContent(/^Opus · Provider default$/);
    });

    it("disables an unavailable AI and says why", async () => {
      const ais = [AIS[0], { ...AIS[1], disabled: true, description: "Not signed in" }, AIS[2]];
      const { open, group, onNewChat } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { ais });
      await open();
      const codex = group("AI").getByRole("menuitemradio", { name: "Codex" });
      expect(codex).toHaveAttribute("aria-disabled", "true");
      expect(codex).toHaveAccessibleDescription("Not signed in");
      fireEvent.click(codex);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(onNewChat).not.toHaveBeenCalled();
      expect(await axeViolations()).toEqual([]);
    });

    it("shows a model modelUnavailable gives a reason for disabled, with the reason under it, and skips it from the search", async () => {
    const reason = "Codex's app server ignores a chosen model";
      const { open, onChoose } = compact({ ai: "devin", model: "opus-medium" }, DEVIN, { modelUnavailable: (family) => (family.id === "swe" ? reason : null) });
      await open();
      const swe = screen.getByRole("menuitemradio", { name: "SWE-2" });
      expect(swe).toHaveAttribute("aria-disabled", "true");
      expect(swe).toHaveAccessibleDescription(reason);
      fireEvent.click(swe);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(onChoose).not.toHaveBeenCalled();
      // A search that leaves only the unavailable model chooses nothing on Enter, and keeps showing it, disabled.
      const search = screen.getByRole("searchbox", { name: "Search models" });
      fireEvent.input(search, { target: { value: "swe" } });
      flush();
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onChoose).not.toHaveBeenCalled();
      expect(screen.getByRole("menuitemradio", { name: "SWE-2" })).toHaveAttribute("aria-disabled", "true");
      expect(await axeViolations()).toEqual([]);
    });

    it("with onSwitchAi, choosing an AI switches rather than starting a new chat", async () => {
      const onSwitchAi = vi.fn();
      const [chosen, setChosen] = createSignal(false);
      const auto = {
        label: "Auto · Best fit",
        get chosen() {
          return chosen();
        },
        onChoose: vi.fn(),
      };
      const { open, group, onNewChat } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { onSwitchAi, auto });
      await open();
      expect(screen.getByText(/applies from the next turn/)).toBeInTheDocument();
      expect(screen.queryByText(/new chat/)).toBeNull();
      fireEvent.click(group("AI").getByRole("menuitemradio", { name: "Codex" }));
      await waitFor(() => expect(onSwitchAi).toHaveBeenCalledExactlyOnceWith("codex"));
      expect(onNewChat).not.toHaveBeenCalled();
      // Leaving Auto for an AI switches too.
      setChosen(true);
      flush();
      await open();
      fireEvent.click(group("AI").getByRole("menuitemradio", { name: "Claude Code" }));
      await waitFor(() => expect(onSwitchAi).toHaveBeenLastCalledWith("claude"));
      expect(onNewChat).not.toHaveBeenCalled();
    });

    it("has no empty search result while Auto is chosen", async () => {
      const [chosen, setChosen] = createSignal(false);
      const auto = {
        label: "Auto · Best fit",
        get chosen() {
          return chosen();
        },
        onChoose: vi.fn(),
      };
      const { open } = compact({ ai: "claude", model: "opus", effort: "low" }, CLAUDE, { auto });
      await open();
      fireEvent.input(screen.getByRole("searchbox", { name: "Search models" }), { target: { value: "nothing like it" } });
      flush();
      expect(screen.getByRole("menu")).toHaveTextContent("No models match");
      setChosen(true);
      flush();
      expect(screen.getByRole("menu")).not.toHaveTextContent("No models match");
    });

    it("calls onRefresh from Refresh models", async () => {
      const { open, onRefresh } = compact({ ai: "devin", model: "opus-medium" }, DEVIN);
      await open();
      fireEvent.click(screen.getByRole("menuitem", { name: "Refresh models" }));
      await waitFor(() => expect(onRefresh).toHaveBeenCalledOnce());
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });
  });
});
