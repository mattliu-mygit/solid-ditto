import { fireEvent, screen, waitFor } from "@testing-library/dom";
import { createSignal, flush, onCleanup, Show } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { DIFF_THEME, diffTheme } from "./diffTheme";
import type { FileContents } from "@pierre/diffs";
import { configureHighlighter, Diff, diffLineSelector, excerptFile, highlightCode, parsePatchFiles, type DiffLineAnnotation, type DiffTokens, type FileDiffMetadata } from "./index";
import { TokenFileDiff } from "./diffTokens";
import { axeViolations, render } from "./test/render";

const oldFile: FileContents = { name: "score.go", contents: 'package score\n\n// Pass is the lowest passing score.\nconst Pass = 0.5\n\nfunc Name() string {\n\treturn "old"\n}\n' };
const newFile: FileContents = { name: "score.go", contents: 'package score\n\n// Pass is the lowest passing score.\nconst Pass = 0.6\n\nfunc Name() string {\n\treturn "new"\n}\n' };

interface Thread {
  id: string;
  text: string;
}
const nameThread: DiffLineAnnotation<Thread> = { side: "additions", lineNumber: 7, metadata: { id: "t1", text: "Say why the name changed." } };
const passThread: DiffLineAnnotation<Thread> = { side: "additions", lineNumber: 4, metadata: { id: "t0", text: "Why 0.6?" } };

function ThreadView(props: { annotation: () => DiffLineAnnotation<Thread>; onDispose?: (id: string) => void }) {
  onCleanup(() => props.onDispose?.(props.annotation().metadata.id));
  return (
    <label>
      <input type="checkbox" checked />
      Include {props.annotation().metadata.text}
    </label>
  );
}

const host = () => document.querySelector("diffs-container");
const slotOf = (text: string) => screen.getByRole("checkbox", { name: `Include ${text}` }).closest("[data-annotation-slot]");

describe("Diff", () => {
  it("draws each thread under its line, with code colored by Sigil's variables", async () => {
    render(() => (
      <Diff
        oldFile={oldFile}
        newFile={newFile}
        annotations={[nameThread]}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => <ThreadView annotation={annotation} />}
      />
    ));
    const checkbox = await screen.findByRole("checkbox", { name: "Include Say why the name changed." }, { timeout: 10_000 });
    expect(checkbox.closest("[data-annotation-slot]")).toHaveAttribute("slot", "annotation-additions-7");
    expect(checkbox.closest("diffs-container")).toBe(host());
    const styles = [...host()!.shadowRoot!.querySelectorAll("[style]")].map((element) => element.getAttribute("style"));
    expect(styles).toContain("color:var(--s-code-string-color)");
    expect(styles).toContain("color:var(--s-code-keyword-color)");
    expect(await axeViolations()).toEqual([]);
  });

  it("keeps a thread and its state when Pierre rebuilds the thread's element", async () => {
    const [annotations, setAnnotations] = createSignal([nameThread]);
    const disposed = vi.fn();
    render(() => (
      <Diff
        oldFile={oldFile}
        newFile={newFile}
        annotations={annotations()}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => <ThreadView annotation={annotation} onDispose={disposed} />}
      />
    ));
    const checkbox = await screen.findByRole("checkbox", { name: "Include Say why the name changed." }, { timeout: 10_000 });
    fireEvent.click(checkbox);
    const firstSlot = slotOf("Say why the name changed.");

    // A thread inserted above changes the first thread's index, so Pierre rebuilds its element.
    setAnnotations([passThread, nameThread]);
    await screen.findByRole("checkbox", { name: "Include Why 0.6?" });
    await waitFor(() => expect(firstSlot).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: "Include Say why the name changed." })).toBe(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(slotOf("Say why the name changed.")).toHaveAttribute("slot", "annotation-additions-7");
    expect(disposed).not.toHaveBeenCalled();

    setAnnotations([passThread]);
    await waitFor(() => expect(disposed).toHaveBeenCalledExactlyOnceWith("t1"));
    expect(screen.queryByRole("checkbox", { name: "Include Say why the name changed." })).not.toBeInTheDocument();
  });

  it("gives the focus and caret back to a thread's text box once Pierre has moved the thread, and leaves a focus outside the diff", async () => {
    const [annotations, setAnnotations] = createSignal([nameThread]);
    const [layout, setLayout] = createSignal<"split" | "unified">("split");
    render(() => (
      <>
        <button type="button">Elsewhere</button>
        <Diff
          oldFile={oldFile}
          newFile={newFile}
          layout={layout()}
          annotations={annotations()}
          annotationKey={(annotation) => annotation.metadata.id}
          renderAnnotation={(annotation) => <textarea aria-label={`Reply to ${annotation().metadata.text}`} />}
        />
      </>
    ));
    const box = (await screen.findByRole("textbox", { name: "Reply to Say why the name changed." }, { timeout: 10_000 })) as HTMLTextAreaElement;
    box.focus();
    box.value = "Because";
    box.setSelectionRange(3, 5);
    const firstSlot = box.closest("[data-annotation-slot]");

    // A thread inserted above changes this one's index, so Pierre moves it into a new element.
    setAnnotations([passThread, nameThread]);
    await screen.findByRole("textbox", { name: "Reply to Why 0.6?" });
    await waitFor(() => expect(firstSlot).not.toBeInTheDocument());
    expect(document.activeElement).toBe(box);
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(["Because", 3, 5]);

    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    elsewhere.focus();
    setAnnotations([nameThread]);
    setLayout("unified");
    await waitFor(() => expect(host()!.shadowRoot!.querySelector("[data-unified]")).not.toBeNull());
    expect(document.activeElement).toBe(elsewhere);
  });

  it("shows an error in place of a thread that throws and keeps the other threads", async () => {
    render(() => (
      <Diff
        oldFile={oldFile}
        newFile={newFile}
        annotations={[passThread, nameThread]}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => {
          if (annotation().metadata.id === "t0") throw new Error("bad draft");
          return <ThreadView annotation={annotation} />;
        }}
      />
    ));
    expect(await screen.findByText("This comment could not be shown: Error: bad draft", undefined, { timeout: 10_000 })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Include Say why the name changed." })).toBeChecked();
  });

  it("draws one file of a parsed patch, with threads under its lines", async () => {
    const patch = [
      "diff --git a/score.go b/score.go",
      "--- a/score.go",
      "+++ b/score.go",
      "@@ -3,6 +3,6 @@ package score",
      " // Pass is the lowest passing score.",
      "-const Pass = 0.5",
      "+const Pass = 0.6",
      " ",
      " func Name() string {",
      '-\treturn "old"',
      '+\treturn "new"',
      " }",
      "",
    ].join("\n");
    const [file] = parsePatchFiles(patch).flatMap((parsed) => parsed.files);
    render(() => (
      <Diff
        file={file!}
        layout="unified"
        annotations={[passThread]}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => <ThreadView annotation={annotation} />}
      />
    ));
    const checkbox = await screen.findByRole("checkbox", { name: "Include Why 0.6?" }, { timeout: 10_000 });
    expect(checkbox.closest("[data-annotation-slot]")).toHaveAttribute("slot", "annotation-additions-4");
    const styles = [...host()!.shadowRoot!.querySelectorAll("[style]")].map((element) => element.getAttribute("style"));
    expect(styles).toContain("color:var(--s-code-string-color)");
    expect(diffTheme.name).toBe(DIFF_THEME);
  });
});

