import { fireEvent, screen, waitFor } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Menu } from "./Menu";
import { axeRuleViolations, axeViolations, render } from "./test/render";

/**
 * A window `height` pixels tall, 800 wide, with the menu's button from `top` to `top + 30`, and each
 * menu list 400 pixels tall: jsdom lays nothing out, so Floating UI measures these.
 */
function windowOf(height: number, top: number) {
  // Floating UI watches a measured button for layout shifts.
  vi.stubGlobal("IntersectionObserver", class {
    observe() {}
    disconnect() {}
  });
  const html = document.documentElement;
  vi.spyOn(html, "clientHeight", "get").mockReturnValue(height);
  vi.spyOn(html, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(height);
  vi.spyOn(window, "innerWidth", "get").mockReturnValue(800);
  const button = { x: 10, y: top, top, left: 10, right: 110, bottom: top + 30, width: 100, height: 30 };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return DOMRect.fromRect(this.getAttribute("aria-haspopup") ? button : { x: 0, y: 0, width: 0, height: 0 });
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.matches("[data-part=positioner]") ? 400 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.matches("[data-part=positioner]") ? 200 : 0;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
});

const items = [
  { value: "rerun", label: "Re-run review" },
  { value: "skip", label: "Skip PR" },
  { value: "logs", label: "Open logs", disabled: true },
];

