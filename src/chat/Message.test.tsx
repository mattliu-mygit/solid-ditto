import { screen, within } from "@testing-library/dom";
import { describe, expect, it, vi } from "vitest";
import { Message } from "./Message";
import { Quote } from "./Quote";
import { axeViolations, render } from "../test/render";

describe("Message", () => {
  it("names each article by who wrote it, or by the label the app gives", async () => {
    render(() => (
      <>
        <Message role="user">Why 18?</Message>
        <Message role="assistant" author="Claude" meta="AI: Claude Code">Because.</Message>
        <Message role="system">Compacted.</Message>
        <Message role="assistant" label="Codex assistant message">Done.</Message>
      </>
    ));
    expect(screen.getByRole("article", { name: "Your message" })).toHaveAttribute("data-role", "user");
    expect(screen.getByRole("article", { name: "Assistant message" })).toHaveTextContent("ClaudeAI: Claude CodeBecause.");
    expect(screen.getByRole("article", { name: "Notice" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Codex assistant message" })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it("draws the context, the header actions, the actions row, and a <time>", () => {
    const at = new Date();
    at.setHours(15, 12, 0, 0);
    render(() => (
      <Message
        role="assistant"
        time={at.toISOString()}
        context={<Quote source="Selected in config.go:18">const ttl = 18</Quote>}
        headerActions={<button type="button">Copy message</button>}
        actions={<button type="button">Add as draft comment on config.go:18</button>}
        data-id="7"
      >
        The answer
      </Message>
    ));
    const article = screen.getByRole("article");
    expect(article).toHaveAttribute("data-id", "7");
    expect(within(article).getByText("Selected in config.go:18")).toBeInTheDocument();
    expect(within(article).getByRole("button", { name: "Copy message" }).closest("header")).not.toBeNull();
    const action = within(article).getByRole("button", { name: "Add as draft comment on config.go:18" });
    expect(action.parentElement).toHaveClass("sc-actions");
    expect(article.querySelector("time")).toHaveAttribute("datetime", at.toISOString());
  });

  it("writes today's times as a time and another day's as a date, with formatters made once for every message", () => {
    const today = new Date();
    today.setHours(15, 12, 0, 0);
    const earlier = new Date(today);
    earlier.setDate(earlier.getDate() - 40);
    const made = vi.spyOn(Intl, "DateTimeFormat");
    render(() => (
      <>
        <Message role="user" time={today.getTime()}>One</Message>
        <Message role="user" time={earlier.getTime()}>Two</Message>
        <Message role="user" time={today.getTime() + 60_000}>Three</Message>
      </>
    ));
    const times = screen.getAllByRole("article").map((article) => article.querySelector("time")!.textContent);
    made.mockRestore();
    expect(times).toEqual([
      today.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
      earlier.toLocaleDateString([], { month: "short", day: "numeric" }),
      new Date(today.getTime() + 60_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    ]);
    // At most the two formatters, however many messages; none if an earlier test made them.
    expect(made.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("has no header when nothing goes in it", () => {
    render(() => <Message role="user">Hi</Message>);
    expect(screen.getByRole("article").querySelector("header")).toBeNull();
  });
});