/** An invented 30-line Go file's patch: line 4 changed near the top, and lines 24 and 25 near the end. */
const longPatch = [
  "diff --git a/limits.go b/limits.go",
  "--- a/limits.go",
  "+++ b/limits.go",
  "@@ -1,30 +1,31 @@",
  " package limits",
  " ",
  " // Max is the most one request may send.",
  "-const Max = 10",
  "+const Max = 20",
  ...Array.from({ length: 18 }, (_, index) => ` // filler ${index + 5}`),
  " func Check(n int) error {",
  " \tif n > Max {",
  "-\t\treturn errTooMany",
  "+\t\treturn fmt.Errorf(\"%d is over %d\", n, Max)",
  "+\t\t// The caller shows this.",
  " \t}",
  " \treturn nil",
  " }",
  " ",
  " // end",
  "",
].join("\n");
const longFile = () => parsePatchFiles(longPatch).flatMap((parsed) => parsed.files)[0]!;
const numbers = (file: FileDiffMetadata) => file.hunks.map((hunk) => [hunk.additionStart, hunk.additionCount]);

describe("Diff's keyboard reach and names", () => {
  it("lets the keyboard reach each scrolling column of code, by name, and names the buttons that show unchanged lines", async () => {
    const lines = Array.from({ length: 80 }, (_, index) => `const v${index} = ${index};`);
    const changed = lines.map((line, index) => (index === 40 ? "const v40 = 41;" : line));
    render(() => <Diff oldFile={{ name: "values.ts", contents: `${lines.join("\n")}\n` }} newFile={{ name: "values.ts", contents: `${changed.join("\n")}\n` }} />);
    await waitFor(() => expect(host()?.shadowRoot?.querySelector("[data-expand-button]")).not.toBeNull(), { timeout: 10_000 });
    const root = host()!.shadowRoot!;
    const columns = [...root.querySelectorAll<HTMLElement>("[data-code]")];
    expect(columns.map((column) => [column.tabIndex, column.getAttribute("role"), column.getAttribute("aria-label")])).toEqual([
      [0, "group", "values.ts, old lines"],
      [0, "group", "values.ts, new lines"],
    ]);
    const expanders = [...root.querySelectorAll("[data-expand-button]")];
    expect(expanders.map((button) => button.getAttribute("aria-label"))).toEqual(expect.arrayContaining(["Show more of the 36 unmodified lines, downward", "Show more of the 35 unmodified lines, upward"]));
    for (const button of expanders) expect(button.getAttribute("aria-label") ?? button.textContent).toMatch(/\S/);
    expect(await axeViolations()).toEqual([]);
  });
});

describe("excerptFile", () => {
  it("keeps the lines in each range with three lines around them, at their real line numbers", () => {
    const excerpt = excerptFile(longFile(), [{ start: 25, end: 25 }])!;
    // New lines 22 to 28: three before line 25, the change (one line out, two in), and three after.
    expect(numbers(excerpt)).toEqual([[22, 7]]);
    expect(excerpt.additionLines.join("")).toContain("is over");
    expect(excerpt.deletionLines.join("")).toContain("errTooMany");
  });

  it("keeps removed lines with a range that holds the line before them or the line after them", () => {
    // New lines 1 to 10, three removed lines, then new lines 11 to 40.
    const patch = [
      "diff --git a/a.txt b/a.txt",
      "--- a/a.txt",
      "+++ b/a.txt",
      "@@ -1,43 +1,40 @@",
      ...Array.from({ length: 10 }, (_, index) => ` line ${index + 1}`),
      ...Array.from({ length: 3 }, (_, index) => `-gone ${index + 1}`),
      ...Array.from({ length: 30 }, (_, index) => ` line ${index + 11}`),
      "",
    ].join("\n");
    const file = parsePatchFiles(patch).flatMap((parsed) => parsed.files)[0]!;
    const removed = (ranges: { start: number; end: number }[]) => excerptFile(file, ranges)!.deletionLines.filter((line) => line.startsWith("gone")).length;
    // Lines 4 to 10 hold line 10, the line before the removed lines; lines 11 to 17 hold line 11, the one after.
    expect(removed([{ start: 7, end: 7 }])).toBe(3);
    expect(removed([{ start: 14, end: 14 }])).toBe(3);
    expect(removed([{ start: 30, end: 30 }])).toBe(0);
  });

  it("makes one hunk per range far apart, and none for a range outside the patch", () => {
    expect(numbers(excerptFile(longFile(), [{ start: 4, end: 4 }, { start: 25, end: 26 }])!)).toEqual([[1, 7], [22, 8]]);
    expect(excerptFile(longFile(), [{ start: 200, end: 210 }])).toBeNull();
  });
});

