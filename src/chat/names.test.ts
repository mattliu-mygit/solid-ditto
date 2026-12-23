import { describe, expect, it } from "vitest";
import { formatTokens, readableModel, shortModel } from "./names";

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
