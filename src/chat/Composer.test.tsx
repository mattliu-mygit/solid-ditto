import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Composer, type ComposerProps } from "./Composer";
import { axeViolations, render } from "../test/render";

/** A composer whose text lives in a signal, as an app keeps it. */
function setup(props: Partial<ComposerProps> = {}, initial = "") {
  const [text, setText] = createSignal(initial);
  const onSubmit = vi.fn();
  render(() => <Composer value={text()} onInput={setText} onSubmit={onSubmit} {...props} />);
  const box = screen.getByRole("textbox", { name: props.fieldLabel ?? "Message" });
  const type = (value: string) => {
    fireEvent.input(box, { target: { value } });
    flush();
  };
  return { box, type, onSubmit, text };
}

describe("Composer", () => {
  it("is a labeled region whose send button turns on with text", async () => {
    const { type } = setup({ label: "Ask about this PR", fieldLabel: "Question" });
    expect(screen.getByRole("region", { name: "Ask about this PR" })).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    type("  ");
    expect(send).toBeDisabled();
    type("Why 18?");
    expect(send).toBeEnabled();
    expect(await axeViolations()).toEqual([]);
  });

  it("with sendKey enter: Enter sends, Shift+Enter doesn't, ⌘↵ does, and neither a held key nor an IME's Enter sends", () => {
    const { box, type, onSubmit } = setup();
    type("hi");
    expect(fireEvent.keyDown(box, { key: "Enter", shiftKey: true })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: "Enter", repeat: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true, shiftKey: true })).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("with sendKey mod-enter: Enter is a newline, and ⌘↵ or Ctrl+Enter sends", () => {
    const { box, type, onSubmit } = setup({ sendKey: "mod-enter", submitLabel: "Ask" });
    type("hi");
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Ask" })).toBeInTheDocument();
  });

  it("doesn't send an empty box from the key, nor while disabled", () => {
    const { box, onSubmit } = setup();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    const second = setup({ disabled: true, fieldLabel: "Second" }, "text");
    fireEvent.keyDown(second.box, { key: "Enter" });
    expect(second.onSubmit).not.toHaveBeenCalled();
  });

  it("sends from the button and calls the app's key handler first, which can take the key", () => {
    const keys: string[] = [];
    const { box, type, onSubmit } = setup({
      onKeyDown: (event) => {
        keys.push(event.key);
        if (event.key === "ArrowUp") event.preventDefault();
        if (event.key === "Enter" && event.altKey === false && event.shiftKey === false && event.metaKey) event.preventDefault();
      },
    });
    type("hi");
    fireEvent.keyDown(box, { key: "ArrowUp" });
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(keys).toEqual(["ArrowUp", "Enter"]);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("while running with text, shows the button that queues beside Stop, both usable at once, so a message can queue while an answer runs", () => {
    const onStop = vi.fn();
    const onQueue = vi.fn();
    const { type, onSubmit } = setup({ running: true, onStop, onQueue, stopLabel: "Interrupt Codex", queueLabel: "Queue for Codex" });
    type("next question");
    fireEvent.click(screen.getByRole("button", { name: "Interrupt Codex" }));
    fireEvent.click(screen.getByRole("button", { name: "Queue for Codex" }));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("describes the box with the reason it can't send, and hides the box for a preview", () => {
    const [hidden, setHidden] = createSignal(false);
    render(() => (
      <Composer value="x" onInput={() => {}} onSubmit={() => {}} submitDisabled disabledReason="Codex can't be steered now." fieldHidden={hidden()} top={hidden() ? <p>Preview</p> : undefined} />
    ));
    const box = screen.getByRole("textbox", { name: "Message" });
    expect(box).toHaveAccessibleDescription("Codex can't be steered now.");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    setHidden(true);
    flush();
    expect(box).not.toBeVisible();
    expect(screen.getByText("Preview")).toBeInTheDocument();
  });

  it("grows the box with its text", () => {
    const { box, type } = setup();
    box.style.border = "1px solid";
    Object.defineProperty(box, "scrollHeight", { configurable: true, get: () => ((box as HTMLTextAreaElement).value.split("\n").length * 20) });
    type("one\ntwo\nthree");
    expect(box.style.height).toBe("62px");
  });

  it("reads the box's borders once however much is typed, and nothing at all while the box is empty", () => {
    const styles = vi.spyOn(window, "getComputedStyle");
    const { box, type } = setup();
    expect(box.style.height).toBe("");
    Object.defineProperty(box, "scrollHeight", { configurable: true, get: () => ((box as HTMLTextAreaElement).value.split("\n").length * 20) });
    // Only the box's first draw: getByRole reads styles itself to find the box.
    styles.mockClear();
    type("one");
    type("one\ntwo");
    type("one\ntwo\nthree");
    expect(styles.mock.calls.filter(([element]) => element === box)).toHaveLength(1);
    type("");
    // An empty box takes the height of its rows from CSS, with nothing read.
    expect(box.style.height).toBe("");
    expect(styles.mock.calls.filter(([element]) => element === box)).toHaveLength(1);
    styles.mockRestore();
  });

  it("while running with onSteer and onQueue: Enter and the send button steer, ⌘↵ queues, and a hint under the box says so", async () => {
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const { box, type, onSubmit } = setup({ running: true, onSteer, onQueue });
    expect(screen.queryByText("Enter steers · ⌘↵ queues")).toBeNull();
    type("Try the other config file");
    expect(screen.getByText("Enter steers · ⌘↵ queues")).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription("Enter steers · ⌘↵ queues");
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(false);
    expect(onSteer).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true })).toBe(false);
    expect(fireEvent.keyDown(box, { key: "Enter", ctrlKey: true })).toBe(false);
    expect(onQueue).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Queue" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Steer" }));
    expect(onSteer).toHaveBeenCalledTimes(2);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await axeViolations()).toEqual([]);
  });

  it("while running, Tab and Shift+Tab move the focus, Shift+Enter is a newline, and neither an IME's key nor a held key steers or queues", () => {
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const { box, type } = setup({ running: true, onSteer, onQueue });
    type("x");
    expect(fireEvent.keyDown(box, { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Tab", shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Enter", shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Enter", shiftKey: true, metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Enter", isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Enter", keyCode: 229 })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true, isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Enter", repeat: true })).toBe(false);
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true, repeat: true })).toBe(false);
    expect(onSteer).not.toHaveBeenCalled();
    expect(onQueue).not.toHaveBeenCalled();
  });

  it("with sendWhileRunning queue: Enter and the send button queue, and ⌘↵ steers", () => {
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const { box } = setup({ running: true, onSteer, onQueue, sendWhileRunning: "queue" }, "Then run the tests");
    expect(screen.getByText("Enter queues · ⌘↵ steers")).toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onQueue).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onSteer).toHaveBeenCalledTimes(1);
    const [queue] = screen.getAllByRole("button");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(queue).toHaveAccessibleName("Queue");
    expect(queue).toHaveAttribute("type", "submit");
    fireEvent.click(queue);
    expect(onQueue).toHaveBeenCalledTimes(2);
  });

  it("while running with only onQueue: Enter and the one button queue, ⌘↵ queues too, and Tab moves the focus", () => {
    const onQueue = vi.fn();
    const { box, type, onSubmit } = setup({ running: true, onQueue });
    type("Does a test read it?");
    expect(screen.getByText("Enter queues")).toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onQueue).toHaveBeenCalledTimes(2);
    expect(fireEvent.keyDown(box, { key: "Tab" })).toBe(true);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Queue" }));
    expect(onQueue).toHaveBeenCalledTimes(3);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("while running with only onSteer: Enter steers under the app's label, and Tab moves the focus", () => {
    const onSteer = vi.fn();
    const { box, type } = setup({ running: true, onSteer, steerLabel: "Steer Codex" });
    type("Stop editing tests");
    expect(screen.getByText("Enter steers")).toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSteer).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(box, { key: "Tab" })).toBe(true);
    expect(screen.getByRole("button", { name: "Steer Codex" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Queue" })).toBeNull();
  });

  it("with mod-enter: ⌘↵ steers, ⌘⇧↵ queues, Enter is a newline, and queueing works while steering is off", () => {
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const { box } = setup({ running: true, onSteer, onQueue, submitDisabled: true, sendKey: "mod-enter" }, "Is 18 documented?");
    expect(screen.getByText("⌘↵ steers · ⌘⇧↵ queues")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Steer" })).toBeDisabled();
    expect(fireEvent.keyDown(box, { key: "Enter" })).toBe(true);
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onSteer).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true, shiftKey: true })).toBe(false);
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true, shiftKey: true });
    expect(onQueue).toHaveBeenCalledTimes(2);
    expect(fireEvent.keyDown(box, { key: "Enter", shiftKey: true })).toBe(true);
    expect(onQueue).toHaveBeenCalledTimes(2);
    const second = setup({ running: true, onSteer, onQueue, runningHint: "Enter steers Codex now", fieldLabel: "Second" }, "x");
    expect(second.box).toHaveAccessibleDescription("Enter steers Codex now");
  });

  it("with mod-enter and nothing to steer or queue, ⌘⇧↵ stays a newline", () => {
    const { box, onSubmit } = setup({ sendKey: "mod-enter" }, "hi");
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true, shiftKey: true })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Esc in the box presses Stop, keeps the text, and marks the key handled; the hint says so", () => {
    const onStop = vi.fn();
    const onSteer = vi.fn();
    const { box, text } = setup({ running: true, onSteer, onQueue: () => {}, onStop }, "Wait");
    expect(screen.getByText("Enter steers · ⌘↵ queues · Esc stops")).toBeInTheDocument();
    expect(fireEvent.keyDown(box, { key: "Escape" })).toBe(false);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(text()).toBe("Wait");
    expect(onSteer).not.toHaveBeenCalled();
    // A held Esc stops once and stays handled.
    expect(fireEvent.keyDown(box, { key: "Escape", repeat: true })).toBe(false);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("Esc stops with an empty box too, but only while running, when Stop shows", () => {
    const onStop = vi.fn();
    const { box } = setup({ running: true, onStop });
    expect(fireEvent.keyDown(box, { key: "Escape" })).toBe(false);
    expect(onStop).toHaveBeenCalledTimes(1);
    const idle = setup({ onStop, fieldLabel: "Idle" });
    // Only the running composer's Stop shows.
    expect(screen.getAllByRole("button", { name: "Stop" })).toHaveLength(1);
    expect(fireEvent.keyDown(idle.box, { key: "Escape" })).toBe(true);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("Esc does nothing and stays unhandled without Stop, with Stop off, with escapeStops false, with a modifier, or during IME composition", () => {
    const onStop = vi.fn();
    const keys = (box: HTMLElement) => fireEvent.keyDown(box, { key: "Escape" });
    expect(keys(setup({ running: true }).box)).toBe(true);
    expect(keys(setup({ running: true, onStop, stopDisabled: true, fieldLabel: "Off" }).box)).toBe(true);
    expect(keys(setup({ running: true, onStop, escapeStops: false, fieldLabel: "Opted out" }).box)).toBe(true);
    expect(screen.queryByText(/Esc stops/)).toBeNull();
    const { box } = setup({ running: true, onStop, fieldLabel: "On" });
    expect(fireEvent.keyDown(box, { key: "Escape", isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Escape", keyCode: 229 })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Escape", shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Escape", metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(box, { key: "Escape", altKey: true })).toBe(true);
    expect(onStop).not.toHaveBeenCalled();
  });

  it("the app's onKeyDown takes Esc first, as a menu on the box closes before Esc stops", () => {
    const onStop = vi.fn();
    const [menu, setMenu] = createSignal(true);
    const { box } = setup({
      running: true,
      onStop,
      onKeyDown: (event) => {
        if (event.key === "Escape" && menu()) {
          event.preventDefault();
          setMenu(false);
        }
      },
    });
    fireEvent.keyDown(box, { key: "Escape" });
    flush();
    expect(menu()).toBe(false);
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("a click on Stop or on the send button leaves the focus in the box, so it isn't lost when they go away", () => {
    const [running, setRunning] = createSignal(true);
    const onSteer = vi.fn();
    render(() => {
      const [text, setText] = createSignal("Then the docs");
      return (
        <Composer
          value={text()}
          onInput={setText}
          onSubmit={() => {}}
          running={running()}
          onSteer={onSteer}
          onQueue={() => {}}
          onStop={running() ? () => setRunning(false) : undefined}
        />
      );
    });
    const box = screen.getByRole("textbox", { name: "Message" });
    const steer = screen.getByRole("button", { name: "Steer" });
    steer.focus();
    fireEvent.click(steer);
    expect(onSteer).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(box);
    const stop = screen.getByRole("button", { name: "Stop" });
    stop.focus();
    fireEvent.click(stop);
    flush();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(document.activeElement).toBe(box);
  });

  it("when not running, steer and queue handlers change nothing: Enter sends, Tab moves the focus, and no hint shows", () => {
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const { box, type, onSubmit } = setup({ running: false, onSteer, onQueue });
    type("Why 18?");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(box, { key: "Tab" })).toBe(true);
    expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Queue" })).toBeNull();
    expect(screen.queryByText(/steers|queues/)).toBeNull();
    expect(fireEvent.keyDown(box, { key: "Enter", metaKey: true })).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSteer).not.toHaveBeenCalled();
    expect(onQueue).not.toHaveBeenCalled();
  });

  it("hands the textarea to the app and marks itself busy and inert when asked", () => {
    let field: HTMLTextAreaElement | undefined;
    render(() => <Composer value="" onInput={() => {}} onSubmit={() => {}} busy inert textareaRef={(el) => (field = el)} />);
    expect(field).toBe(document.querySelector("textarea"));
    const region = document.querySelector(".sc-composer")!;
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(region.hasAttribute("inert")).toBe(true);
  });

  it("draws one icon button, Send, that turns into Stop while running, and back", async () => {
    const [running, setRunning] = createSignal(false);
    const onStop = vi.fn();
    const { box, type, onSubmit } = setup({
      placeholder: "Ask about your disk or memory…",
      get running() {
        return running();
      },
      get onStop() {
        return running() ? onStop : undefined;
      },
    });
    expect(box).toHaveAttribute("placeholder", "Ask about your disk or memory…");
    expect(box).toHaveAttribute("rows", "1");
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    type("hi");
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(onSubmit).toHaveBeenCalledOnce();

    setRunning(true);
    flush();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    const stop = screen.getByRole("button", { name: "Stop" });
    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledOnce();
    expect(box).toHaveFocus();
    expect(await axeViolations()).toEqual([]);

    setRunning(false);
    flush();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("while running with text, keeps Stop and brings back the button that steers; Enter steers and ⌘↵ queues", () => {
    const onSteer = vi.fn();
    const onQueue = vi.fn();
    const onStop = vi.fn();
    const { box, type } = setup({ running: true, onSteer, onQueue, onStop });
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Stop"]);
    type("look at /tmp too");
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Steer", "Stop"]);
    expect(box).toHaveAccessibleDescription("Enter steers · ⌘↵ queues · Esc stops");
    fireEvent.click(screen.getByRole("button", { name: "Steer" }));
    expect(onSteer).toHaveBeenCalledOnce();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSteer).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(onQueue).toHaveBeenCalledOnce();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("puts the toolbar left of the send button, inside the box, and a click on the box's empty space focuses the text box", () => {
    const { box } = setup({ toolbar: <button type="button">Devin · Opus 5.5</button> });
    const bar = document.querySelector(".sc-composer-box .sc-composer-bar")!;
    expect([...bar.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Devin · Opus 5.5", "Send"]);
    fireEvent.click(bar);
    expect(box).toHaveFocus();
    const picker = screen.getByRole("button", { name: "Devin · Opus 5.5" });
    picker.focus();
    fireEvent.click(picker);
    expect(picker).toHaveFocus();
  });

  it("puts toolbarEnd at the row's end, just before the send button, after the toolbar", async () => {
    setup({ toolbar: <button type="button">Auto</button>, toolbarEnd: <button type="button">Claude Opus 5.5 Medium</button> });
    const bar = document.querySelector(".sc-composer-box .sc-composer-bar")!;
    expect([...bar.children].map((part) => part.className)).toEqual(["sc-composer-toolbar", "sc-composer-toolbar-end", "sc-composer-send"]);
    expect([...bar.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Auto", "Claude Opus 5.5 Medium", "Send"]);
    expect(await axeViolations()).toEqual([]);
  });
});