describe("Diff's excerpts, marks, and target", () => {
  it("draws only the excerpt, marks its lines' numbers, and calls the marks' onClick for a click on one", async () => {
    const onMark = vi.fn();
    render(() => <Diff file={longFile()} layout="unified" excerpt={[{ start: 24, end: 26 }]} marks={{ ranges: [{ id: "place-1", label: "1", start: 25, end: 26 }], onClick: onMark }} />);
    const root = () => host()?.shadowRoot;
    await waitFor(() => expect(root()?.querySelector('[data-column-number="25"]')).not.toBeNull(), { timeout: 10_000 });
    expect(root()!.querySelector('[data-column-number="5"]')).toBeNull();
    const css = [...root()!.querySelectorAll("style")].map((style) => style.textContent).join("\n");
    expect(css).toContain('[data-column-number="25"]');
    expect(css).toContain('content:"1"');
    // Pierre gives the line numbers a pointer while it has a click handler.
    expect(root()!.querySelector("pre")).toHaveAttribute("data-interactive-line-numbers");
    const cell = root()!.querySelector<HTMLElement>('[data-column-number="26"]:not([data-line-type="change-deletion"])')!;
    fireEvent.pointerDown(cell, { button: 0 });
    fireEvent.pointerUp(cell, { button: 0 });
    fireEvent.click(cell);
    expect(onMark).toHaveBeenCalledWith("place-1");
  });

  it("draws marks without onClick plain, with no pointer on the line numbers, since a click on them does nothing", async () => {
    render(() => <Diff file={longFile()} layout="unified" excerpt={[{ start: 24, end: 26 }]} marks={{ ranges: [{ id: "line-25", label: "", start: 25, end: 26 }] }} />);
    await waitFor(() => expect(host()?.shadowRoot?.querySelector('[data-column-number="25"]')).not.toBeNull(), { timeout: 10_000 });
    const css = [...host()!.shadowRoot!.querySelectorAll("style")].map((style) => style.textContent).join("\n");
    expect(css).toContain("color:var(--s-warning)");
    // The diff is light or dark as the page is, not as Pierre's themeType says.
    expect(css).toContain(":host{color-scheme:inherit}");
    expect(host()!.shadowRoot!.querySelector("pre")).not.toHaveAttribute("data-interactive-line-numbers");
  });

  it("scrolls the target's first line into view, again for a new target object, once Pierre has drawn the lines again", async () => {
    const scrolled = vi.fn();
    const elements: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      elements.push(this);
      scrolled(this.getAttribute("data-column-number"));
    };
    const [target, setTarget] = createSignal({ start: 25, end: 26 });
    render(() => <Diff file={longFile()} layout="unified" target={target()} />);
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith("25"), { timeout: 10_000 });
    setTarget({ start: 4, end: 4 });
    await waitFor(() => expect(scrolled).toHaveBeenLastCalledWith("4"));
    // A new target changes only the diff's styles, so the line scrolled to is the one still drawn.
    await waitFor(() => expect(elements.at(-1)?.isConnected).toBe(true));
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
  });

  it("scrolls to a target set after the file is drawn once, not again when a later draw, such as for a new thread, comes", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute("data-column-number"));
    };
    const [target, setTarget] = createSignal<{ start: number; end: number } | null>(null);
    const [annotations, setAnnotations] = createSignal<DiffLineAnnotation<Thread>[]>([]);
    render(() => (
      <Diff
        file={longFile()}
        layout="unified"
        target={target()}
        annotations={annotations()}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => <ThreadView annotation={annotation} />}
      />
    ));
    await waitFor(() => expect(host()?.shadowRoot?.querySelector('[data-column-number="25"]')).not.toBeNull(), { timeout: 10_000 });
    setTarget({ start: 4, end: 4 });
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith("4"));
    setAnnotations([{ side: "additions", lineNumber: 28, metadata: { id: "t28", text: "Later thread" } }]);
    await screen.findByRole("checkbox", { name: "Include Later thread" });
    expect(scrolled).toHaveBeenCalledOnce();
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
  });

  it("doesn't scroll back to a target on a later draw when the page refuses the workers that would color it", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute("data-column-number"));
    };
    configureHighlighter({
      workers: {
        create: () => {
          throw new Error("Refused to create a worker");
        },
      },
    });
    const [annotations, setAnnotations] = createSignal<DiffLineAnnotation<Thread>[]>([]);
    render(() => (
      <Diff
        file={helperFile()}
        layout="unified"
        target={{ start: 3, end: 3 }}
        annotations={annotations()}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => <ThreadView annotation={annotation} />}
      />
    ));
    await waitFor(() => expect(shadow()?.querySelector('[data-line="1"] [style]')).not.toBeNull(), { timeout: 10_000 });
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith("3"));
    const before = scrolled.mock.calls.length;
    setAnnotations([{ side: "additions", lineNumber: 7, metadata: { id: "t7", text: "Later thread" } }]);
    await screen.findByRole("checkbox", { name: "Include Later thread" });
    expect(scrolled).toHaveBeenCalledTimes(before);
    configureHighlighter({});
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
  });

  it("scrolls to a target again once a file Pierre drew plain while its grammar loaded is drawn colored", async () => {
    const elements: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      elements.push(this);
    };
    // No test before this one loads Shiki's Ruby grammar, so Pierre draws the file plain first.
    const patch = ["diff --git a/limit.rb b/limit.rb", "--- a/limit.rb", "+++ b/limit.rb", "@@ -1,3 +1,3 @@", " def limit(n)", "-  n * 10", "+  n * 20", " end", ""].join("\n");
    render(() => <Diff file={parsePatchFiles(patch).flatMap((parsed) => parsed.files)[0]!} layout="unified" target={{ start: 2, end: 2 }} />);
    await waitFor(() => expect(shadow()?.querySelector('[data-line="1"] [style*="keyword"]')).not.toBeNull(), { timeout: 10_000 });
    await waitFor(() => expect(elements.at(-1)?.isConnected).toBe(true));
    expect(elements.length).toBeGreaterThan(1);
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
  });

  it("highlights and scrolls to a removed line of a file the change keeps, for a target that counts old lines", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute("data-column-number"), this.getAttribute("data-line-type"));
    };
    // Old line 25 is the removed `return errTooMany`; new line 25 is the line that replaced it.
    render(() => <Diff file={longFile()} layout="unified" target={{ start: 25, end: 25, old: true }} />);
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith("25", "change-deletion"), { timeout: 10_000 });
    const root = host()!.shadowRoot!;
    const css = [...root.querySelectorAll("style")].map((style) => style.textContent).join("\n");
    expect(css).toContain('[data-line="25"][data-line-type="change-deletion"]');
    expect(root.querySelector('[data-line="25"][data-line-type="change-deletion"]')).toHaveTextContent("errTooMany");
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
  });
});

