import { describe, expect, it } from "vitest";
import * as chat from "./index";
import { budgetSizes, formatTokens, makerOf, readableModel, shortModel, toolWords } from "./names";

describe("readableModel", () => {
  it.each([
    ["claude-opus-5-5-medium-fast", "Claude Opus 5.5 Medium Fast"],
    ["claude-opus-5-5-medium", "Claude Opus 5.5 Medium"],
    ["gpt-6-sol-high-priority", "GPT-6 Sol High Priority"],
    ["gpt-4-1", "GPT-4.1"],
    ["gpt-4o", "GPT-4o"],
    ["swe-2", "SWE-2"],
    ["claude-opus-4-20250514", "Claude Opus 4 20250514"],
    ["opus", "Opus"],
  ])("reads %s as %s", (id, words) => {
    expect(readableModel(id)).toBe(words);
  });
});

describe("shortModel", () => {
  it.each([
    ["Claude Opus 5.5 Medium Fast", "Opus 5.5 Medium Fast"],
    ["Claude Sonnet 5", "Sonnet 5"],
    ["Claude 4", "Claude 4"],
    ["Claude", "Claude"],
    ["GPT-6 Sol High", "GPT-6 Sol High"],
    ["SWE-2", "SWE-2"],
  ])("shortens %s to %s", (label, short) => {
    expect(shortModel(label)).toBe(short);
  });
});

describe("formatTokens", () => {
  it.each([
    [850, "850"],
    [312_345, "312k"],
    [500_000, "500k"],
    [999_600, "1M"],
    [1_000_000, "1M"],
    [1_500_000, "1.5M"],
  ])("writes %i as %s", (tokens, words) => {
    expect(formatTokens(tokens)).toBe(words);
  });
});

describe("makerOf", () => {
  it.each([
    ["claude-opus-5.5", "Claude Opus 5.5", "Anthropic"],
    ["opus", "Opus 5.5", "Anthropic"],
    ["haiku", "Haiku 4.5", "Anthropic"],
    ["gpt-6-sol", "GPT-6 Sol", "OpenAI"],
    ["o3", "o3", "OpenAI"],
    ["codex-mini", "Codex Mini", "OpenAI"],
    ["gemini-3.8-flash", "Gemini 3.8 Flash", "Google"],
    ["swe-2", "SWE-2", "Cognition"],
    ["grok-4.7", "Grok 4.7", "xAI"],
    ["fusion", "Fusion", "Other"],
    ["nemotron-3-ultra", "Nemotron 3 Ultra", "Other"],
  ] as const)("puts %s under %s's maker %s", (id, label, maker) => {
    expect(makerOf({ id, label })).toBe(maker);
  });
});

describe("budgetSizes", () => {
  it("adds a chosen size the list lacks, in order, and leaves the list alone otherwise", () => {
    expect(budgetSizes([200_000, 300_000], 250_000)).toEqual([200_000, 250_000, 300_000]);
    expect(budgetSizes([200_000, 300_000], 300_000)).toEqual([200_000, 300_000]);
    expect(budgetSizes([200_000, 300_000], undefined)).toEqual([200_000, 300_000]);
  });
});

describe("toolWords", () => {
  it.each([
    ["mcp__golem__experiment_new", "golem · experiment new"],
    ["Called mcp__cua__get_window_state", "Called cua · get window state"],
    ["mcp__my-server__list-items_all", "my-server · list items all"],
    ["Run du -sh ~/.cache", "Run du -sh ~/.cache"],
    ["Read mcp__notes.txt", "Read mcp__notes.txt"],
    ["Read ~/x_mcp__a__b", "Read ~/x_mcp__a__b"],
  ])("%s reads %s", (title, words) => expect(toolWords(title)).toBe(words));
});

describe("solid-ditto/chat", () => {
  it("exports the names the compact picker's face uses, so a page names a model as the face does", () => {
    expect(chat.readableModel("claude-opus-5-5-medium-fast")).toBe("Claude Opus 5.5 Medium Fast");
    expect(chat.shortModel(chat.readableModel("claude-opus-5-5-medium-fast"))).toBe("Opus 5.5 Medium Fast");
  });
});
