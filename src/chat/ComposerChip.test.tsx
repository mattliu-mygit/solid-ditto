import { fireEvent, screen, waitFor } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { PlusIcon, ShieldIcon } from "../icons";
import { ComposerChip } from "./ComposerChip";
import { axeViolations, render } from "../test/render";

const LEVELS = { auto: "Auto: the agent runs commands without asking.", ask: "Ask: the agent asks before each command." };

describe("ComposerChip", () => {
  it("switches a level on click, its name, words, and tooltip following; an icon alone is named by label", async () => {
    const onAdd = vi.fn();
    render(() => {
      const [level, setLevel] = createSignal<keyof typeof LEVELS>("auto");
      const word = () => (level() === "auto" ? "Auto" : "Ask");
      return (
        <>
          <ComposerChip icon={<PlusIcon />} label="Add context" onClick={onAdd} />
          <ComposerChip icon={<ShieldIcon />} label={`Permissions: ${word()}`} title={LEVELS[level()]} onClick={() => setLevel(level() === "auto" ? "ask" : "auto")}>
            {word()}
          </ComposerChip>
        </>
      );
    });
    const chip = screen.getByRole("button", { name: "Permissions: Auto" });
    expect(chip).toHaveTextContent(/^Auto$/);
    expect(chip).toHaveAttribute("title", LEVELS.auto);
    fireEvent.click(chip);
    await waitFor(() => expect(chip).toHaveAccessibleName("Permissions: Ask"));
    expect(chip).toHaveTextContent(/^Ask$/);
    expect(chip).toHaveAttribute("title", LEVELS.ask);
    const add = screen.getByRole("button", { name: "Add context" });
    expect(add).toHaveAttribute("title", "Add context");
    fireEvent.click(add);
    expect(onAdd).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });

  it("with items, opens a menu and reports the item picked", async () => {
    const onSelect = vi.fn();
    render(() => (
      <ComposerChip
        icon={<ShieldIcon />}
        label="Permissions: Auto"
        items={[
          { value: "auto", label: "Auto", type: "radio", checked: true },
          { value: "ask", label: "Ask", type: "radio", checked: false },
        ]}
        onSelect={onSelect}
      >
        Auto
      </ComposerChip>
    ));
    const chip = screen.getByRole("button", { name: "Permissions: Auto" });
    expect(chip).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(chip);
    await screen.findByRole("menu");
    expect(screen.getByRole("menuitemradio", { name: "Auto" })).toHaveAttribute("aria-checked", "true");
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Ask" }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledExactlyOnceWith("ask"));
  });

  it("with value, lists the items as one choice with descriptions and icons, checks the current one, and shows its icon and label", async () => {
    const items = [
      { value: "auto", label: "Auto", description: "Runs what its mode judges safe without asking", icon: ShieldIcon },
      { value: "ask", label: "Ask", description: "Asks before anything but reads", icon: PlusIcon },
    ];
    render(() => {
      const [level, setLevel] = createSignal("auto");
      return <ComposerChip items={items} value={level()} onSelect={setLevel} />;
    });
    const chip = screen.getByRole("button", { name: "Auto" });
    expect(chip.querySelector(".sc-composer-chip-text")).toHaveTextContent(/^Auto$/);
    // The current item's icon, then the text, then the chevron.
    expect(chip.querySelectorAll("svg")).toHaveLength(2);
    fireEvent.click(chip);
    await screen.findByRole("menu");
    const auto = screen.getByRole("menuitemradio", { name: /^Auto/ });
    expect(auto).toHaveAttribute("aria-checked", "true");
    expect(auto).toHaveTextContent("Runs what its mode judges safe without asking");
    expect(auto.querySelector(".pt-menu-item-icon svg")).not.toBeNull();
    expect(screen.getByRole("menuitemradio", { name: /^Ask/ })).toHaveAttribute("aria-checked", "false");
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^Ask/ }));
    await waitFor(() => expect(chip).toHaveAccessibleName("Ask"));
    expect(chip.querySelector(".sc-composer-chip-text")).toHaveTextContent(/^Ask$/);
  });

  it("with neither onClick nor items, is no button: its words with the tooltip, read as label", async () => {
    render(() => (
      <p>
        <ComposerChip icon={<ShieldIcon />} label="Permissions: Auto" title={LEVELS.auto}>
          Auto
        </ComposerChip>
        <ComposerChip title={LEVELS.ask}>Ask</ComposerChip>
      </p>
    ));
    expect(screen.queryByRole("button")).toBeNull();
    const chip = document.querySelector<HTMLElement>(".sc-composer-chip")!;
    expect(chip.tagName).toBe("SPAN");
    expect(chip).toHaveAttribute("title", LEVELS.auto);
    expect(chip).not.toHaveAttribute("tabindex");
    // A screen reader reads the label in place of the word it stands for.
    expect(screen.getByText("Permissions: Auto")).toHaveClass("sc-visually-hidden");
    expect(screen.getByText("Auto")).toHaveAttribute("aria-hidden", "true");
    const bare = document.querySelectorAll<HTMLElement>(".sc-composer-chip")[1];
    expect(bare).toHaveTextContent(/^Ask$/);
    expect(bare).toHaveAttribute("title", LEVELS.ask);
    expect(await axeViolations()).toEqual([]);
  });

  it("becomes a button when onClick arrives, and words again when it goes", () => {
    const onClick = vi.fn();
    const [canChange, setCanChange] = createSignal(false);
    render(() => (
      <ComposerChip label="Permissions: Auto" onClick={canChange() ? onClick : undefined}>
        Auto
      </ComposerChip>
    ));
    expect(screen.queryByRole("button")).toBeNull();
    setCanChange(true);
    flush();
    fireEvent.click(screen.getByRole("button", { name: "Permissions: Auto" }));
    expect(onClick).toHaveBeenCalledOnce();
    setCanChange(false);
    flush();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
