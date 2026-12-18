import { describe, expect, it, vi } from "vitest";
import { CallError, connectHost, createFakeHost, MAX_CALL_ARGS } from "./index";

describe("createFakeHost", () => {
  it("runs a declared action with the page's args and answers with what it returns", async () => {
    const tasks = vi.fn((args: string[]) => ({ format: 1, args }));
    const fake = createFakeHost({ actions: { tasks, slow: async () => "done\n" } });
    const host = connectHost(fake);
    await expect(host.call("tasks", ["--item", "t1"])).resolves.toEqual({ format: 1, args: ["--item", "t1"] });
    await expect(host.call("slow")).resolves.toBe("done\n");
    expect(tasks).toHaveBeenCalledWith(["--item", "t1"]);
    expect(fake.calls).toEqual([
      { version: 2, type: "call", id: 1, action: "tasks", args: ["--item", "t1"] },
      { version: 2, type: "call", id: 2, action: "slow", args: [] },
    ]);
  });

  it("refuses an action the manifest doesn't declare, with nothing run", async () => {
    const host = connectHost(createFakeHost({ actions: { tasks: () => [] } }));
    for (const name of ["rm-everything", "Tasks", "constructor", "toString"]) {
      await expect(host.call(name)).rejects.toThrow(`The plugin declares no ${name} action.`);
    }
  });

  it("confirms a confirm action first, and refuses --print and --expect from the page, as Prompting Time does", async () => {
    const send = vi.fn(() => "sent\n");
    const confirm = vi.fn((_action: string, args: string[]) => args[1] === "t1");
    const host = connectHost(createFakeHost({ actions: { send }, confirmActions: ["send"], confirm }));

    await expect(host.call("send", ["--item", "t1"])).resolves.toBe("sent\n");
    await expect(host.call("send", ["--item", "t2"])).rejects.toMatchObject({ message: "Nothing ran: the confirmation was cancelled.", failure: { stage: "cancelled" } });
    for (const args of [["--item", "t1", "--expect", "d".repeat(64)], ["--print"], [`--expect=${"d".repeat(64)}`], ["--print=yes"]]) {
      await expect(host.call("send", args)).rejects.toThrow("send asks to confirm first, so Prompting Time adds --print and --expect itself.");
    }
    expect(confirm.mock.calls).toEqual([
      ["send", ["--item", "t1"]],
      ["send", ["--item", "t2"]],
    ]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("cancels every confirmation when no confirm is given", async () => {
    const send = vi.fn();
    const host = connectHost(createFakeHost({ actions: { send }, confirmActions: ["send"] }));
    await expect(host.call("send", ["--item", "t1"])).rejects.toMatchObject({ failure: { stage: "cancelled" } });
    expect(send).not.toHaveBeenCalled();
  });

  it("passes on a CallError the action throws, as Prompting Time reports a refusal", async () => {
    const host = connectHost(
      createFakeHost({
        actions: {
          send: () => {
            throw new CallError("send exited with 1", { stage: "run", exit_code: 1, stderr: "Slack sign-in expired.\n" });
          },
          broken: () => {
            throw new Error("no such task");
          },
        },
      }),
    );
    await expect(host.call("send")).rejects.toMatchObject({ message: "Slack sign-in expired.", failure: { stage: "run", exit_code: 1, stderr: "Slack sign-in expired.\n" } });
    await expect(host.call("broken")).rejects.toMatchObject({ message: "no such task", failure: {} });
  });

  it("refuses a call past the argument limits before running it", async () => {
    const tasks = vi.fn();
    const host = connectHost(createFakeHost({ actions: { tasks } }));
    await expect(host.call("tasks", Array.from({ length: MAX_CALL_ARGS + 1 }, () => "a"))).rejects.toThrow("at most 64 arguments");
    expect(tasks).not.toHaveBeenCalled();
  });

  it("opens the route on ready, sends what the test sends, and answers open_url, open_file, and start", async () => {
    const fake = createFakeHost({ actions: {}, openOnReady: "/tasks/t1" });
    const open = vi.fn();
    const changed = vi.fn();
    const theme = vi.fn();
    const host = connectHost(fake, { open, changed, theme });
    host.ready();
    expect(open).toHaveBeenCalledWith("/tasks/t1");
    fake.send({ type: "changed", files: null });
    fake.send({ type: "theme", mode: "dark" });
    expect(changed).toHaveBeenCalledWith(null);
    expect(theme).toHaveBeenCalledWith("dark");

    await expect(host.openUrl("https://github.com/org/repo/pull/7")).resolves.toBeUndefined();
    await expect(host.openFile("/state/runs/1.png")).resolves.toBeUndefined();
    await expect(host.start()).resolves.toBeUndefined();
    expect(fake.calls.map((message) => message.type)).toEqual(["ready", "open_url", "open_file", "start"]);

    host.close();
    fake.send({ type: "open", route: "/log" });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("drops what doesn't fit protocol 2, and copies messages as postMessage does", async () => {
    const fake = createFakeHost({ actions: { echo: (args) => args } });
    fake.post({ version: 2, type: "call", id: 1, action: "echo" });
    fake.post({ version: 1, type: "ready" });
    expect(fake.calls).toEqual([]);

    const args = ["a"];
    const host = connectHost(fake);
    const echoed = host.call("echo", args);
    args.push("b");
    await expect(echoed).resolves.toEqual(["a"]);
    expect(() => fake.post({ version: 2, type: "call", id: 9, action: "echo", args: [() => 1] })).toThrow();
  });
});