/** An invented Go file's patch: an import block, unchanged, above a changed call of a helper defined below it. */
const helperPatch = [
  "diff --git a/limits.go b/limits.go",
  "--- a/limits.go",
  "+++ b/limits.go",
  "@@ -1,12 +1,12 @@",
  " package limits",
  " ",
  " import (",
  ' \t"errors"',
  ' \t"fmt"',
  " )",
  " ",
  "-var errTooMany = errors.New(\"too many\")",
  "+var errTooMany = fmt.Errorf(\"over %d\", limit(1))",
  " ",
  " func limit(n int) int { return n * 10 }",
  " ",
  " // end",
  "",
].join("\n");
const helperFile = () => parsePatchFiles(helperPatch).flatMap((parsed) => parsed.files)[0]!;
const shadow = () => host()?.shadowRoot ?? null;
const cssOf = (root: ShadowRoot) => [...root.querySelectorAll("style")].map((style) => style.textContent).join("\n");

describe("Diff's css, folds, highlights, and token clicks", () => {
  it("adds the page's css after its own and selects lines with diffLineSelector", async () => {
    const css = `${diffLineSelector(8)}{outline:1px solid red}\n${diffLineSelector(8, { old: true, part: "number" })}{color:red}`;
    render(() => <Diff file={helperFile()} layout="split" css={css} />);
    await waitFor(() => expect(shadow()?.querySelector('[data-line="8"]')).not.toBeNull(), { timeout: 10_000 });
    const root = shadow()!;
    expect(cssOf(root)).toContain(css);
    // The new line in the right column, and the removed line's number in the left.
    expect([...root.querySelectorAll(diffLineSelector(8))].map((row) => row.textContent)).toEqual(['var errTooMany = fmt.Errorf("over %d", limit(1))']);
    expect([...root.querySelectorAll(diffLineSelector(8, { old: true, part: "number" }))].map((cell) => cell.textContent)).toEqual(["8"]);
  });

  it("draws a separator above a line in both columns", async () => {
    render(() => <Diff file={helperFile()} layout="split" separators={[10]} />);
    await waitFor(() => expect(shadow()?.querySelector('[data-line="10"]')).not.toBeNull(), { timeout: 10_000 });
    // Line 10 is row 10 in one column (after the removed line 8 and its replacement) and row 9 side by side.
    expect(cssOf(shadow()!)).toContain('[data-line-index="10,9"]{border-top:1px solid var(--s-border-muted)}');
    expect([...shadow()!.querySelectorAll('[data-line-index="10,9"]')].map((cell) => cell.textContent)).toEqual(["10", "func limit(n int) int { return n * 10 }", "10", "func limit(n int) int { return n * 10 }"]);
  });

  it("hides a fold's lines in both columns, labels its first line, and calls the folds' onClick for a click on it", async () => {
    const onFoldClick = vi.fn();
    const [open, setOpen] = createSignal(false);
    render(() => <Diff file={helperFile()} layout="split" folds={{ ranges: [{ start: 3, end: 6, label: open() ? "▾ Fold" : "▸ 3 more lines · Imports", open: open() }], onClick: onFoldClick }} />);
    await waitFor(() => expect(shadow()?.querySelector('[data-line="3"]')).not.toBeNull(), { timeout: 10_000 });
    const root = shadow()!;
    // Lines 4 to 6 are rows 3 to 5 of both columns; Pierre's cells of a row share its data-line-index.
    expect(cssOf(root)).toContain('[data-line-index="3,3"],[data-line-index="4,4"],[data-line-index="5,5"]{display:none}');
    expect(root.querySelectorAll('[data-line-index="3,3"]')).toHaveLength(4);
    expect(root.querySelector('[data-line-index="3,3"][data-line="4"]')).toHaveTextContent('"errors"');
    expect(cssOf(root)).toContain(`${diffLineSelector(3)}::after{content:"  ▸ 3 more lines · Imports"`);
    expect(root.querySelector("pre")).toHaveAttribute("data-interactive-lines");

    const first = root.querySelector<HTMLElement>(`[data-additions] [data-line="3"]`)!;
    fireEvent.pointerDown(first, { button: 0 });
    fireEvent.pointerUp(first, { button: 0 });
    fireEvent.click(first);
    expect(onFoldClick).toHaveBeenCalledExactlyOnceWith(3);

    // A click that ends a text selection, as when the user selects the line to comment on it, is not a fold click.
    const selection = document.getSelection()!;
    selection.selectAllChildren(document.body);
    fireEvent.click(root.querySelector<HTMLElement>(`[data-additions] [data-line="3"]`)!);
    expect(onFoldClick).toHaveBeenCalledOnce();
    selection.removeAllRanges();

    setOpen(true);
    await waitFor(() => expect(cssOf(shadow()!)).toContain('content:"  ▾ Fold"'));
    expect(cssOf(shadow()!)).not.toContain("display:none");
  });

  it("highlights columns of lines in the page's shared highlights, and calls onTokenClick for a click on a word", async () => {
    const highlights = new Map<string, Range[]>();
    vi.stubGlobal("Highlight", class {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    });
    const registry = { set: (name: string, value: { ranges: Range[] }) => highlights.set(name, value.ranges), delete: (name: string) => highlights.delete(name) };
    Object.defineProperty(CSS, "highlights", { value: registry, configurable: true });
    const onTokenClick = vi.fn();
    const [lines, setLines] = createSignal([
      { name: "limit", line: 8, start: 39, end: 44 },
      { name: "limit", line: 10, start: 5, end: 10 },
    ]);
    render(() => <Diff file={helperFile()} layout="unified" highlights={lines()} onTokenClick={onTokenClick} />);
    await waitFor(() => expect(highlights.get("limit")?.map(String)).toEqual(["limit", "limit"]), { timeout: 10_000 });
    expect(highlights.get("limit")!.map((range) => range.startContainer.parentElement!.closest("[data-line]")!.getAttribute("data-line"))).toEqual(["8", "10"]);

    const word = [...shadow()!.querySelectorAll<HTMLElement>('[data-line="10"] [data-char]')].find((token) => token.textContent === "limit")!;
    fireEvent.pointerDown(word, { button: 0 });
    fireEvent.pointerUp(word, { button: 0 });
    fireEvent.click(word);
    expect(onTokenClick).toHaveBeenCalledExactlyOnceWith({ line: 10, old: false, start: 5, end: 10, text: "limit" });

    setLines([]);
    await waitFor(() => expect(highlights.has("limit")).toBe(false));
    vi.unstubAllGlobals();
    // @ts-expect-error jsdom has no CSS.highlights; the test put one in for itself.
    delete CSS.highlights;
  });
});

