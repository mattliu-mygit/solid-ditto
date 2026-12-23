import { afterEach, describe, expect, it, vi } from "vitest";
import { ANSWER_TIMEOUT_MS, connectHost, type HostLink } from "./host";
import { CallError } from "./protocol";

/** A link the test drives: what the page posted, and deliver() for what the host sends. */
function stubLink() {
  const posted: unknown[] = [];
  const listeners = new Set<(data: unknown) => void>();
  const link: HostLink = {
    post: (message) => posted.push(message),
    listen: (receive) => {
      listeners.add(receive);
      return () => listeners.delete(receive);
    },
  };
  const deliver = (data: unknown) => {
    for (const receive of [...listeners]) receive(data);
  };
  return { link, posted, deliver, listening: () => listeners.size };
}

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.theme;
});

describe("connectHost", () => {
  it("posts ready and each request with the next id", async () => {
    const { link, posted } = stubLink();
    const host = connectHost(link);
    host.ready();
    const asked = Promise.allSettled([
      host.call("tasks"),
      host.call("task", ["--item", "t1"]),
      host.openUrl("https://github.com/org/repo/pull/7"),
      host.openFile("/state/runs/1.png"),
      host.start(),
    ]);
    expect(posted).toEqual([
      { version: 2, type: "ready" },
      { version: 2, type: "call", id: 1, action: "tasks", args: [] },
      { version: 2, type: "call", id: 2, action: "task", args: ["--item", "t1"] },
      { version: 2, type: "open_url", id: 3, url: "https://github.com/org/repo/pull/7" },
      { version: 2, type: "open_file", id: 4, path: "/state/runs/1.png" },
      { version: 2, type: "start", id: 5 },
    ]);
    host.close();
    expect((await asked).map((outcome) => outcome.status)).toEqual(["rejected", "rejected", "rejected", "rejected", "rejected"]);
  });

  it("settles each call with the answer to its own id, in whatever order the answers come", async () => {
    const { link, deliver } = stubLink();
    const host = connectHost(link);
    const first = host.call("tasks");
    const second = host.call("log");
    const opened = host.openUrl("https://github.com/x");
    deliver({ version: 2, type: "result", reply_to: 2, json: { lines: [] } });
    deliver({ version: 2, type: "result", reply_to: 3, json: null });
    deliver({ version: 2, type: "result", reply_to: 1, json: "plain text\n" });
    await expect(first).resolves.toBe("plain text\n");
    await expect(second).resolves.toEqual({ lines: [] });
    await expect(opened).resolves.toBeUndefined();
  });

  it("rejects with a CallError giving the plugin's stderr first, else the host's message", async () => {
    const { link, deliver } = stubLink();
    const host = connectHost(link);
    const refused = host.call("send", ["--item", "t1"]).catch((reason: unknown) => reason);
    const cancelled = expect(host.call("send", ["--item", "t2"])).rejects.toMatchObject({ message: "Nothing ran: the confirmation was cancelled.", failure: { stage: "cancelled" } });
    const blank = expect(host.call("send", ["--item", "t3"])).rejects.toMatchObject({ message: "send was killed", failure: { stage: "run", exit_code: null } });
    deliver({ version: 2, type: "error", reply_to: 1, message: "send exited with 1", stage: "preview", exit_code: 1, stderr: "Slack sign-in expired.\n" });
    deliver({ version: 2, type: "error", reply_to: 2, message: "Nothing ran: the confirmation was cancelled.", stage: "cancelled" });
    deliver({ version: 2, type: "error", reply_to: 3, message: "send was killed", stage: "run", exit_code: null, stderr: "  \n" });

    const error = await refused;
    expect(error).toBeInstanceOf(CallError);
    expect((error as CallError).message).toBe("Slack sign-in expired.");
    expect((error as CallError).failure).toEqual({ stage: "preview", exit_code: 1, stderr: "Slack sign-in expired.\n" });
    await cancelled;
    await blank;
  });

  it("ignores unknown types, malformed messages, and answers to no waiting request", async () => {
    const { link, deliver } = stubLink();
    const open = vi.fn();
    const host = connectHost(link, { open });
    const call = host.call("tasks");
    deliver({ version: 2, type: "status", status: {} });
    deliver({ version: 3, type: "result", reply_to: 1, json: "from the future" });
    deliver({ version: 2, type: "result", reply_to: 1, json: "x", extra: true });
    deliver({ version: 2, type: "open", route: "no-slash" });
    deliver({ version: 2, type: "result", reply_to: 99, json: "nobody asked" });
    deliver({ version: 2, type: "error", message: "Prompting Time could not run the action." });
    expect(open).not.toHaveBeenCalled();
    deliver({ version: 2, type: "result", reply_to: 1, json: "ok" });
    await expect(call).resolves.toBe("ok");
    // A second answer to the same id is dropped too.
    deliver({ version: 2, type: "error", reply_to: 1, message: "late" });
  });

  it("passes open and changed to the page, and applies the theme unless the page handles it", () => {
    const { link, deliver } = stubLink();
    const open = vi.fn();
    const changed = vi.fn();
    connectHost(link, { open, changed });
    deliver({ version: 2, type: "open", route: "/tasks/t1" });
    deliver({ version: 2, type: "changed", files: ["tasks/t1.json"] });
    deliver({ version: 2, type: "changed", files: null });
    deliver({ version: 2, type: "theme", mode: "dark" });
    expect(open).toHaveBeenCalledWith("/tasks/t1");
    expect(changed.mock.calls).toEqual([[["tasks/t1.json"]], [null]]);
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");

    const other = stubLink();
    const theme = vi.fn();
    connectHost(other.link, { theme });
    other.deliver({ version: 2, type: "theme", mode: "light" });
    expect(theme).toHaveBeenCalledWith("light");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  });

  it("gives up on openFile and start after ANSWER_TIMEOUT_MS, since an older Prompting Time never answers", async () => {
    vi.useFakeTimers();
    const { link, deliver } = stubLink();
    const host = connectHost(link);
    const file = expect(host.openFile("/state/runs/1.png")).rejects.toThrow("Prompting Time did not answer open_file in 5 s");
    const start = expect(host.start()).rejects.toThrow("Prompting Time did not answer start in 5 s");
    const call = host.call("tasks");
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    await file;
    await start;
    // A late answer goes nowhere; a call has no timeout, since an action may run for minutes.
    deliver({ version: 2, type: "result", reply_to: 1, json: null });
    deliver({ version: 2, type: "result", reply_to: 3, json: "done" });
    await expect(call).resolves.toBe("done");
  });

  it("settles openFile and start when the answer comes in time", async () => {
    vi.useFakeTimers();
    const { link, deliver } = stubLink();
    const host = connectHost(link);
    const file = expect(host.openFile("/state/runs/1.png")).resolves.toBeUndefined();
    const start = expect(host.start()).rejects.toThrow("Prompting Time did not start Rotom: Missing gh.");
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS - 1);
    deliver({ version: 2, type: "result", reply_to: 1, json: null });
    deliver({ version: 2, type: "error", reply_to: 2, message: "Prompting Time did not start Rotom: Missing gh." });
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    await file;
    await start;
  });

  it("close stops listening and rejects what still waits, and later requests", async () => {
    const { link, posted, deliver, listening } = stubLink();
    const open = vi.fn();
    const host = connectHost(link, { open });
    const waiting = host.call("tasks");
    expect(listening()).toBe(1);
    host.close();
    expect(listening()).toBe(0);
    await expect(waiting).rejects.toBeInstanceOf(CallError);
    deliver({ version: 2, type: "open", route: "/log" });
    expect(open).not.toHaveBeenCalled();
    await expect(host.call("log")).rejects.toThrow("stopped listening");
    host.ready();
    expect(posted).toHaveLength(1);
    host.close();
  });
});