describe("Menu", () => {
  it("opens from its button, moves with the arrow keys, and runs the chosen item", async () => {
    const onSelect = vi.fn();
    render(() => <Menu label="More actions" icon={<svg />} items={items} onSelect={onSelect} />);
    const trigger = screen.getByRole("button", { name: "More actions" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    trigger.focus();
    fireEvent.click(trigger);
    const list = await screen.findByRole("menu", { name: "More actions" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Open logs" })).toHaveAttribute("aria-disabled", "true");
    expect(await axeViolations()).toEqual([]);

    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Skip PR" })).toHaveAttribute("data-highlighted"));
    fireEvent.keyDown(list, { key: "Enter" });
    await waitFor(() => expect(onSelect).toHaveBeenCalledExactlyOnceWith("skip"));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes on Escape and returns focus to its button", async () => {
    const onSelect = vi.fn();
    render(() => <Menu label="More actions" icon={<svg />} items={items} onSelect={onSelect} />);
    const trigger = screen.getByRole("button", { name: "More actions" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("keeps its rows when the caller rebuilds the same items", async () => {
    const [current, setCurrent] = createSignal(items);
    render(() => <Menu label="More actions" icon={<svg />} items={current()} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    const row = await screen.findByRole("menuitem", { name: "Skip PR" });
    setCurrent(items.map((item) => ({ ...item })));
    flush();
    expect(screen.getByRole("menuitem", { name: "Skip PR" })).toBe(row);
  });

  it("draws radio choices as menuitemradio with the chosen one checked", async () => {
    const [chosen, setChosen] = createSignal("all");
    const statuses = ["all", "failed"].map((value) => ({ value, label: value === "all" ? "All statuses" : "Failed" }));
    render(() => (
      <Menu
        label="Filter"
        icon={<svg />}
        items={statuses.map((status) => ({ ...status, type: "radio" as const, checked: status.value === chosen() }))}
        onSelect={setChosen}
      />
    ));
    const trigger = screen.getByRole("button", { name: "Filter" });
    fireEvent.click(trigger);
    expect(await screen.findByRole("menuitemradio", { name: "All statuses" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Failed" })).toHaveAttribute("aria-checked", "false");
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Failed" }));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(chosen()).toBe("failed");
    fireEvent.click(trigger);
    expect(await screen.findByRole("menuitemradio", { name: "Failed" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "All statuses" })).toHaveAttribute("aria-checked", "false");
  });

  it("shows text with a chevron instead of an icon, named by the text, with radio choices", async () => {
    const onSelect = vi.fn();
    render(() => (
      <Menu
        label="Reviews of this pull request"
        text="Review 2 · abc1234"
        items={[{ value: "2", label: "Review 2 · abc1234", type: "radio", checked: true }, { value: "1", label: "Review 1 · 0f1e2d3", type: "radio", checked: false }]}
        onSelect={onSelect}
      />
    ));
    const trigger = screen.getByRole("button", { name: "Review 2 · abc1234" });
    expect(trigger).toHaveAttribute("title", "Reviews of this pull request");
    fireEvent.click(trigger);
    await screen.findByRole("menu", { name: "Review 2 · abc1234" });
    expect(screen.getByRole("menuitemradio", { name: "Review 2 · abc1234" })).toHaveAttribute("aria-checked", "true");
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Review 1 · 0f1e2d3" }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledExactlyOnceWith("1"));
  });

  it("shows a switch's description under its label, and stays open after a choice when asked to", async () => {
    const onSelect = vi.fn();
    const switches = [{ value: "since", label: "Changes since you last looked", description: "New commits since you last read this PR.", type: "checkbox" as const, checked: true }];
    render(() => <Menu label="Views" text="Views" items={switches} closeOnSelect={false} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Views/ }));
    const item = await screen.findByRole("menuitemcheckbox", { name: /^Changes since you last looked/ });
    expect(item).toHaveAttribute("aria-checked", "true");
    expect(item).toHaveTextContent("New commits since you last read this PR.");
    fireEvent.click(item);
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("since"));
    expect(screen.getByRole("menu", { name: "Views" })).toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });

  it("opens on the button's side with more room, no taller than that room less 8 pixels", async () => {
    // Below a button 500 pixels down a 600-pixel window are 54 pixels, less the 8-pixel gap and the
    // 8-pixel margin; above it, 484: the 400-pixel list goes above.
    windowOf(600, 500);
    render(() => <Menu label="More actions" icon={<svg />} items={items} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    const list = await screen.findByRole("menu");
    const positioner = list.parentElement!;
    await waitFor(() => expect(list).toHaveAttribute("data-placement", "top-start"));
    await waitFor(() => expect(positioner.style.getPropertyValue("--available-height")).toBe("484px"));
  });

  it("in a window too short for the list either way, opens where there is more room and scrolls there", async () => {
    // A 300-pixel window with the button 100 pixels down: 154 pixels below it, 84 above.
    windowOf(300, 100);
    render(() => <Menu label="More actions" icon={<svg />} items={items} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    const list = await screen.findByRole("menu");
    await waitFor(() => expect(list.parentElement!.style.getPropertyValue("--available-height")).toBe("154px"));
    expect(list).toHaveAttribute("data-placement", "bottom-start");
  });

  it("scrolls its checked item into view each time it opens", async () => {
    const shown = vi.fn();
    // jsdom has no scrollIntoView.
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      shown(this.textContent);
    };
    const choices = ["Newest", "Oldest", "Largest"].map((label) => ({ value: label, label, type: "radio" as const, checked: label === "Largest" }));
    render(() => <Menu label="Sort" text="Sort" items={choices} onSelect={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: /Sort/ });
    fireEvent.click(trigger);
    await waitFor(() => expect(shown).toHaveBeenCalledExactlyOnceWith("Largest"));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    fireEvent.click(trigger);
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(2));
  });

  it("draws its open list inside the landmark its button is in, for axe's region rule", async () => {
    render(() => (
      <main>
        <Menu label="Add plugin" icon={<span>+</span>} items={items} onSelect={() => {}} />
      </main>
    ));
    fireEvent.click(screen.getByRole("button", { name: "Add plugin" }));
    await screen.findByRole("menu");
    await waitFor(() => expect(screen.getByRole("menu").closest("main")).not.toBeNull());
    expect(await axeRuleViolations(["region"])).toEqual([]);
  });

  it("takes its trigger out of the Tab order with tabIndex -1, for a row that opens it with Shift+F10", () => {
    render(() => (
      <>
        <Menu label="Row actions" icon={<span>⋯</span>} items={items} onSelect={() => {}} tabIndex={-1} />
        <Menu label="Version" text="v2" items={items} onSelect={() => {}} tabIndex={-1} />
        <Menu label="More actions" icon={<span>⋯</span>} items={items} onSelect={() => {}} />
      </>
    ));
    expect(screen.getByRole("button", { name: "Row actions" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("button", { name: "v2" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("button", { name: "More actions" })).not.toHaveAttribute("tabindex");
  });

  it("takes an icon or text for its trigger, not both", () => {
    // Checked by the type checker; the test only names the case.
    // @ts-expect-error: a trigger is an icon button or a text button.
    const both = () => <Menu label="More actions" icon={<svg />} text="More" items={[]} onSelect={vi.fn()} />;
    expect(both).toBeTypeOf("function");
  });
});
