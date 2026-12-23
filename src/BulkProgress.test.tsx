import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, it, vi } from "vitest";
import { BulkProgress } from "./BulkProgress";
import { axeViolations, render } from "./test/render";

describe("BulkProgress", () => {
  it("names the current item, draws its real progress with the caller's words, and stops", async () => {
    const onStop = vi.fn();
    const [freed, setFreed] = createSignal(61);
    const [stopping, setStopping] = createSignal(false);
    render(() => (
      <BulkProgress title="Cleaning 1 of 2" item="repos/widgets/target" value={freed()} max={150} detail={`${freed()} of 150 GiB freed`} onStop={onStop} stopping={stopping()} />
    ));
    const bar = screen.getByRole("progressbar", { name: "repos/widgets/target" });
    expect(bar).toHaveAttribute("aria-valuenow", "61");
    expect(bar).toHaveAttribute("aria-valuemax", "150");
    expect(bar).toHaveAttribute("aria-valuetext", "61 of 150 GiB freed");
    expect((bar.querySelector(".pt-bulk-fill") as HTMLElement).style.inlineSize).toMatch(/^40\.6/);
    expect(screen.getByText("Cleaning 1 of 2")).toBeInTheDocument();
    setFreed(90);
    flush();
    expect(bar).toHaveAttribute("aria-valuenow", "90");
    expect((bar.querySelector(".pt-bulk-fill") as HTMLElement).style.inlineSize).toBe("60%");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledOnce();
    setStopping(true);
    flush();
    expect(screen.getByRole("button", { name: "Stopping…" })).toBeDisabled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(await axeViolations()).toEqual([]);
  });

  it("draws no fill when the work reports no progress", () => {
    render(() => <BulkProgress title="Removing 1 of 1" item="docker volume pg-data" />);
    const bar = screen.getByRole("progressbar", { name: "docker volume pg-data" });
    expect(bar).not.toHaveAttribute("aria-valuenow");
    expect(bar).toHaveAttribute("data-indeterminate");
    expect(bar.querySelector(".pt-bulk-fill")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("replaces the progress with a summary in a status that stays until Dismiss", async () => {
    const [summary, setSummary] = createSignal<JSX.Element | undefined>(undefined);
    const onDismiss = vi.fn(() => setSummary(undefined));
    render(() => <BulkProgress title="Cleaning 3 of 3" item=".cache/uv" value={0.5} summary={summary()} onDismiss={onDismiss} />);
    const status = screen.getByRole("status");
    setSummary(
      <>
        2 deleted · 1 failed: permission denied on <code>…/target/debug</code>
      </>,
    );
    flush();
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent("2 deleted · 1 failed: permission denied on …/target/debug");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    flush();
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(status).toBeEmptyDOMElement();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});
