import { fireEvent, screen } from "@testing-library/dom";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFeedback, FEEDBACK_SLOW_MS, FeedbackLine, type FeedbackLineProps } from "./Feedback";
import { CallError } from "./plugin-page/protocol";
import { axeViolations, render } from "./test/render";

type Feedback = ReturnType<typeof createFeedback>;

/** A feedback and its line, with Dismiss and `held` as given. */
function draw(props: Omit<FeedbackLineProps, "line"> = {}) {
  let feedback!: Feedback;
  render(() => {
    feedback = createFeedback();
    return <FeedbackLine line={feedback.line()} {...props} />;
  });
  return feedback;
}

describe("createFeedback and FeedbackLine", () => {
  afterEach(() => vi.useRealTimers());

  it("says the pending words at once, adds still working after 10 s, takes progress, and then says what the call did, all in one status drawn empty from the start", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const feedback = draw();
    // A screen reader may skip a status that arrives together with its words.
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    let finish!: () => void;
    const ran = feedback.run("Removing 8 runs…", () => new Promise((resolve) => (finish = () => resolve({ text: "Removed 8 runs." }))));
    flush();
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(/^Removing 8 runs…$/);
    expect(status).not.toHaveAttribute("aria-busy");
    expect([feedback.pending(), feedback.busy()]).toEqual([true, true]);
    // A second press while the call runs runs nothing.
    expect(await feedback.run("Again", async () => ({ text: "no" }))).toBe(false);
    feedback.progress("Removing 8 runs… 3 of 8 done");
    vi.advanceTimersByTime(FEEDBACK_SLOW_MS);
    flush();
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(/^Removing 8 runs… 3 of 8 done still working$/);
    finish();
    expect(await ran).toBe(true);
    flush();
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toBeInTheDocument();
    expect(status).toHaveTextContent(/^Removed 8 runs\.$/);
    expect(feedback.busy()).toBe(false);
    feedback.progress("ignored");
    flush();
    expect(status).toHaveTextContent(/^Removed 8 runs\.$/);
  });

  it("says why a call threw after Failed:, keeping its lines, and Dismiss clears it", async () => {
    const onDismiss = vi.fn();
    const feedback = draw({ onDismiss: () => (onDismiss(), feedback.clear()) });
    await feedback.run("Installing…", async () => {
      throw new CallError("skill-install: no such arm\nrun experiment-status first", { stage: "run", exit_code: 1 });
    });
    flush();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Failed: skill-install: no such arm\nrun experiment-status first");
    expect(await axeViolations()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    flush();
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says a cancelled confirmation in the host's words, as no failure", async () => {
    const feedback = draw();
    await feedback.run("Installing…", async () => {
      throw new CallError("Nothing ran: the confirmation was cancelled.", { stage: "cancelled" });
    });
    flush();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/^Nothing ran: the confirmation was cancelled\.$/);
  });

  it("shows a follow-up such as Undo, off while held, and says nothing for a call that returns no words", async () => {
    const undo = vi.fn();
    const feedback = draw({ held: true });
    await feedback.run("Parking…", async () => ({ text: "Parked 2 reviews.", follow: { label: "Undo", run: undo } }));
    flush();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
    await feedback.run("Saving…", async () => ({}));
    flush();
    expect(feedback.line()).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws a line the app keeps, such as both what worked and what failed", async () => {
    render(() => <FeedbackLine line={{ text: "Moved 3 reviews.", failed: "acme/widgets#7: not found" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Moved 3 reviews.");
    expect(screen.getByRole("alert")).toHaveTextContent("Failed: acme/widgets#7: not found");
    expect(await axeViolations()).toEqual([]);
  });
});
