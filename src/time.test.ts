import { describe, expect, it } from "vitest";
import { formatElapsed, formatLocalTime } from "./time";

describe("formatLocalTime", () => {
  it("writes an ISO string, milliseconds, or a Date as the reader's date and time", () => {
    const at = "2026-12-18T21:40:00Z";
    const expected = new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    expect(formatLocalTime(at)).toBe(expected);
    expect(formatLocalTime(Date.parse(at))).toBe(expected);
    expect(formatLocalTime(new Date(at))).toBe(expected);
  });

  it("gives back an unreadable string as it is, and an unreadable Date as nothing", () => {
    expect(formatLocalTime("yesterday-ish")).toBe("yesterday-ish");
    expect(formatLocalTime(new Date(Number.NaN))).toBe("");
  });
});

describe("formatElapsed", () => {
  it("says seconds under a minute, then minutes and seconds", () => {
    expect([formatElapsed(12_400), formatElapsed(185_000), formatElapsed(-5)]).toEqual(["12 s", "3 min 5 s", "0 s"]);
  });
});
