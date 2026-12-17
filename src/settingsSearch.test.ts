import { describe, expect, it } from "vitest";
import { leafFields, settingFields, type SettingField } from "./settingsForm";
import { searchSettingFields } from "./settingsSearch";

// Shaped like Whooper's settings: a schedule group, a review group, and the agent to review with.
const fields = settingFields(JSON.stringify({
  type: "object",
  properties: {
    schedule: {
      title: "Schedule",
      type: "object",
      properties: {
        days: { title: "Days", description: "The days Whooper polls on", type: "array", items: { enum: ["mon", "tue", "wed"] } },
      },
    },
    review: {
      title: "Review",
      description: "How Whooper reviews a pull request",
      type: "object",
      properties: {
        timeout_minutes: { title: "Stop a review after (minutes)", type: "integer", minimum: 1 },
        parallel: { title: "Reviews at once", type: "integer", minimum: 1 },
      },
    },
    ai: { title: "Agent", enum: ["claude", "devin", "codex"] },
  },
}));
const total = leafFields(fields).length;

/** Each field's path, nested as the result nests its groups. */
function paths(result: readonly SettingField[]): unknown[] {
  return result.map((field) => (field.kind === "group" ? [field.path.join("."), paths(field.fields)] : field.path.join(".")));
}

describe("searchSettingFields", () => {
  it("every word must match somewhere in the field or its groups", () => {
    const result = searchSettingFields(fields, "review timeout");
    expect(paths(result.fields)).toEqual([["review", ["review.timeout_minutes"]]]);
    expect(result.count).toBe(1);
    expect(result.total).toBe(total);
    expect(result.words).toEqual(["review", "timeout"]);
  });

  it("the dotted and spaced path both match", () => {
    for (const query of ["review.timeout_minutes", "timeout minutes", "TIMEOUT Minutes"]) {
      expect([query, paths(searchSettingFields(fields, query).fields)]).toEqual([query, [["review", ["review.timeout_minutes"]]]]);
    }
  });

  it("a choice option matches", () => {
    expect(paths(searchSettingFields(fields, "devin").fields)).toEqual(["ai"]);
  });

  it("a group's own title keeps all its fields", () => {
    const result = searchSettingFields(fields, "schedule");
    expect(result.fields).toEqual([fields[0]]);
    expect(result.count).toBe(1);
    // So does its description, though no field's own text holds the words.
    expect(searchSettingFields(fields, "pull request").fields).toEqual([fields[1]]);
  });

  it("an empty or blank query returns everything", () => {
    for (const query of ["", "   "]) {
      const result = searchSettingFields(fields, query);
      expect(result.fields).toEqual(fields);
      expect(result.count).toBe(total);
      expect(result.total).toBe(total);
      expect(result.words).toEqual([]);
    }
  });

  it("punctuation is literal", () => {
    expect(searchSettingFields(fields, "(").count).toBe(0);
    expect(paths(searchSettingFields(fields, ".").fields)).toEqual([
      ["schedule", ["schedule.days"]],
      ["review", ["review.timeout_minutes", "review.parallel"]],
    ]);
  });
});
