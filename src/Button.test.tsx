import { fireEvent, screen } from "@testing-library/dom";
import { describe, expect, it, vi } from "vitest";
import { Button, IconButton, shortcutText } from "./Button";
import { axeViolations, render } from "./test/render";

describe("Button and IconButton", () => {
  it("are plain buttons that never submit a form by accident", async () => {
    const onClick = vi.fn();
    render(() => (
      <form>
        <Button variant="primary" onClick={onClick}>
          Submit review
        </Button>
        <Button>Retry now</Button>
        <Button disabled>Save</Button>
        <IconButton label="Search">
          <svg aria-hidden="true" />
        </IconButton>
      </form>
    ));
    const primary = screen.getByRole("button", { name: "Submit review" });
    expect(primary).toHaveAttribute("type", "button");
    expect(primary).toHaveAttribute("data-variant", "primary");
    expect(screen.getByRole("button", { name: "Retry now" })).toHaveAttribute("data-variant", "plain");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Search" })).toHaveAttribute("title", "Search");
    fireEvent.click(primary);
    expect(onClick).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });

  it("with shortcut, sets aria-keyshortcuts and draws the platform's keys as a hint screen readers skip", async () => {
    render(() => (
      <>
        <Button shortcut="Meta+Enter Control+Enter">Send</Button>
        <Button shortcut="Shift+Alt+ArrowUp" shortcutHint="⇧⌥ Up">Move up</Button>
        <IconButton label="Search" shortcut="Meta+K Control+K">
          <svg aria-hidden="true" />
        </IconButton>
      </>
    ));
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toHaveAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");
    // jsdom reports no platform, which counts as Apple.
    const hint = send.querySelector("kbd")!;
    expect(hint).toHaveTextContent("⌘↵");
    expect(hint).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Move up" }).querySelector("kbd")).toHaveTextContent("⇧⌥ Up");
    const search = screen.getByRole("button", { name: "Search" });
    expect(search).toHaveAttribute("aria-keyshortcuts", "Meta+K Control+K");
    expect(search).toHaveAttribute("title", "Search (⌘K)");
    expect(await axeViolations()).toEqual([]);
  });

  it("keeps an aria-keyshortcuts the page passes without shortcut", () => {
    render(() => (
      <>
        <Button aria-keyshortcuts="Shift+F10">Row actions</Button>
        <IconButton label="Fold" aria-keyshortcuts="Meta+B">
          <svg aria-hidden="true" />
        </IconButton>
      </>
    ));
    expect(screen.getByRole("button", { name: "Row actions" })).toHaveAttribute("aria-keyshortcuts", "Shift+F10");
    expect(screen.getByRole("button", { name: "Row actions" }).querySelector("kbd")).toBeNull();
    expect(screen.getByRole("button", { name: "Fold" })).toHaveAttribute("aria-keyshortcuts", "Meta+B");
  });

  it("writes a shortcut's keys for the platform", () => {
    expect(shortcutText("Meta+Enter Control+Enter", true)).toBe("⌘↵");
    expect(shortcutText("Meta+Enter Control+Enter", false)).toBe("Ctrl+Enter");
    expect(shortcutText("Shift+Alt+ArrowDown", true)).toBe("⇧⌥↓");
    expect(shortcutText("Shift+Alt+ArrowDown", false)).toBe("Shift+Alt+↓");
    expect(shortcutText("Escape", false)).toBe("Esc");
    expect(shortcutText("Control+b", true)).toBe("⌃B");
    expect(shortcutText("Shift+F10", false)).toBe("Shift+F10");
  });
});
