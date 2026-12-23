import { describe, expect, it } from "vitest";
import { readableModel } from "./names";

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