/** A stand-in IntersectionObserver that records what each observer watches and reports what the test says. */
function stubIntersections() {
  const observers: { callback: IntersectionObserverCallback; options: IntersectionObserverInit | undefined; targets: Element[]; disconnected: boolean }[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      entry: (typeof observers)[number];
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.entry = { callback, options, targets: [], disconnected: false };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      disconnect() {
        this.entry.disconnected = true;
      }
      unobserve() {}
      takeRecords() {
        return [];
      }
    },
  );
  /** Reports each live observer's targets as in or out of view. */
  const report = (isIntersecting: boolean) => {
    for (const observer of observers.filter((item) => !item.disconnected)) {
      const entries = observer.targets.map((target) => ({ target, isIntersecting, boundingClientRect: new DOMRect(0, 0, 100, 100), rootBounds: new DOMRect(0, -1500, 100, 3100) }) as unknown as IntersectionObserverEntry);
      observer.callback(entries, observer as unknown as IntersectionObserver);
    }
  };
  return { observers, report };
}

describe("Diff's lazy drawing", () => {
  it("stands empty, as tall as the file will likely be, until the file comes near the view, then draws it once", async () => {
    const { observers, report } = stubIntersections();
    const onDraw = vi.fn();
    const container = render(() => <Diff file={longFile()} layout="unified" lazy onDraw={onDraw} />);
    const stand = container.querySelector<HTMLElement>(".pt-diff > div")!;
    // Pierre's header and one row of 20 pixels for each of the hunk's 33 rows in one column: 31 new lines and 2 removed.
    expect(stand.style.height).toBe(`${44 + 33 * 20}px`);
    expect(host()).toBeNull();
    // The diff watches once the update that mounted it is done.
    await Promise.resolve();
    // With no scroller around it, the document is the root, whose margin a cross-origin frame keeps.
    expect(observers[0]!.options).toMatchObject({ rootMargin: "1500px 0px" });
    expect(observers[0]!.options!.root).toBe(document);

    report(false);
    expect(host()).toBeNull();
    report(true);
    await waitFor(() => expect(host()?.shadowRoot?.querySelector('[data-column-number="25"]')).not.toBeNull(), { timeout: 10_000 });
    expect(stand.querySelector("diffs-container")).toBe(host());
    await waitFor(() => expect(stand.style.height).toBe(""));
    expect(observers.every((observer) => observer.disconnected)).toBe(true);
    expect(onDraw).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("watches the nearest scroller with the margin asked for", async () => {
    const { observers } = stubIntersections();
    render(() => (
      <div style={{ "overflow-y": "auto", height: "100px" }} data-testid="scroller">
        <Diff file={longFile()} lazy={{ margin: 200 }} />
      </div>
    ));
    await Promise.resolve();
    expect(observers[0]!.options).toMatchObject({ rootMargin: "200px 0px" });
    expect(observers[0]!.options!.root).toBe(screen.getByTestId("scroller"));
    vi.unstubAllGlobals();
  });

  it("finds the scroller of diffs mounted together after their mount, reading each ancestor's style once", async () => {
    const { observers } = stubIntersections();
    /** Each diff's stand-in height when the first style was read. */
    let standing: string[] | null = null;
    const original = window.getComputedStyle.bind(window);
    const read = vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      standing ??= [...document.querySelectorAll<HTMLElement>(".pt-diff > div")].map((stand) => stand.style.height);
      return original(element, pseudo);
    });
    render(() => (
      <div style={{ "overflow-y": "auto", height: "100px" }} data-testid="scroller">
        <section>
          <div>
            <Diff file={longFile()} layout="unified" lazy />
          </div>
          <div>
            <Diff file={helperFile()} layout="unified" lazy />
          </div>
          <Diff file={longFile()} layout="unified" lazy />
        </section>
      </div>
    ));
    expect(read).not.toHaveBeenCalled();
    await Promise.resolve();
    const elements = read.mock.calls.map(([element]) => element);
    read.mockRestore();
    // Every diff stood at its height before any style was read, so the reads made the browser
    // apply the styles once.
    expect(standing).toHaveLength(3);
    expect(standing!.every((height) => /^\d+px$/.test(height))).toBe(true);
    // Each diff's own element, the div around two of them, the section, and the scroller, once each.
    expect(elements).toHaveLength(3 + 2 + 1 + 1);
    expect(new Set(elements).size).toBe(elements.length);
    expect(observers).toHaveLength(3);
    for (const observer of observers) expect(observer.options!.root).toBe(screen.getByTestId("scroller"));
    vi.unstubAllGlobals();
  });

  it("watches the scroller the page names, or the document for null, reading no style", async () => {
    const { observers } = stubIntersections();
    const read = vi.spyOn(window, "getComputedStyle");
    let named!: HTMLDivElement;
    render(() => (
      <div ref={named} style={{ "overflow-y": "auto", height: "100px" }}>
        <Diff file={longFile()} layout="unified" lazy={{ root: named }} />
        <Diff file={helperFile()} layout="unified" lazy={{ root: null, margin: 300 }} />
      </div>
    ));
    expect(observers.map((observer) => observer.options?.rootMargin)).toEqual(["1500px 0px", "300px 0px"]);
    expect(observers[0]!.options!.root).toBe(named);
    expect(observers[1]!.options!.root).toBe(document);
    await Promise.resolve();
    expect(observers).toHaveLength(2);
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    vi.unstubAllGlobals();
  });

  it("doesn't watch a diff gone before its scroller was found", async () => {
    const { observers } = stubIntersections();
    const [shown, setShown] = createSignal(true);
    render(() => (
      <div style={{ "overflow-y": "auto", height: "100px" }}>
        <Show when={shown()}>
          <Diff file={longFile()} layout="unified" lazy />
        </Show>
        <Diff file={helperFile()} layout="unified" lazy />
      </div>
    ));
    setShown(false);
    flush();
    await Promise.resolve();
    expect(observers).toHaveLength(1);
    expect(document.querySelectorAll(".pt-diff")).toHaveLength(1);
    expect(observers[0]!.targets).toEqual([document.querySelector(".pt-diff > div")]);
    vi.unstubAllGlobals();
  });

  it("draws at once for a target or for lazy turning false, out of view", async () => {
    stubIntersections();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute("data-column-number"));
    };
    const [target, setTarget] = createSignal<{ start: number; end: number } | null>(null);
    const [lazy, setLazy] = createSignal(true);
    render(() => (
      <>
        <Diff file={longFile()} layout="unified" lazy target={target()} />
        <Diff file={helperFile()} layout="unified" lazy={lazy()} />
      </>
    ));
    expect(document.querySelectorAll("diffs-container")).toHaveLength(0);
    setTarget({ start: 25, end: 25 });
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith("25"), { timeout: 10_000 });
    expect(document.querySelectorAll("diffs-container")).toHaveLength(1);
    setLazy(false);
    await waitFor(() => expect(document.querySelectorAll("diffs-container")).toHaveLength(2));
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
    vi.unstubAllGlobals();
  });

  it("draws a diff without lazy at once, with no stand-in height", async () => {
    const onDraw = vi.fn();
    const container = render(() => <Diff file={longFile()} onDraw={onDraw} />);
    expect(container.querySelector<HTMLElement>(".pt-diff > div")!.style.height).toBe("");
    expect(host()).not.toBeNull();
    expect(onDraw).toHaveBeenCalledOnce();
  });
});

