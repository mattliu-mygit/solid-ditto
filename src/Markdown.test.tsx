import { fireEvent, screen, waitFor } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { Markdown } from "./Markdown";
import { render } from "./test/render";

describe("Markdown", () => {
  it("opens HTTP(S) links in a new window and keeps fragments on the page", () => {
    render(() => <Markdown content="[http](http://example.com) [https](https://example.com) [section](#section)" />);
    for (const name of ["http", "https"]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", `${name}://example.com`);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noreferrer noopener");
    }
    const fragment = screen.getByRole("link", { name: "section" });
    expect(fragment).toHaveAttribute("href", "#section");
    expect(fragment).not.toHaveAttribute("target");
  });

  it("leaves other link schemes as plain text", () => {
    render(() => <Markdown content="[mail](mailto:person@example.com) [phone](tel:12345) [script](javascript:alert%281%29) [data](data:text/plain,hello) [file](file:///tmp/example.txt)" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    for (const label of ["mail", "phone", "script", "data", "file"]) expect(screen.getByText(label)).toBeVisible();
  });

  it("renders formatting and tables, drops HTML, and shows images as their alt text", () => {
    const container = render(() => (
      <Markdown
        content={'# Heading\n\n> quote\n\n**strong** and *emphasis*\n\n<script>alert(1)</script>\n\n<iframe src="https://remote.invalid"></iframe>\n\n[unsafe](javascript:alert%281%29) [safe](https://example.com)\n\n![diagram](https://remote.invalid/image.png)\n\n| Check | Result |\n| --- | --- |\n| Empty name | Rejected |'}
      />
    ));
    expect(screen.getByRole("heading", { name: "Heading" })).toBeVisible();
    expect(container.querySelector("blockquote")).toHaveTextContent("quote");
    expect(container.querySelector("strong")).toHaveTextContent("strong");
    expect(container.querySelector("em")).toHaveTextContent("emphasis");
    expect(container.querySelector("script, iframe, img, object, embed")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("[Image: diagram]")).toBeVisible();
    expect(screen.getByRole("cell", { name: "Rejected" }).closest(".pt-markdown-table")).not.toBeNull();
    // Tables hold only rows and cells, not the line breaks between them.
    const tableParts = [...container.querySelectorAll("table, thead, tbody, tr")];
    expect(tableParts.flatMap((part) => [...part.childNodes]).every((child) => child.nodeType === Node.ELEMENT_NODE)).toBe(true);
  });

  it("copies unfinished and unlabeled code fences as their exact text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const [content, setContent] = createSignal("```\n  exact <code>\n");
    const container = render(() => <Markdown content={content()} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("  exact <code>\n"));
    expect(container.querySelector("pre code")).toHaveTextContent("exact <code>");
    setContent("```\n  exact <code>\n```\n\nnext paragraph");
    flush();
    expect(screen.getByText("next paragraph")).toBeVisible();
    expect(container.querySelectorAll("pre")).toHaveLength(1);
  });

  it("draws a fence whose language names an Object method, such as hasOwnProperty, as a code block", () => {
    const container = render(() => <Markdown content={"```hasOwnProperty\nx\n```\n\n```toString\ny\n```"} fences={{ "ditto-view": () => <b>view</b> }} />);
    expect([...container.querySelectorAll("pre code")].map((code) => code.textContent)).toEqual(["x\n", "y\n"]);
  });

  it("draws a fence whose renderer throws as its code block, and the rest of the message keeps updating", () => {
    const [content, setContent] = createSignal("```boom\nx = 1\n```\n\nfirst");
    const container = render(() => (
      <Markdown
        content={content()}
        fences={{
          boom: () => {
            throw new Error("renderer bug");
          },
        }}
      />
    ));
    expect(container.querySelector(".pt-code-block code")).toHaveTextContent("x = 1");
    setContent("```boom\nx = 1\n```\n\nsecond");
    flush();
    expect(screen.getByText("second")).toBeVisible();
  });

  it("tells a fence renderer the block closed only at a fence of the opening's character and length", () => {
    const closedFor = (content: string) => {
      let closed: boolean | undefined;
      render(() => <Markdown content={content} fences={{ view: (fence) => ((closed = fence.closed), <b>view</b>) }} />);
      return closed;
    };
    expect(closedFor("```view\n{}\n```")).toBe(true);
    expect(closedFor("````view\n{}\n`````")).toBe(true);
    expect(closedFor("> ~~~view\n> {}\n> ~~~")).toBe(true);
    expect(closedFor("- ```view\n  {}\n  ```")).toBe(true);
    expect(closedFor("````view\n{}\n```")).toBe(false);
    expect(closedFor("~~~view\n{}\n```")).toBe(false);
    expect(closedFor("```view\n{}")).toBe(false);
  });

  it("highlights code once it settles and shows changed code at once without old colors", async () => {
    const [content, setContent] = createSignal("```rust\nlet n = 1;\n```");
    const container = render(() => <Markdown content={content()} />);
    const keyword = () => [...container.querySelectorAll<HTMLElement>("pre code span")].find((span) => span.textContent === "let");
    expect(keyword()).toBeUndefined();
    await waitFor(() => expect(keyword()?.getAttribute("style")).toContain("--s-code-keyword-color"), { timeout: 5000 });
    setContent("```rust\nfn main() {}\n```\n\nstreamed paragraph");
    flush();
    expect(container.querySelector("pre")).toHaveTextContent("fn main() {}");
    expect(container.querySelector("pre code span")).toBeNull();
    await waitFor(() => expect([...container.querySelectorAll("pre code span")].some((span) => span.textContent === "fn")).toBe(true), { timeout: 5000 });
  });

  it("leaves oversized and unknown-language code unhighlighted", async () => {
    const oversized = "let value = 1;\n".repeat(1200);
    const [content, setContent] = createSignal(`\`\`\`rust\n${oversized}\`\`\``);
    const container = render(() => <Markdown content={content()} />);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(container.querySelector("pre code")?.textContent).toBe(oversized);
    expect(container.querySelector("pre code span")).toBeNull();
    setContent("```unknown-language\nraw code\n```");
    flush();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(container.querySelector("pre")).toHaveTextContent("raw code");
    expect(container.querySelector("pre code span")).toBeNull();
  });

  describe("while a reply streams", () => {
    /** Streams `chunks` into one Markdown, counting the nodes each chunk adds and removes. */
    function stream(first: string) {
      const [content, setContent] = createSignal(first);
      const container = render(() => <Markdown content={content()} />);
      const removed: Node[] = [];
      const observer = new MutationObserver((records) => records.forEach((record) => removed.push(...record.removedNodes)));
      observer.observe(container, { childList: true, subtree: true, characterData: true });
      return {
        container,
        removed,
        push(next: string) {
          setContent(next);
          flush();
          removed.push(...observer.takeRecords().flatMap((record) => [...record.removedNodes]));
        },
      };
    }

    it("keeps a finished block's elements and a selection in it while the last block grows", () => {
      const reply = stream("## Heading\n\nThe first paragraph is done.\n\nThe second");
      const paragraph = reply.container.querySelector("p")!;
      const heading = reply.container.querySelector("h2")!;
      const text = paragraph.firstChild as Text;
      const selection = document.getSelection()!;
      const range = document.createRange();
      range.setStart(text, 4);
      range.setEnd(text, 9);
      selection.removeAllRanges();
      selection.addRange(range);
      reply.push("## Heading\n\nThe first paragraph is done.\n\nThe second one grows");
      reply.push("## Heading\n\nThe first paragraph is done.\n\nThe second one grows.\n\n- a list");
      expect(reply.container.querySelector("p")).toBe(paragraph);
      expect(reply.container.querySelector("h2")).toBe(heading);
      expect(paragraph.firstChild).toBe(text);
      expect(selection.rangeCount).toBe(1);
      expect(selection.getRangeAt(0).startContainer).toBe(text);
      expect(selection.toString()).toBe("first");
      expect(reply.removed.some((node) => node === paragraph || node === heading || node.contains(paragraph))).toBe(false);
    });

    it("keeps a list's finished items while its last item grows", () => {
      const reply = stream("Steps:\n\n- `cacheLimit` checks the window\n- `storeEvent` keeps");
      const items = () => [...reply.container.querySelectorAll("li")];
      const [first, second] = items();
      reply.push("Steps:\n\n- `cacheLimit` checks the window\n- `storeEvent` keeps the count\n- `parse");
      expect(items()).toHaveLength(3);
      expect(items()[0]).toBe(first);
      expect(items()[2]).toHaveTextContent("parse");
      expect(reply.removed.some((node) => node === first || node.contains(first))).toBe(false);
      // The item that grew keeps its element, and its inline code too.
      expect(items()[1]).toBe(second);
      expect(items()[1]).toHaveTextContent("storeEvent keeps the count");
    });

    it("draws an earlier block again when a later one changes how it reads, as a link's definition does", () => {
      const reply = stream("See [the docs][docs].\n\nMore");
      expect(screen.queryByRole("link")).toBeNull();
      reply.push("See [the docs][docs].\n\n[docs]: https://example.com");
      expect(screen.getByRole("link", { name: "the docs" })).toHaveAttribute("href", "https://example.com");
    });

    it("keeps a code block above the streaming paragraph and its Copy button", () => {
      const reply = stream("```ts\nconst a = 1;\n```\n\nIt");
      const block = reply.container.querySelector(".pt-code-block")!;
      const copy = screen.getByRole("button", { name: "Copy code" });
      reply.push("```ts\nconst a = 1;\n```\n\nIt sets a.");
      expect(reply.container.querySelector(".pt-code-block")).toBe(block);
      expect(screen.getByRole("button", { name: "Copy code" })).toBe(copy);
    });
  });
});
