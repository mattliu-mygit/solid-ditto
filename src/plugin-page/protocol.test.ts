import { describe, expect, it } from "vitest";
import { allowedUrl, callArgsRefusal, confirmFlagsRefusal, MAX_CALL_ARGS, MAX_CALL_ARGS_LENGTH, readHostMessage, readPageMessage } from "./protocol";

describe("page protocol 2", () => {
  it("reads a host message only at version 2 with exactly its type's fields", () => {
    const good = [
      { version: 2, type: "result", reply_to: 3, json: { format: 1, runs: [], truncated: false } },
      { version: 2, type: "result", reply_to: 4, json: "Deleted run-1.\n" },
      { version: 2, type: "result", reply_to: 5, json: null },
      { version: 2, type: "error", reply_to: 3, message: "There is no run run-9." },
      { version: 2, type: "error", message: "Prompting Time could not run the action." },
      { version: 2, type: "error", reply_to: 5, message: "Nothing ran: the confirmation was cancelled.", stage: "cancelled" },
      { version: 2, type: "error", reply_to: 6, message: "run-1 is Complete", stage: "preview", exit_code: 1, stderr: "run-1 is Complete\n" },
      { version: 2, type: "error", reply_to: 7, message: "half done", stage: "run", exit_code: null, stderr: "" },
      { version: 2, type: "error", reply_to: 8, message: "run's output was larger than 8 MiB", stage: "run", truncated: true },
      { version: 2, type: "open", route: "/runs/run-1" },
      { version: 2, type: "changed", files: ["runs-changed"] },
      { version: 2, type: "changed", files: null },
      { version: 2, type: "theme", mode: "light" },
      { version: 2, type: "theme", mode: "dark" },
    ];
    for (const message of good) expect(readHostMessage(message)).toEqual(message);
    for (const bad of [
      { version: 1, type: "open", route: "/runs/r" },
      { version: 2, type: "status", status: {} },
      { version: 2, type: "result", reply_to: "3", json: null },
      { version: 2, type: "result", json: null },
      { version: 2, type: "error", reply_to: 1 },
      { version: 2, type: "error", message: "m", reply_to: 1.5 },
      { version: 2, type: "error", message: "m", stage: "confirm" },
      { version: 2, type: "error", message: "m", exit_code: "1" },
      { version: 2, type: "error", message: "m", stderr: null },
      { version: 2, type: "error", message: "m", truncated: false },
      { version: 2, type: "open", route: "runs/r" },
      { version: 2, type: "open", route: "/runs/r", extra: true },
      { version: 2, type: "changed", files: [1] },
      { version: 2, type: "changed" },
      { version: 2, type: "theme", mode: "system" },
      { version: 2, type: "theme" },
      { version: 2, type: "theme", mode: "dark", extra: true },
      ["version", 2],
      "not an object",
      null,
    ]) {
      expect(readHostMessage(bad)).toBeNull();
    }
  });

  it("reads a page message as Prompting Time does before it runs anything", () => {
    const good = [
      { version: 2, type: "ready" },
      { version: 2, type: "call", id: 1, action: "run", args: ["--item", "run-1"] },
      { version: 2, type: "call", id: 2, action: "status", args: [] },
      { version: 2, type: "open_url", id: 3, url: "https://github.com/org/repo/pull/7" },
      { version: 2, type: "open_file", id: 4, path: "/Users/me/.local/state/p/runs/r1/1.png" },
      { version: 2, type: "start", id: 5 },
    ];
    for (const message of good) expect(readPageMessage(message)).toEqual(message);
    const call = good[1];
    for (const bad of [
      { ...call, version: 1 },
      { ...call, id: undefined },
      { ...call, id: 1.5 },
      { ...call, id: "1" },
      { ...call, action: "" },
      { ...call, action: 7 },
      { ...call, args: ["--item", 2] },
      { ...call, args: "--item" },
      { ...call, run_id: "r" },
      { version: 2, type: "ready", id: 1 },
      { version: 2, type: "open_url", id: 1 },
      { version: 2, type: "open_url", id: 1, url: 7 },
      { version: 2, type: "open_url", id: 1, url: "https://github.com", extra: true },
      { version: 2, type: "open_file", url: "/a.png" },
      { version: 2, type: "open_file", id: 1, path: null },
      { version: 2, type: "start" },
      { version: 2, type: "start", id: 1, plugin: "other" },
      { version: 2, type: "constructor" },
      { version: 2, type: "toString", id: 1 },
      "ready",
      null,
    ]) {
      expect(readPageMessage(bad)).toBeNull();
    }
  });

  it("refuses call arguments past Prompting Time's limits, naming the limit", () => {
    expect(callArgsRefusal([])).toBeNull();
    expect(callArgsRefusal(Array.from({ length: MAX_CALL_ARGS }, () => "a"))).toBeNull();
    expect(callArgsRefusal(Array.from({ length: MAX_CALL_ARGS + 1 }, () => "a"))).toMatch(/at most 64 arguments to one call, and this call has 65; nothing ran/);
    expect(callArgsRefusal(["a".repeat(MAX_CALL_ARGS_LENGTH)])).toBeNull();
    expect(callArgsRefusal(["a".repeat(MAX_CALL_ARGS_LENGTH), "b"])).toMatch(/at most 65536 characters of arguments to one call, and this call's arguments hold 65537; nothing ran/);
  });

  it("refuses --print and --expect from a page for a confirm action, alone or with =", () => {
    expect(confirmFlagsRefusal("send", ["--item", "t1"])).toBeNull();
    expect(confirmFlagsRefusal("send", ["--printer", "--expected"])).toBeNull();
    for (const args of [["--print"], ["--expect", "d".repeat(64)], ["--item", `--expect=${"d".repeat(64)}`], ["--print=yes"]]) {
      expect(confirmFlagsRefusal("send", args)).toBe("send asks to confirm first, so Prompting Time adds --print and --expect itself.");
    }
  });

  it("allows an https URL only of an origin page.open_urls lists exactly, and gives it normalized", () => {
    const rotom = { title: "Rotom", openUrls: ["https://github.com", "https://example.com:8443"] };
    expect(allowedUrl("https://github.com/org/repo/pull/7", rotom)).toBe("https://github.com/org/repo/pull/7");
    expect(allowedUrl("https://GitHub.com/org/a b", rotom)).toBe("https://github.com/org/a%20b");
    expect(allowedUrl("https://github.com:443/org", rotom)).toBe("https://github.com/org");
    expect(allowedUrl("https://example.com:8443/x", rotom)).toBe("https://example.com:8443/x");
    const refusals: [string, string][] = [
      ["https://gist.github.com/x", "Rotom's manifest does not list https://gist.github.com in page.open_urls, so Prompting Time did not open it."],
      ["https://example.com/x", "Rotom's manifest does not list https://example.com in page.open_urls, so Prompting Time did not open it."],
      ["https://github.com.evil.test/x", "Rotom's manifest does not list https://github.com.evil.test in page.open_urls"],
      ["http://github.com/org", "Prompting Time opens only https URLs, not http: ones."],
      ["javascript:alert(1)", "Prompting Time opens only https URLs, not javascript: ones."],
      ["github.com/org", 'Prompting Time opens only a full https URL, and "github.com/org" is not a URL.'],
      [`/${"a".repeat(300)}`, `Prompting Time opens only a full https URL, and "/${"a".repeat(199)}" is not a URL.`],
    ];
    for (const [url, refusal] of refusals) expect(() => allowedUrl(url, rotom), url).toThrow(refusal);
    expect(() => allowedUrl("https://github.com/org", { title: "Rotom", openUrls: [] })).toThrow("Rotom's manifest does not list https://github.com in page.open_urls");
  });
});