describe("Diff's draws", () => {
  it("changes only the styles for new marks or css, without drawing the lines again", async () => {
    const [css, setCss] = createSignal("");
    render(() => <Diff file={helperFile()} layout="unified" css={css()} />);
    await waitFor(() => expect(shadow()?.querySelector('[data-line="8"]')).not.toBeNull(), { timeout: 10_000 });
    const row = shadow()!.querySelector('[data-line="8"]');
    setCss(`${diffLineSelector(8)}{outline:1px solid red}`);
    await waitFor(() => expect(cssOf(shadow()!)).toContain("outline:1px solid red"));
    expect(shadow()!.querySelector('[data-line="8"]')).toBe(row);
    setCss("");
    await waitFor(() => expect(cssOf(shadow()!)).not.toContain("outline:1px solid red"));
    expect(shadow()!.querySelector('[data-line="8"]')).toBe(row);
  });

  it("gives back the sideways scroll it followed from the code's scroll events, without reading the scroll before a draw", async () => {
    const read = vi.spyOn(TokenFileDiff.prototype, "getCodeScrollLeft");
    const set = vi.spyOn(TokenFileDiff.prototype, "setCodeScrollLeft");
    const [layout, setLayout] = createSignal<"split" | "unified">("split");
    render(() => <Diff file={helperFile()} layout={layout()} />);
    await waitFor(() => expect(shadow()?.querySelector("code")).not.toBeNull(), { timeout: 10_000 });
    setLayout("unified");
    await waitFor(() => expect(shadow()!.querySelector("[data-unified]")).not.toBeNull());
    // Nothing scrolled: nothing to give back.
    expect(set).not.toHaveBeenCalled();
    const code = shadow()!.querySelector("code")!;
    code.scrollLeft = 40;
    code.dispatchEvent(new Event("scroll"));
    setLayout("split");
    await waitFor(() => expect(set).toHaveBeenCalledWith(40));
    // Split, the columns scroll together, and one with less room stops short: the furthest counts.
    // Pierre keeps the columns together with scrollTo, which jsdom lacks.
    Element.prototype.scrollTo ??= () => {};
    const [left, right] = shadow()!.querySelectorAll("code");
    left!.scrollLeft = 60;
    left!.dispatchEvent(new Event("scroll"));
    right!.scrollLeft = 25;
    right!.dispatchEvent(new Event("scroll"));
    setLayout("unified");
    await waitFor(() => expect(set).toHaveBeenLastCalledWith(60));
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    set.mockRestore();
  });
});

