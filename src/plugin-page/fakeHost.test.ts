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
      ["send", ["--item", "t1"], undefined],
      ["send", ["--item", "t2"], undefined],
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

  it("sends the theme and then the route on ready, sends what the test sends, and answers open_url, open_file, and start", async () => {
    const fake = createFakeHost({ actions: {}, theme: "dark", openOnReady: "/tasks/t1", openUrls: ["https://github.com"], openFiles: ["/state/runs"] });
    const heard: string[] = [];
    const open = vi.fn((route: string) => heard.push(route));
    const changed = vi.fn();
    const theme = vi.fn((mode: string) => heard.push(mode));
    const host = connectHost(fake, { open, changed, theme });
    host.ready();
    expect(heard).toEqual(["dark", "/tasks/t1"]);
    fake.send({ type: "changed", files: null });
    fake.send({ type: "theme", mode: "light" });
    expect(changed).toHaveBeenCalledWith(null);
    expect(theme).toHaveBeenLastCalledWith("light");

    await expect(host.openUrl("https://github.com/org/repo/pull/7")).resolves.toBeUndefined();
    await expect(host.openFile("/state/runs/1.png")).resolves.toBeUndefined();
    await expect(host.start()).resolves.toBeUndefined();
    expect(fake.calls.map((message) => message.type)).toEqual(["ready", "open_url", "open_file", "start"]);

    host.close();
    fake.send({ type: "open", route: "/log" });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("confirms a confirm action with what its --print printed, and refuses at stage preview when --print refuses", async () => {
    const send = vi.fn(() => "sent\n");
    const preview = vi.fn((_action: string, args: string[]) => {
      if (args[1] === "t2") throw new CallError("send: nothing to send for t2", { exit_code: 12, stderr: "send: nothing to send for t2\n" });
      if (args[1] === "t3") throw new Error("send: t3 is gone");
      return { to: "#general", text: `about ${args[1]}` };
    });
    const confirm = vi.fn(() => true);
    const host = connectHost(createFakeHost({ actions: { send }, confirmActions: ["send"], preview, confirm }));

    await expect(host.call("send", ["--item", "t1"])).resolves.toBe("sent\n");
    expect(confirm).toHaveBeenCalledWith("send", ["--item", "t1"], { to: "#general", text: "about t1" });
    await expect(host.call("send", ["--item", "t2"])).rejects.toMatchObject({
      message: "send: nothing to send for t2",
      failure: { stage: "preview", exit_code: 12, stderr: "send: nothing to send for t2\n" },
    });
    await expect(host.call("send", ["--item", "t3"])).rejects.toMatchObject({ message: "send: t3 is gone", failure: { stage: "preview" } });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("names the plugin's title in its refusals, as Prompting Time does", async () => {
    const host = connectHost(createFakeHost({ actions: {}, title: "Rotom" }));
    await expect(host.call("tasks")).rejects.toThrow("Rotom declares no tasks action.");
    await expect(host.openUrl("https://github.com/org/repo")).rejects.toThrow("Rotom's manifest does not list https://github.com in page.open_urls, so Prompting Time did not open it.");
    await expect(host.openFile("/state/runs/1.png")).rejects.toThrow("Rotom's manifest lists no folder in page.open_files, so Prompting Time opens no file for its page.");
  });

  it("opens only an https URL of an origin page.open_urls lists, as Prompting Time does", async () => {
    const opened: string[] = [];
    const host = connectHost(createFakeHost({ actions: {}, openUrls: ["https://github.com"], openUrl: (url) => void opened.push(url) }));
    await expect(host.openUrl("https://github.com/org/repo/pull/7")).resolves.toBeUndefined();
    await expect(host.openUrl("https://gist.github.com/x")).rejects.toThrow("The plugin's manifest does not list https://gist.github.com in page.open_urls, so Prompting Time did not open it.");
    await expect(host.openUrl("http://github.com/org")).rejects.toThrow("Prompting Time opens only https URLs, not http: ones.");
    await expect(host.openUrl("github.com/org")).rejects.toThrow('Prompting Time opens only a full https URL, and "github.com/org" is not a URL.');
    expect(opened).toEqual(["https://github.com/org/repo/pull/7"]);
  });

  it("opens only an image or PDF inside a folder page.open_files names, as Prompting Time does", async () => {
    const opened: string[] = [];
    const host = connectHost(createFakeHost({ actions: {}, openFiles: ["/state/runs"], openFile: (path) => void opened.push(path) }));
    await expect(host.openFile("/state/runs/r1/description/1.PNG")).resolves.toBeUndefined();
    await expect(host.openFile("/state/runs/r1/report.pdf")).resolves.toBeUndefined();
    await expect(host.openFile("/state/config.png")).rejects.toThrow("/state/config.png is outside the folders The plugin's manifest lists in page.open_files");
    await expect(host.openFile("/state/runs/../config.png")).rejects.toThrow("is outside the folders");
    await expect(host.openFile("/state/runsx/1.png")).rejects.toThrow("is outside the folders");
    await expect(host.openFile("runs/r1/1.png")).rejects.toThrow("Prompting Time opens a file only by its absolute path, and runs/r1/1.png is not one.");
    await expect(host.openFile("/state/runs/r1/notes.md")).rejects.toThrow("Prompting Time opens only images and PDFs (png, jpg, jpeg, gif, webp, avif, heic, tif, tiff, bmp, pdf), and /state/runs/r1/notes.md is not one.");
    expect(opened).toEqual(["/state/runs/r1/description/1.PNG", "/state/runs/r1/report.pdf"]);
  });

  it("answers open_url, open_file, and start once the test's handler settles, with its error when it fails", async () => {
    vi.useFakeTimers();
    let finish = () => {};
    const host = connectHost(
      createFakeHost({
        actions: {},
        openUrls: ["https://github.com"],
        openFiles: ["/state/runs"],
        openUrl: () => new Promise<void>((done) => (finish = done)),
        openFile: () => new Promise(() => {}),
        start: () => {
          throw new Error("Prompting Time did not start Rotom: Missing gh.");
        },
      }),
    );
    let urlOpened = false;
    let fileSettled = false;
    const url = host.openUrl("https://github.com/org").then(() => (urlOpened = true));
    const file = host.openFile("/state/runs/1.png").finally(() => (fileSettled = true));
    await expect(host.start()).rejects.toThrow("Prompting Time did not start Rotom: Missing gh.");
    // The page waits for the answer however long the handler takes; only close gives up.
    await vi.advanceTimersByTimeAsync(60_000);
    expect([urlOpened, fileSettled]).toEqual([false, false]);
    finish();
    await url;
    expect(urlOpened).toBe(true);
    host.close();
    await expect(file).rejects.toThrow("stopped listening");
    vi.useRealTimers();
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
