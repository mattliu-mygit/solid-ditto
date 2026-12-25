import { screen } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Markdown } from "./Markdown";
import { render } from "./test/render";

/** Each text Markdown's processor parses, counted through unified. */
const parses = vi.hoisted(() => [] as string[]);
vi.mock("unified", async (original) => {
  const module = await original<typeof import("unified")>();
  return {
    ...module,
    unified: () => {
      const processor = module.unified();
      const parse = processor.parse.bind(processor);
      processor.parse = ((file: string) => {
        parses.push(String(file));
        return parse(file);
      }) as typeof processor.parse;
      return processor;
    },
  };
});

describe("Markdown's parse", () => {
  it("parses a text once, however many times it is drawn or handed over again as a new copy", () => {
    const text = "A **bold** claim with `code`.";
    const [content, setContent] = createSignal(text);
    render(() => (
      <>
        <Markdown content={content()} />
        <Markdown content={text} />
      </>
    ));
    expect(screen.getAllByText("bold")).toHaveLength(2);
    // A re-read of the chat hands the same text over as another string.
    setContent(`${text.slice(0, 5)}${text.slice(5)}`);
    flush();
    render(() => <Markdown content={text} />);
    expect(parses.filter((parsed) => parsed === text)).toHaveLength(1);
    setContent("Another text.");
    flush();
    expect(screen.getByText("Another text.")).toBeInTheDocument();
    expect(parses.filter((parsed) => parsed === "Another text.")).toHaveLength(1);
  });
});