describe("Diff's onTokens", () => {
  it("hands over each drawn line's tokens with their scopes, as highlightCode gives them for the hunk's lines", async () => {
    const onTokens = vi.fn<(tokens: DiffTokens) => void>();
    render(() => <Diff file={helperFile()} layout="split" onTokens={onTokens} />);
    await waitFor(() => expect(onTokens).toHaveBeenCalled(), { timeout: 10_000 });
    const tokens = onTokens.mock.lastCall![0];
    expect(tokens.language).toBe("go");
    const file = helperFile();
    const side = (lines: string[]) => lines.join("").replace(/\n$/, "");
    const expectedNew = await highlightCode(side(file.additionLines), "go", { scopes: true });
    const expectedOld = await highlightCode(side(file.deletionLines), "go", { scopes: true });
    expect([...tokens.new.keys()]).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
    expect([...tokens.new.values()]).toEqual(expectedNew);
    expect([...tokens.old.values()]).toEqual(expectedOld);
    expect(tokens.new.get(10)!.find((token) => token.content === "limit")!.scopes!.at(-1)).toBe("entity.name.function.go");
    // The removed line, old line 8, has its own tokens.
    expect(tokens.old.get(8)!.map((token) => token.content).join("")).toBe('var errTooMany = errors.New("too many")');
  });

  it("numbers a hunk's lines from where the hunk starts", async () => {
    const patch = ["diff --git a/score.go b/score.go", "--- a/score.go", "+++ b/score.go", "@@ -3,3 +3,3 @@ package score", " // Pass is the lowest passing score.", "-const Pass = 0.5", "+const Pass = 0.6", " ", ""].join("\n");
    const onTokens = vi.fn<(tokens: DiffTokens) => void>();
    render(() => <Diff file={parsePatchFiles(patch).flatMap((parsed) => parsed.files)[0]!} onTokens={onTokens} />);
    await waitFor(() => expect(onTokens).toHaveBeenCalled(), { timeout: 10_000 });
    const tokens = onTokens.mock.lastCall![0];
    expect([...tokens.new].map(([line, words]) => [line, words.map((token) => token.content).join("")])).toEqual([
      [3, "// Pass is the lowest passing score."],
      [4, "const Pass = 0.6"],
      [5, ""],
    ]);
    expect(tokens.old.get(4)!.map((token) => token.content).join("")).toBe("const Pass = 0.5");
  });

  it("hands over the tokens of whole files too, by line number", async () => {
    const onTokens = vi.fn<(tokens: DiffTokens) => void>();
    render(() => <Diff oldFile={oldFile} newFile={newFile} onTokens={onTokens} />);
    await waitFor(() => expect(onTokens).toHaveBeenCalled(), { timeout: 10_000 });
    const tokens = onTokens.mock.lastCall![0];
    expect(tokens.new.get(7)!.map((token) => token.content).join("")).toBe('\treturn "new"');
    expect(tokens.old.get(7)!.map((token) => token.content).join("")).toBe('\treturn "old"');
    expect(tokens.new.get(7)!.find((token) => token.content === "return")!.scopes).toContain("keyword.control.go");
  });
});

/** A patch that adds one file of `count` lines of Go. */
const bigPatch = (count: number) =>
  ["diff --git a/big.go b/big.go", "new file mode 100644", "--- /dev/null", "+++ b/big.go", `@@ -0,0 +1,${count} @@`, ...Array.from({ length: count }, (_, index) => `+var v${index + 1} = ${index + 1}`), ""].join("\n");
const bigFile = (count: number) => parsePatchFiles(bigPatch(count)).flatMap((parsed) => parsed.files)[0]!;
/** The new file's lines Pierre has drawn. */
const drawnLines = () => host()?.shadowRoot?.querySelectorAll("[data-additions] [data-line], [data-unified] [data-line]").length ?? 0;
const lineDrawn = (line: number) => !!host()?.shadowRoot?.querySelector(diffLineSelector(line));

