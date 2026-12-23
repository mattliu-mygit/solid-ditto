import { fireEvent, screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { ApprovalCard } from "./ApprovalCard";
import { EmptyState } from "./EmptyState";
import { ErrorNotice } from "./ErrorNotice";
import { Quote } from "./Quote";
import { Suggestions } from "./Suggestions";
import { axeViolations, render } from "../test/render";

describe("ApprovalCard", () => {
  it("is an article named by its heading, with details, actions, and a focusable status", async () => {
    let status: HTMLParagraphElement | undefined;
    render(() => (
      <ApprovalCard
        title="Run pnpm test"
        source="Codex"
        scope="Workspace"
        details={[{ term: "Requesting conversation", value: "Auth refactor" }]}
        actions={<><button type="button">Deny Run pnpm test</button><button type="button">Allow Run pnpm test</button></>}
        status="Response recorded."
        statusRef={(el) => (status = el)}
        data-approval-id="a1"
      >
        <code>pnpm test</code>
      </ApprovalCard>
    ));
    const card = screen.getByRole("article", { name: "Run pnpm test" });
    expect(card).toHaveAttribute("data-approval-id", "a1");
    expect(screen.getByRole("heading", { level: 4, name: "Run pnpm test" })).toBeInTheDocument();
    expect(screen.getByRole("term")).toHaveTextContent("Requesting conversation");
    expect(screen.getByRole("definition")).toHaveTextContent("Auth refactor");
    expect(screen.getByRole("status")).toBe(status);
    status!.focus();
    expect(document.activeElement).toBe(status);
    expect(await axeViolations()).toEqual([]);
  });
});

describe("Quote", () => {
  it("shows where the text comes from and the text as written", async () => {
    render(() => <Quote source="Selected in config.go:18">{"a\n  b"}</Quote>);
    expect(screen.getByText("Selected in config.go:18").tagName).toBe("FIGCAPTION");
    expect(document.querySelector("blockquote")!.textContent).toBe("a\n  b");
    expect(await axeViolations()).toEqual([]);
  });
});

describe("EmptyState and Suggestions", () => {
  it("offers suggested questions as buttons that call back with the item", async () => {
    const onPick = vi.fn();
    render(() => (
      <EmptyState title="No questions yet." actions={<Suggestions label="Try asking" items={["Why 18?", "Who reads it?"]} onPick={onPick} />}>
        Ask anything about this pull request.
      </EmptyState>
    ));
    expect(screen.getByText("No questions yet.")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Try asking" });
    expect(list).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Who reads it?" }));
    expect(onPick).toHaveBeenCalledWith("Who reads it?");
    expect(await axeViolations()).toEqual([]);
  });

  it("draws nothing without suggestions and renders items the app's way", () => {
    const [items, setItems] = createSignal<{ q: string }[]>([]);
    const container = render(() => <Suggestions label="Ask" showLabel={false} items={items()} onPick={() => {}} render={(item) => <em>{item.q}</em>} />);
    expect(container.textContent).toBe("");
    setItems([{ q: "Why?" }]);
    flush();
    expect(screen.getByRole("button", { name: "Why?" }).querySelector("em")).not.toBeNull();
    expect(screen.getByText("Ask")).toHaveClass("sc-visually-hidden");
  });
});

describe("ErrorNotice", () => {
  it("is an alert with its title and reason, and Retry outside the alert", async () => {
    const onRetry = vi.fn();
    render(() => <ErrorNotice title="Failed:" onRetry={onRetry}>whooper ask gave no answer.</ErrorNotice>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Failed: whooper ask gave no answer.");
    const retry = screen.getByRole("button", { name: "Retry" });
    expect(alert).not.toContainElement(retry);
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalled();
    expect(await axeViolations()).toEqual([]);
  });
});