describe("Diff's big files", () => {
  it("draws a file of many lines in parts, each in a task of its own, and calls onDraw once every line is there", async () => {
    const onDraw = vi.fn();
    render(() => <Diff file={bigFile(1600)} layout="unified" onDraw={onDraw} />);
    await waitFor(() => expect(drawnLines()).toBeGreaterThan(0), { timeout: 10_000 });
    // The first part is on the page before the rest, which later tasks add.
    expect(drawnLines()).toBeLessThan(1600);
    expect(onDraw).not.toHaveBeenCalled();
    await waitFor(() => expect(drawnLines()).toBe(1600), { timeout: 10_000 });
    expect(lineDrawn(1600)).toBe(true);
    expect(onDraw).toHaveBeenCalledOnce();
  }, 30_000);

  it("stands as tall as the whole file while its parts come, so the page doesn't grow under the reader", async () => {
    render(() => <Diff file={bigFile(1600)} layout="split" />);
    await waitFor(() => expect(drawnLines()).toBeGreaterThan(0), { timeout: 10_000 });
    const buffer = host()!.shadowRoot!.querySelector<HTMLElement>("[data-virtualizer-buffer='after'], [data-virtualizer-buffer]");
    expect(buffer?.style.height).toMatch(/^[1-9]\d+px$/);
    await waitFor(() => expect(drawnLines()).toBe(1600), { timeout: 10_000 });
  }, 30_000);

  it.each(["unified", "split"] as const)("draws a target's line in the first part, and scrolls to it (%s)", async (layout) => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute("data-column-number"));
    };
    render(() => <Diff file={bigFile(1600)} layout={layout} target={{ start: 1000, end: 1000 }} />);
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith("1000"), { timeout: 10_000 });
    expect(drawnLines()).toBeLessThan(1600);
    await waitFor(() => expect(drawnLines()).toBe(1600), { timeout: 10_000 });
    // @ts-expect-error jsdom has no scrollIntoView; the test put one in for itself.
    delete Element.prototype.scrollIntoView;
  }, 30_000);

  it("keeps drawing in parts when a thread arrives before the last part, and draws the thread under its line", async () => {
    const [annotations, setAnnotations] = createSignal<DiffLineAnnotation<Thread>[]>([]);
    render(() => (
      <Diff
        file={bigFile(1600)}
        layout="unified"
        annotations={annotations()}
        annotationKey={(annotation) => annotation.metadata.id}
        renderAnnotation={(annotation) => <ThreadView annotation={annotation} />}
      />
    ));
    await waitFor(() => expect(drawnLines()).toBeGreaterThan(0), { timeout: 10_000 });
    setAnnotations([{ side: "additions", lineNumber: 1550, metadata: { id: "late", text: "Near the end." } }]);
    flush();
    expect(drawnLines()).toBeLessThan(1600);
    const checkbox = await screen.findByRole("checkbox", { name: "Include Near the end." }, { timeout: 10_000 });
    expect(checkbox.closest("[data-annotation-slot]")).toHaveAttribute("slot", "annotation-additions-1550");
    await waitFor(() => expect(drawnLines()).toBe(1600), { timeout: 10_000 });
  }, 30_000);

  it("hands over every line's tokens once, after the last part, as highlightCode gives them", async () => {
    const onTokens = vi.fn();
    render(() => <Diff file={bigFile(1600)} layout="unified" onTokens={onTokens} />);
    await waitFor(() => expect(drawnLines()).toBe(1600), { timeout: 20_000 });
    await waitFor(() => expect(onTokens).toHaveBeenCalled(), { timeout: 10_000 });
    const tokens = onTokens.mock.calls.at(-1)![0] as DiffTokens;
    expect(tokens.new.size).toBe(1600);
    const expected = await highlightCode(Array.from({ length: 1600 }, (_, index) => `var v${index + 1} = ${index + 1}`).join("\n"), "go", { scopes: true });
    expect(tokens.new.get(1500)).toEqual(expected![1499]);
  }, 30_000);

  it.each([
    [1200, 400],
    [400, 1200],
  ])("hands over a rewritten big file's tokens once, with both sides, though one side is short (%i removed, %i added)", async (olds, news) => {
    const removed = Array.from({ length: olds }, (_, index) => `-var old${index + 1} = ${index + 1}`);
    const added = Array.from({ length: news }, (_, index) => `+var v${index + 1} = ${index + 1}`);
    const patch = ["diff --git a/big.go b/big.go", "--- a/big.go", "+++ b/big.go", `@@ -1,${olds} +1,${news} @@`, ...removed, ...added, ""].join("\n");
    const file = parsePatchFiles(patch).flatMap((parsed) => parsed.files)[0]!;
    // Load the grammar first, so Diff tokenizes as it draws rather than once it loads.
    await highlightCode("var a = 1", "go");
    const onTokens = vi.fn();
    render(() => <Diff file={file} layout="unified" onTokens={onTokens} />);
    await waitFor(() => expect(drawnLines()).toBeGreaterThan(1500), { timeout: 20_000 });
    await waitFor(() => expect(onTokens).toHaveBeenCalled(), { timeout: 10_000 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(onTokens.mock.calls.map(([tokens]) => [(tokens as DiffTokens).old.size, (tokens as DiffTokens).new.size])).toEqual([[olds, news]]);
  }, 30_000);

  it("switches from a big file still drawing to a small one, and the big one's parts stop", async () => {
    const [file, setFile] = createSignal(bigFile(1600));
    render(() => <Diff file={file()} layout="unified" />);
    await waitFor(() => expect(drawnLines()).toBeGreaterThan(0), { timeout: 10_000 });
    setFile(longFile());
    flush();
    await waitFor(() => expect(drawnLines()).toBe(33), { timeout: 10_000 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(drawnLines()).toBe(33);
  }, 30_000);
});
