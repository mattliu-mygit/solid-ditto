import { type DiffLineAnnotation, type DiffTokenEventBaseProps, type FileContents, type FileDiffMetadata, type FileDiffOptions } from "@pierre/diffs";
import { createEffect, createMemo, createSignal, Errored, For, onSettled, Show, untrack } from "solid-js";
import { Portal, type JSX } from "@solidjs/web";
import { DIFF_THEME, registerDiffTheme } from "./diffTheme";
import { TokenFileDiff, type DiffTokens, type TokenSource } from "./diffTokens";
import { excerptFile, type LineRange } from "./excerpt";
import { diffWorkers, highlighterType } from "./highlight";
import { withLazyTokens } from "./lazyTokens";

/** What Diff draws: a file's old and new contents, or one file of a parsed patch. */
export type DiffSource =
  | { oldFile: FileContents; newFile: FileContents; file?: never }
  | {
      /**
       * One file of a unified diff, from parsePatchFiles, for a page that keeps only the patch,
       * such as a review's diff.patch. Only the patch's hunks show; there is no context to expand.
       */
      file: FileDiffMetadata;
      oldFile?: never;
      newFile?: never;
    };

export type DiffProps<T> = DiffSource & DiffOptions<T>;

/**
 * A mark in the line-number gutter over a range of lines, such as a place a review asks you to look
 * at: the numbers take the warning color, the first carries `label`, and, with the marks'
 * `onClick`, a click on any of them calls it with `id`. Lines count as in `LineRange`.
 */
export interface DiffMark extends LineRange {
  id: string;
  label: string;
}

/**
 * Lines to scroll to and highlight, counted as in `LineRange`, or with `old` as the old file's
 * lines, for lines the change removed from a file it keeps, such as a function it deletes.
 */
export interface DiffTarget extends LineRange {
  old?: boolean;
}

/**
 * Lines of a file of a patch folded to their first line, which ends with `label`, such as
 * "▸ 12 more lines · Imports": the other lines' rows are hidden in both columns, with the removed
 * lines between them. With `open`, every line shows and the first line still ends with `label`,
 * such as "▾ Fold". Lines count as in `LineRange`.
 */
export interface DiffFold extends LineRange {
  label: string;
  open?: boolean;
}

/**
 * Characters of one line that take the CSS Custom Highlight `name`, which the `css` prop styles
 * with `::highlight(name)`: columns `start` to `end` (exclusive) of the new file's line `line`, or,
 * with `old`, of the old file's removed line. Highlights of the same name in several diffs on a page
 * share one Highlight. Browsers without the Highlight API (Safari before 17.2) draw nothing.
 */
export interface DiffHighlight {
  name: string;
  line: number;
  old?: boolean;
  start: number;
  end: number;
}

/** A clicked word of the code, as Pierre splits a line into tokens: its line, counted as in DiffHighlight, its columns, and its text. */
export interface DiffToken {
  line: number;
  old: boolean;
  start: number;
  end: number;
  text: string;
}

interface DiffOptions<T> {
  /** Side by side ("split", the default) or in one column ("unified"). */
  layout?: "split" | "unified";
  /**
   * Comment threads, each under one line. Keep each annotation's metadata object the same while
   * its content is the same: Pierre rebuilds an annotation whose metadata is a new object.
   */
  annotations?: readonly DiffLineAnnotation<T>[];
  /** A stable key for an annotation, such as its thread id. A thread keeps its state while its key stays. */
  annotationKey?: (annotation: DiffLineAnnotation<T>) => string;
  /** Draws one thread, once per key. The accessor returns the annotation's latest version. */
  renderAnnotation?: (annotation: () => DiffLineAnnotation<T>) => JSX.Element;
  /**
   * For a file of a patch, only these lines, each with up to three unchanged lines around it: line
   * excerpts, such as the lines a walkthrough shows for one step (see excerptFile).
   */
  excerpt?: readonly LineRange[];
  /** Marks in the line-number gutter; a click on a marked line's number calls `onClick` with the mark's id, and without it a mark is plain, with no pointer. */
  marks?: { ranges: readonly DiffMark[]; onClick?: (id: string) => void };
  /** Lines to scroll into view and highlight. A new object scrolls again; null highlights nothing. */
  target?: DiffTarget | null;
  /**
   * More CSS inside the diff's Shadow DOM, after Diff's own rules, such as colors for some lines.
   * Select lines with `diffLineSelector`; Pierre promises no other attribute.
   */
  css?: string;
  /** New lines of a file of a patch that each start a section, such as a function: a thin line above each, across both columns. */
  separators?: readonly number[];
  /** Folded lines, in a file of a patch; a click on a fold's first line calls `onClick` with its `start`, and without it a fold's first line is plain. */
  folds?: { ranges: readonly DiffFold[]; onClick?: (start: number) => void };
  /** Characters to highlight, styled by `css`. */
  highlights?: readonly DiffHighlight[];
  /** Called for a click on a word of the code, unless the click ends a text selection. */
  onTokenClick?: (token: DiffToken) => void;
  /**
   * Draws the file only once it comes within `margin` pixels (default 1500) of the view of its
   * scroller, the nearest ancestor that scrolls, or of the window; until then it stands empty, as
   * tall as the file is likely to be. A `target`, or `lazy` turning false, draws it at
   * once. Once drawn, it stays drawn. A file that draws above the view, as the reader scrolls
   * up, keeps what the reader sees in place. Until it draws, its lines aren't on the
   * page, so a find of the page's own that reads the page's text must search the file's lines
   * itself and turn `lazy` off to show a match (see `onDraw`). A page that knows its scroller
   * passes it as `root` (null for the window), which spares Diff reading the styles of the
   * diff's ancestors to find it.
   */
  lazy?: boolean | { margin?: number; root?: Element | null };
  /**
   * Called once, when every line of the file is first on the page: at once without `lazy`, or,
   * for a file of a patch of more than 1,500 rows, which draws in parts, once its last part is.
   */
  onDraw?: () => void;
  /**
   * Called with the tokens of the lines Diff draws, with their scopes, each time Pierre highlights
   * the file, for a page that reads the code's structure without highlighting it again with
   * highlightCode. Pass it from the first draw: Pierre highlights a file once.
   */
  onTokens?: (tokens: DiffTokens) => void;
}

/** The gutter cell of line `line`, in one column or split: the new file's, or the old file's for a deleted file. */
function numberCell(line: number, deleted: boolean): string {
  const cell = `[data-column-number="${line}"]`;
  return deleted
    ? `:is([data-unified], [data-deletions]) ${cell}[data-line-type="change-deletion"]`
    : `:is([data-unified] ${cell}:not([data-line-type="change-deletion"]), [data-additions] ${cell})`;
}

/** The code row of line `line`, as numberCell picks its gutter cell. */
function codeRow(line: number, deleted: boolean): string {
  const row = `[data-line="${line}"]`;
  return deleted
    ? `:is([data-unified], [data-deletions]) ${row}[data-line-type="change-deletion"]`
    : `:is([data-unified] ${row}:not([data-line-type="change-deletion"]), [data-additions] ${row})`;
}

/**
 * A CSS selector, for Diff's `css`, for the new file's line `line`, in one column or in the right
 * column of a split diff, or, with `old`, the old file's removed line: its code (`part: "code"`, the
 * default) or its line number (`part: "number"`). Diff.test checks the attributes it relies on.
 */
export function diffLineSelector(line: number, options: { old?: boolean; part?: "code" | "number" } = {}): string {
  return options.part === "number" ? numberCell(line, options.old === true) : codeRow(line, options.old === true);
}

const linesOf = (range: LineRange) => Array.from({ length: Math.max(0, range.end - range.start + 1) }, (_, index) => range.start + index);

/**
 * The styles Pierre adds inside its Shadow DOM for the color scheme, the marks, and the target.
 * Pierre's unsafeCSS is the only way in, and it promises no compatibility, even in patch releases:
 * these rules lean on its data-column-number, data-line, and data-line-type attributes, which
 * Diff.test checks. The first rule makes the diff light or dark as the page is (base.css), where
 * Pierre would fix it to the themeType it is given.
 */
function markStyles(marks: readonly DiffMark[], target: DiffTarget | null, deleted: boolean): string {
  const rules = [":host{color-scheme:inherit}", FORCED_LINE_SIGNS];
  for (const mark of marks) {
    const cells = linesOf(mark).map((line) => numberCell(line, deleted)).join(",");
    rules.push(
      `${cells}{color:var(--s-warning);background-color:color-mix(in oklch,var(--s-warning) 16%,transparent);box-shadow:inset 2px 0 0 var(--s-warning)}`,
      `@media (forced-colors:active){${cells}{border-inline-start:2px solid Highlight}}`,
      `${numberCell(mark.start, deleted)}::before{content:${JSON.stringify(mark.label)};margin-inline-end:auto;padding-inline:4px;font-weight:600}`,
    );
  }
  if (target) {
    const rows = linesOf(target).map((line) => codeRow(line, deleted || target.old === true)).join(",");
    rules.push(`${rows}{background-color:color-mix(in oklch,var(--s-text) 9%,var(--diffs-bg))}`, `@media (forced-colors:active){${rows}{outline:1px solid Highlight;outline-offset:-1px}}`);
  }
  return rules.join("\n");
}

/**
 * Forced colors (Windows' contrast themes) draw none of Pierre's backgrounds, so its bars and tints
 * vanish and an added line looks like a deleted one. There, each changed line starts with "+" or "-"
 * as Pierre's own `diffIndicators: "classic"` draws them, in the text color; a mark's line numbers
 * get a border and the target an outline, both in the selection color.
 */
const FORCED_LINE_SIGNS = [
  "@media (forced-colors:active){",
  // Every line moves over by the sign's width, so changed and unchanged code stay lined up.
  "[data-line],[data-no-newline]{padding-inline-start:2ch}",
  ":is([data-line-type=change-addition],[data-line-type=change-deletion]):is([data-line],[data-no-newline])::before{position:absolute;top:0;left:0;display:inline-block;width:1ch;height:1lh;user-select:none}",
  '[data-line-type=change-addition]:is([data-line],[data-no-newline])::before{content:"+"}',
  '[data-line-type=change-deletion]:is([data-line],[data-no-newline])::before{content:"-"}',
  "}",
].join("");

/**
 * Pierre's row index of each row of a patch file, "<row in one column>,<row in a split diff>", the
 * data-line-index both columns' cells of a row share, with the new line the row sits at: its own
 * line, or, for a removed line, the new line after it.
 */
function rowsOf(file: FileDiffMetadata): { index: string; line: number; removed: boolean }[] {
  const rows: { index: string; line: number; removed: boolean }[] = [];
  for (const hunk of file.hunks) {
    let line = hunk.additionStart;
    let unified = hunk.unifiedLineStart;
    let split = hunk.splitLineStart;
    for (const content of hunk.hunkContent) {
      if (content.type === "context") {
        for (let index = 0; index < content.lines; index += 1) rows.push({ index: `${unified++},${split++}`, line: line++, removed: false });
      } else {
        for (let index = 0; index < content.deletions; index += 1) rows.push({ index: `${unified++},${split + index}`, line, removed: true });
        for (let index = 0; index < content.additions; index += 1) rows.push({ index: `${unified++},${split + index}`, line: line++, removed: false });
        split += Math.max(content.deletions, content.additions);
      }
    }
  }
  return rows;
}

/** The styles of separators and folds: a line above each separator's row and each fold's hidden rows, by Pierre's row index, and each fold's first line's label. */
function sectionStyles(file: FileDiffMetadata | null, separators: readonly number[], folds: readonly DiffFold[], clickable: boolean): string {
  if (!file || (folds.length === 0 && separators.length === 0)) return "";
  const rows = rowsOf(file);
  // A separator goes on its line's own row, below any removed lines above it.
  const above = rows.filter((row) => !row.removed && separators.includes(row.line)).map((row) => `[data-line-index="${row.index}"]`);
  const foldRules = folds.flatMap((fold) => {
    const first = codeRow(fold.start, false);
    const hidden = fold.open ? [] : rows.filter((row) => row.line > fold.start && row.line <= fold.end).map((row) => `[data-line-index="${row.index}"]`);
    return [
      ...(hidden.length > 0 ? [`${hidden.join(",")}{display:none}`] : []),
      `${first}::after{content:${JSON.stringify(`  ${fold.label}`)};color:var(--s-text-muted);font:500 11px var(--s-font-body);white-space:pre}`,
      ...(clickable ? [`${first}{cursor:pointer}`] : []),
    ];
  });
  return [...(above.length > 0 ? [`${above.join(",")}{border-top:1px solid var(--s-border-muted)}`] : []), ...foldRules].join("\n");
}

/** A range over columns start to end of a code row's text, which Pierre splits into token elements; null past its end. */
function rangeIn(row: Element, start: number, end: number): Range | null {
  const walker = row.ownerDocument.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  const range = row.ownerDocument.createRange();
  let at = 0;
  let started = false;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const length = node.data.length;
    if (!started && start < at + length) {
      range.setStart(node, start - at);
      started = true;
    }
    if (started && end <= at + length) {
      range.setEnd(node, end - at);
      return range;
    }
    at += length;
  }
  return null;
}

type HighlightRegistry = { highlights: { set(name: string, value: unknown): void; delete(name: string): void }; Highlight: new (...ranges: Range[]) => unknown };
/** The CSS Custom Highlight API, which colors ranges without changing the page's elements, or null. */
const highlightApi = (): HighlightRegistry | null => {
  const highlights = (globalThis.CSS as { highlights?: HighlightRegistry["highlights"] } | undefined)?.highlights;
  const Highlight = (globalThis as { Highlight?: HighlightRegistry["Highlight"] }).Highlight;
  return highlights && Highlight ? { highlights, Highlight } : null;
};

/** Each highlight name's ranges, by the diff that owns them: the page has one Highlight per name, which every diff adds its ranges to. */
const highlightOwners = new Map<string, Map<object, Range[]>>();

/** Replaces owner's ranges in the page's highlights with `ranges`, by name. */
function setHighlights(owner: object, ranges: ReadonlyMap<string, Range[]>) {
  const api = highlightApi();
  if (!api) return;
  for (const name of new Set([...highlightOwners.keys(), ...ranges.keys()])) {
    const owners = highlightOwners.get(name) ?? new Map<object, Range[]>();
    const mine = ranges.get(name);
    if (mine) owners.set(owner, mine);
    else if (!owners.delete(owner)) continue;
    if (owners.size === 0) {
      highlightOwners.delete(name);
      api.highlights.delete(name);
    } else {
      highlightOwners.set(name, owners);
      api.highlights.set(name, new api.Highlight(...[...owners.values()].flat()));
    }
  }
}

/** Where Pierre placed one annotation: the element under its line that the thread is drawn into. */
interface Placed<T> {
  annotation: DiffLineAnnotation<T>;
  element: HTMLElement;
}

/**
 * What one of Diff's draws may lose, read just before it: how far the code is scrolled sideways,
 * and the element in a thread that has the focus, with the text it has selected.
 */
interface Kept {
  scrollLeft: number;
  focused: HTMLElement | null;
  selection: { start: number; end: number; direction: "forward" | "backward" | "none" } | null;
}

/** What makes Pierre draw the file anew rather than only change its styles. */
interface Drawing<T> {
  source: TokenSource;
  layout: "split" | "unified";
  annotations: readonly DiffLineAnnotation<T>[];
  excerpted: boolean;
  clicks: { marks: boolean; folds: boolean; tokens: boolean };
}

const sameDrawing = <T,>(a: Drawing<T>, b: Drawing<T>) =>
  a.layout === b.layout &&
  a.annotations === b.annotations &&
  a.excerpted === b.excerpted &&
  a.clicks.marks === b.clicks.marks &&
  a.clicks.folds === b.clicks.folds &&
  a.clicks.tokens === b.clicks.tokens &&
  sameSource(a.source, b.source);

function sameSource(a: TokenSource, b: TokenSource): boolean {
  return "fileDiff" in a && "fileDiff" in b ? a.fileDiff === b.fileDiff : "oldFile" in a && "oldFile" in b && a.oldFile === b.oldFile && a.newFile === b.newFile;
}

/**
 * A file of a patch with more rows than this draws in parts. Drawing a row costs WebKit about
 * 0.07 ms to build and lay out, so a part of PART rows takes about 35 ms.
 */
const PARTS_FROM = 1500;
/** The rows a big file's first part draws at least, and each later part adds. */
const FIRST_PART = 400;
const PART = 500;

/** The rows of a file of a patch in a layout, as Pierre counts them for a render range. */
const rowCount = (file: FileDiffMetadata, layout: "split" | "unified") => file.hunks.reduce((sum, hunk) => sum + (layout === "split" ? hunk.splitLineCount : hunk.unifiedLineCount), 0);

/** The row of the target's first line in a layout, counting from 0, as Pierre counts rows for a render range, or null when the patch doesn't have it. */
function rowOf(file: FileDiffMetadata, layout: "split" | "unified", target: DiffTarget): number | null {
  const old = target.old === true || file.type === "deleted";
  for (const hunk of file.hunks) {
    let line = old ? hunk.deletionStart : hunk.additionStart;
    let unified = hunk.unifiedLineStart;
    let split = hunk.splitLineStart;
    for (const content of hunk.hunkContent) {
      const context = content.type === "context";
      const deletions = context ? 0 : content.deletions;
      const count = context ? content.lines : old ? content.deletions : content.additions;
      if (target.start >= line && target.start < line + count) {
        const index = target.start - line;
        return layout === "split" ? split + index : unified + (context || old ? 0 : deletions) + index;
      }
      line += count;
      unified += context ? content.lines : content.deletions + content.additions;
      split += context ? content.lines : Math.max(content.deletions, content.additions);
    }
  }
  return null;
}

/** Pierre's render range for the first `drawn` rows of `rows`, with the rest standing as tall as they will likely be. */
const partRange = (drawn: number, rows: number) => ({ startingLine: 0, totalLines: drawn, bufferBefore: 0, bufferAfter: Math.max(0, rows - drawn) * ROW });

/** How near the view, in pixels, a lazy diff comes before it draws. */
const LAZY_MARGIN = 1500;

/** Pierre's row height and the height of its file header and of the bar between hunks, for a lazy diff's height until it draws. */
const ROW = 20;
const HEADER = 44;
const BETWEEN_HUNKS = 32;

/** How tall the drawn file is likely to be: Pierre's rows of the layout, its header, and a bar between hunks. */
function estimatedHeight(source: TokenSource, layout: "split" | "unified"): number {
  if ("fileDiff" in source) {
    const file = source.fileDiff;
    const rows = file.hunks.reduce((sum, hunk) => sum + (layout === "split" ? hunk.splitLineCount : hunk.unifiedLineCount), 0);
    return HEADER + rows * ROW + Math.max(0, file.hunks.length - 1) * BETWEEN_HUNKS;
  }
  // Whole files: Pierre folds unchanged lines, so this guesses high for a small change to a big file.
  const lines = (contents: string) => contents.split("\n").length;
  return HEADER + Math.min(lines(source.oldFile.contents), lines(source.newFile.contents), 200) * ROW;
}

/**
 * The nearest ancestor of element that scrolls up and down, or null for the window. `known` holds
 * the answer for ancestors met before, each with the nearest scroller at or above it, and takes the
 * answers this walk finds.
 */
function scrollerOf(element: Element, known = new Map<Element, Element | null>()): Element | null {
  const path: Element[] = [];
  let scroller: Element | null = null;
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (known.has(at)) {
      scroller = known.get(at)!;
      break;
    }
    path.push(at);
    if (/(auto|scroll|overlay)/.test(getComputedStyle(at).overflowY)) {
      scroller = at;
      break;
    }
  }
  for (const at of path) known.set(at, scroller);
  return scroller;
}

/** Lazy diffs waiting to learn their scroller, which lookUpScrollers finds for all of them together. */
let lookups: { element: Element; found: (scroller: Element | null) => void; cancelled: boolean }[] = [];

/**
 * Calls `found` with element's scroller (see scrollerOf) once the update that mounted it is done,
 * unless the returned function cancels it first. Reading an element's style makes the browser
 * apply the styles changed since the last read, and a lookup per diff as it mounted came between
 * one diff's writes and the next, and read the same ancestors again for each: a page of 200 files
 * read thousands of styles. The diffs mounted together are looked up together, after their
 * writes, and each ancestor's style is read once among them.
 */
function findScroller(element: Element, found: (scroller: Element | null) => void): () => void {
  const lookup = { element, found, cancelled: false };
  lookups.push(lookup);
  if (lookups.length === 1) queueMicrotask(lookUpScrollers);
  return () => {
    lookup.cancelled = true;
  };
}

function lookUpScrollers() {
  const batch = lookups;
  lookups = [];
  const known = new Map<Element, Element | null>();
  for (const lookup of batch) if (!lookup.cancelled) lookup.found(scrollerOf(lookup.element, known));
}

/**
 * Whether the browser keeps the reading position in scroller (or the page, for null) itself when
 * content above it changes height: it supports scroll anchoring, which WebKit before Safari 27
 * doesn't, and the page hasn't turned it off there.
 */
const anchorsScroll = (scroller: Element | null) =>
  typeof CSS !== "undefined" && CSS.supports("overflow-anchor", "auto") && getComputedStyle(scroller ?? document.documentElement).overflowAnchor !== "none";

/**
 * A file diff drawn by @pierre/diffs, from whole files or from one file of a patch, with comment threads drawn by this component's own Solid
 * tree. Pierre asks for an element per annotation and may ask again, for example when a thread is
 * inserted above it; Diff hands it the same element for the same `annotationKey`, which a Portal
 * draws the thread into once, so the thread, with its half-typed draft and checkboxes, moves with
 * that element. Each thread has its own error boundary, because an uncaught error in Solid 2.0
 * stops every update in the app.
 *
 * Moving an element out of the page takes the focus from it, and WebKit starts code it draws anew
 * at its left edge, so each draw Diff asks for gives back the sideways scroll, which Diff follows
 * from the code's scroll events, and a thread's focus and selection once Pierre has drawn. Pierre's
 * own draws (Shiki done loading, a theme change, an expanded hunk) keep each thread's element in
 * place but give back no scroll; WebKit starts them at the left edge too. A change of styles alone
 * (marks, the target, separators, folds, `css`) changes the styles inside Pierre's shadow DOM
 * without drawing the file again.
 */
export function Diff<T>(props: DiffProps<T>) {
  registerDiffTheme();
  let wrapper!: HTMLDivElement;
  let instance: TokenFileDiff<T> | undefined;
  /** This diff, as the owner of its ranges in the page's shared highlights. */
  const owner = {};
  const [placed, setPlaced] = createSignal<ReadonlyMap<string, Placed<T>>>(new Map());
  /** Each thread's element, by key, which Diff gives Pierre each time it asks for that thread. */
  const elements = new Map<string, HTMLElement>();
  /** What the draw Diff asked for last should give back, until Pierre has drawn. */
  let kept: Kept | null = null;
  /**
   * How far each code column was last scrolled sideways, from its scroll events, so a draw needn't
   * read it, which makes the browser lay out the page. A split diff's columns scroll together, but
   * one with less room stops short, so the draw gives back the furthest, as Pierre's own
   * getCodeScrollLeft reads it.
   */
  const scrolled = new Map<Element, number>();
  /** The shadow root whose scroll events Diff follows. */
  let watched: ShadowRoot | null = null;
  /** The patch file Pierre draws: the excerpt's lines when there is an excerpt, or null when none of its lines are in the patch. */
  const file = createMemo(() => (props.file && props.excerpt ? excerptFile(props.file, props.excerpt) : props.file ?? null));
  const deleted = () => props.file?.type === "deleted";
  /** The target to scroll to once Pierre has drawn its lines, which may wait for Shiki. */
  let pending: DiffTarget | null = null;
  /** Whether Pierre has a draw Diff asked for still to finish, as while Shiki loads. */
  let drawPending = false;
  /** Whether the lazy diff has come near the view; a diff without lazy draws at once. */
  const [near, setNear] = createSignal(false);
  /** Whether Pierre draws the file: once it isn't lazy, has a target, or came near the view, and from then on. */
  const drawn = createMemo((was: boolean | undefined) => was === true || !props.lazy || !!props.target || near());
  /** Whether the diff started lazy, and so stands empty, as tall as the file will likely be, until it draws. */
  const startsLazy = untrack(() => !!props.lazy);
  /** Whether Pierre's first draw has reached the page, which takes the stand-in height's place. */
  const [shown, setShown] = createSignal(false);
  /** The height the lazy diff stands at until it draws, in pixels, or null. */
  let standing: number | null = null;
  /** Whether the lazy diff came near the view from above it, as when the reader scrolls up, so drawing it moves what the reader sees. */
  let cameFromAbove = false;
  /** The scroller whose view the lazy diff watched, null for the window, once known. */
  let watchedScroller: Element | null | undefined;
  /** A big file's parts still to draw: the rows drawn so far, of how many, and the task that draws the next part. */
  let parts: { drawn: number; rows: number; timer: ReturnType<typeof setTimeout> | undefined } | null = null;
  /** Whether onDraw has been called. */
  let calledOnDraw = false;
  /** The big file Diff draws in parts, with its annotations and rows, or null for a file it draws whole. */
  let big: { source: { fileDiff: FileDiffMetadata }; lineAnnotations: DiffLineAnnotation<T>[]; rows: number } | null = null;

  /**
   * Gives a lazy diff its drawn height once Pierre's first draw is on the page. Until here the
   * wrapper keeps its stand-in height and clips what Pierre draws into it, so the page doesn't
   * shrink while Shiki loads and nothing moves while Pierre draws. A diff that stood above the view
   * then moves what the reader sees by how much taller it drew than it stood. The browser's scroll
   * anchoring makes up for that, but WebKit's does so only if the page is laid out with Pierre's
   * lines before the height changes, and misplaces the reader by hundreds of pixels otherwise; where
   * there is no anchoring, as before Safari 27, this scrolls by the difference itself. Either way
   * the browser lays out Pierre's lines there and then, which costs WebKit a quarter of a second a
   * file, so only a diff that came near from above the view pays it.
   */
  function settleHeight() {
    if (untrack(shown)) return;
    const was = standing;
    standing = null;
    if (was !== null && cameFromAbove) {
      const scroller = watchedScroller === undefined ? scrollerOf(wrapper) : watchedScroller;
      if (anchorsScroll(scroller)) wrapper.getBoundingClientRect();
      else {
        const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
        const above = wrapper.getBoundingClientRect().top + was <= viewTop;
        stand(null);
        const grew = above ? wrapper.getBoundingClientRect().height - was : 0;
        if (grew !== 0) (scroller ?? wrapper.ownerDocument.scrollingElement)?.scrollBy(0, grew);
      }
    }
    stand(null);
    setShown(true);
  }

  /** Fixes the wrapper at `height` pixels, clipping what it holds, or with null lets it take its content's height. */
  function stand(height: number | null) {
    wrapper.style.height = height === null ? "" : `${height}px`;
    wrapper.style.overflow = height === null ? "" : "clip";
  }

  /**
   * Scrolls the pending target's first line into view, and with `done` forgets the target. Pierre
   * empties the file for a moment as it draws again, which drops a scroll made before, so a target
   * stays pending until Pierre's onPostRender has scrolled to it.
   */
  function scrollToPending(done: boolean) {
    const cell = pending && wrapper.querySelector("diffs-container")?.shadowRoot?.querySelector(numberCell(pending.start, untrack(deleted) || pending.old === true));
    if (!cell) return;
    if (done) pending = null;
    cell.scrollIntoView?.({ block: "center" });
  }

  /** Follows the code's sideways scroll in Pierre's shadow root, which its scroll events don't leave. */
  function watchScroll() {
    const root = wrapper.querySelector("diffs-container")?.shadowRoot ?? null;
    if (!root || root === watched) return;
    watched = root;
    root.addEventListener(
      "scroll",
      (event) => {
        const target = event.target;
        if (target instanceof Element && target.matches("code, [data-code]")) scrolled.set(target, target.scrollLeft);
      },
      { capture: true, passive: true },
    );
  }

  /** Reads what a draw may lose. */
  function keep(): Kept {
    const active = wrapper.ownerDocument.activeElement;
    const focused = active instanceof HTMLElement && wrapper.contains(active) ? active : null;
    const field = focused instanceof HTMLTextAreaElement || focused instanceof HTMLInputElement ? focused : null;
    const selection = field && field.selectionStart !== null && field.selectionEnd !== null ? { start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection ?? "none" } : null;
    for (const column of scrolled.keys()) if (!column.isConnected) scrolled.delete(column);
    return { scrollLeft: Math.max(0, ...scrolled.values()), focused, selection };
  }

  /** Gives back what Pierre's draw lost: the sideways scroll, and a thread's focus while nothing else has it. */
  function restore({ scrollLeft, focused, selection }: Kept) {
    if (scrollLeft > 0) instance?.setCodeScrollLeft(scrollLeft);
    const active = wrapper.ownerDocument.activeElement;
    if (!focused?.isConnected || (active !== null && active !== wrapper.ownerDocument.body)) return;
    focused.focus({ preventScroll: true });
    if (selection) (focused as HTMLTextAreaElement | HTMLInputElement).setSelectionRange(selection.start, selection.end, selection.direction);
  }

  /** Whether a click ends a text selection, such as the user selecting a line to comment on, rather than clicking a line or a word. */
  const selecting = () => {
    const selection = wrapper.ownerDocument.getSelection();
    return selection !== null && !selection.isCollapsed;
  };

  /** Pierre's options. setOptions replaces every option, so the callbacks go in each time. */
  const options = (layout: "split" | "unified", css: string, excerpted: boolean, clicks: { marks: boolean; folds: boolean; tokens: boolean }): FileDiffOptions<T, undefined> => ({
    theme: DIFF_THEME,
    themeType: "dark",
    diffStyle: layout,
    unsafeCSS: css,
    preferredHighlighter: highlighterType(),
    // Between an excerpt's hunks, the lines left out may hold changes too, so they get a plain
    // separator rather than Pierre's "10 unmodified lines".
    ...(excerpted ? { hunkSeparators: "simple" as const } : {}),
    // Pierre gives every line number a pointer while it has a click handler, so only marks with onClick get one.
    ...(clicks.marks
      ? {
          onLineNumberClick: ({ lineNumber, annotationSide }: { lineNumber: number; annotationSide: "deletions" | "additions" }) => {
            if ((annotationSide === "deletions") !== untrack(deleted)) return;
            const marks = untrack(() => props.marks);
            const mark = marks?.ranges.find((item) => lineNumber >= item.start && lineNumber <= item.end);
            if (mark) marks?.onClick?.(mark.id);
          },
        }
      : {}),
    // Pierre gives every line a pointer while it has a line click handler; sectionStyles gives the pointer back to only the folds' first lines.
    ...(clicks.folds
      ? {
          onLineClick: ({ lineNumber, annotationSide }: { lineNumber: number; annotationSide: "deletions" | "additions" }) => {
            if (annotationSide === "deletions" || selecting()) return;
            const folds = untrack(() => props.folds);
            const fold = folds?.ranges.find((item) => item.start === lineNumber);
            if (fold) folds?.onClick?.(fold.start);
          },
        }
      : {}),
    // A token click handler makes Pierre draw each token as its own element, with its column.
    ...(clicks.tokens
      ? {
          onTokenClick: (token: DiffTokenEventBaseProps) => {
            if (selecting()) return;
            untrack(() => props.onTokenClick)?.({ line: token.lineNumber, old: token.side === "deletions", start: token.lineCharStart, end: token.lineCharEnd, text: token.tokenText });
          },
        }
      : {}),
    // Pierre calls this from the effect below or, while Shiki loads, from its own callback. The
    // element starts empty; the <For> below draws the thread into it. Pierre puts the element into
    // a wrapper of its own, which it may build again, so a key keeps its element and its thread
    // moves with it rather than being drawn into another element.
    renderAnnotation: (annotation) => {
      const key = props.annotationKey?.(annotation) ?? `${annotation.side}:${annotation.lineNumber}`;
      const element = elements.get(key) ?? document.createElement("div");
      elements.set(key, element);
      setPlaced((map) => new Map(map).set(key, { annotation, element }));
      return element;
    },
    // Pierre removes a stale annotation's element without saying so, so after each render drop the
    // threads whose element has left the page.
    onPostRender: () => {
      for (const [key, element] of elements) if (!element.isConnected) elements.delete(key);
      setPlaced((map) => new Map([...map].filter(([, entry]) => entry.element.isConnected)));
      watchScroll();
      settleHeight();
      if (kept) restore(kept);
      kept = null;
      // A file drawn plain while its colors load gets drawn again, so the target stays pending for that draw.
      drawPending = instance?.colorsPending() ?? false;
      scrollToPending(!drawPending);
      paintHighlights();
      nameParts();
    },
  });

  /**
   * Each column of code Pierre drew scrolls sideways on its own, so it takes the focus, with a name
   * such as "score.go, new lines", for the arrow keys to scroll it (axe's
   * "scrollable-region-focusable"). Pierre's buttons that show unchanged lines hold only an icon, so
   * they get a name from the count beside them. Pierre's onPostRender calls this after each draw.
   */
  function nameParts() {
    const root = wrapper.querySelector("diffs-container")?.shadowRoot;
    if (!root) return;
    const name = untrack(() => props.file?.name ?? props.newFile?.name ?? props.oldFile?.name);
    for (const code of root.querySelectorAll<HTMLElement>("[data-code]")) {
      const which = code.hasAttribute("data-deletions") ? "old lines" : code.hasAttribute("data-additions") ? "new lines" : "lines";
      const label = name ? `${name}, ${which}` : `Diff, ${which}`;
      if (code.getAttribute("aria-label") === label) continue;
      code.tabIndex = 0;
      code.setAttribute("role", "group");
      code.setAttribute("aria-label", label);
    }
    for (const button of root.querySelectorAll<HTMLElement>("[data-expand-button]:not([data-expand-all-button])")) {
      const lines = button.closest("[data-separator-wrapper]")?.querySelector("[data-unmodified-lines]")?.textContent?.trim();
      if (!lines) continue;
      // The name says which way Pierre's arrow opens the lines, as its icon shows.
      const way = button.hasAttribute("data-expand-up") ? ", upward" : button.hasAttribute("data-expand-down") ? ", downward" : "";
      button.setAttribute("aria-label", `Show more of the ${lines}${way}`);
    }
  }

  /** What Pierre last drew, and the styles it has. */
  let last: { drawing: Drawing<T>; css: string } | null = null;
  // Drive Pierre from an effect, not onSettled: with Shiki loaded, Pierre draws annotations
  // synchronously, and Solid's dev build throws if that happens inside onSettled.
  createEffect(
    () => ({
      drawn: drawn(),
      // A patch file none of whose lines are in the excerpt draws nothing.
      source: props.file ? (file() ? { fileDiff: file()! } : null) : { oldFile: props.oldFile, newFile: props.newFile },
      layout: props.layout ?? "split",
      annotations: props.annotations ?? NO_ANNOTATIONS,
      css: [FOCUS_STYLES, markStyles(props.marks?.ranges ?? [], props.target ?? null, deleted()), sectionStyles(file(), props.separators ?? [], props.folds?.ranges ?? [], props.folds?.onClick !== undefined), props.css ?? ""].filter(Boolean).join("\n"),
      excerpted: props.excerpt !== undefined,
      clicks: { marks: props.marks?.onClick !== undefined, folds: props.folds?.onClick !== undefined && props.folds.ranges.length > 0, tokens: props.onTokenClick !== undefined },
      onTokens: props.onTokens ?? null,
    }),
    ({ drawn, source, layout, annotations, css, excerpted, clicks, onTokens }) => {
      if (!source || !drawn) return;
      const drawing: Drawing<T> = { source, layout, annotations, excerpted, clicks };
      if (instance && last && sameDrawing(last.drawing, drawing)) {
        if (last.css === css) return;
        // Only the styles changed: Pierre takes them without drawing the file again.
        instance.setOptions(options(layout, css, excerpted, clicks));
        instance.applyStyles();
        last = { drawing, css };
        return;
      }
      const fresh = !last || !sameSource(last.drawing.source, source) || last.drawing.layout !== layout;
      kept = keep();
      // A diff that hands over its tokens highlights on the main thread, where they are made.
      if (instance) instance.setOptions(options(layout, css, excerpted, clicks));
      else {
        instance = new TokenFileDiff<T>(options(layout, css, excerpted, clicks), onTokens ? undefined : diffWorkers());
        instance.onRerender = drawAgain;
      }
      instance.setTokenTarget(onTokens, source);
      last = { drawing, css };
      drawPending = true;
      const lineAnnotations = [...annotations];
      const patchFile = "fileDiff" in source ? (source.fileDiff ?? null) : null;
      const rows = patchFile ? rowCount(patchFile, layout) : 0;
      if (rows <= PARTS_FROM) {
        big = null;
        stopParts();
        instance.render({ ...source, lineAnnotations, containerWrapper: wrapper, forceRender: true });
        drewWhole();
        return;
      }
      // A big file draws in parts: the first now, through the target's line if there is one, and
      // the rest a part per task, so no task holds the page long. The target effect below runs
      // after this one, so a new file's target is read from the props.
      big = { source: { fileDiff: patchFile! }, lineAnnotations, rows };
      const target = fresh ? (untrack(() => props.target) ?? null) : pending;
      const targetRow = target ? rowOf(patchFile!, layout, target) : null;
      // Drawn again while its parts still come, as for a thread, it draws again the rows it had;
      // drawn again whole, it draws whole, as a smaller file does.
      drawParts(Math.max(targetRow === null ? 0 : targetRow + PART, fresh ? 0 : (parts?.drawn ?? rows)));
    },
  );

  /**
   * Draws the big file from its first row through row `through` (at least FIRST_PART) now, and
   * the rest a part per task. Pierre tokenizes the file in the first render, so there its lines
   * tokenize as Pierre draws them: each part tokenizes its own.
   */
  function drawParts(through: number) {
    stopParts();
    const drawing = big;
    if (!drawing || !instance) return;
    const { source, lineAnnotations, rows } = drawing;
    const part = { drawn: Math.min(rows, Math.max(FIRST_PART, through)), rows, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    parts = part;
    const draw = (forceRender: boolean) => withLazyTokens(() => instance!.render({ ...source, lineAnnotations, containerWrapper: wrapper, forceRender, renderRange: partRange(part.drawn, rows) }));
    const after = () => {
      if (part.drawn < rows) part.timer = setTimeout(next, 0);
      else {
        parts = null;
        drewWhole();
      }
    };
    const next = () => {
      part.timer = undefined;
      if (parts !== part) return;
      part.drawn = Math.min(rows, part.drawn + PART);
      draw(false);
      after();
    };
    draw(true);
    after();
  }

  /**
   * Pierre's own draws of the file, as when its colors arrive from a worker or once the
   * highlighter loads, draw a big file in parts again, from the rows above the bottom of the
   * window: rows below the window may stand empty for a moment, none the reader sees. Pierre
   * would draw every row in one task.
   */
  function drawAgain(): boolean {
    if (!big) return false;
    const top = wrapper.getBoundingClientRect().top;
    const bottom = wrapper.ownerDocument.defaultView?.innerHeight ?? 0;
    drawParts(Math.ceil((bottom - top) / ROW) + PART);
    return true;
  }

  /** Calls onDraw the first time every line of the file is on the page. */
  function drewWhole() {
    if (calledOnDraw) return;
    calledOnDraw = true;
    untrack(() => props.onDraw)?.();
  }

  /** Stops drawing a big file's parts, as when Diff draws again. */
  function stopParts() {
    if (parts?.timer !== undefined) clearTimeout(parts.timer);
    parts = null;
  }

  // Until it draws, a lazy diff stands as tall as the file will likely be.
  createEffect(
    () => (startsLazy && !shown() && (props.file ? file() : props.oldFile) ? estimatedHeight(props.file ? { fileDiff: file()! } : { oldFile: props.oldFile!, newFile: props.newFile! }, props.layout ?? "split") : null),
    (height) => {
      standing = height;
      stand(height);
    },
  );

  // A lazy diff watches its wrapper until it comes near the view of its scroller, the one the page
  // names or the one found once the mount is done. Without a scroller the root is the document, not
  // the default (the top window's view), which ignores rootMargin in a cross-origin frame such as a
  // plugin page's.
  createEffect(
    () => !drawn(),
    (waiting) => {
      if (!waiting) return;
      if (typeof IntersectionObserver === "undefined") {
        setNear(true);
        return;
      }
      const lazy = untrack(() => props.lazy);
      const margin = typeof lazy === "object" ? (lazy.margin ?? LAZY_MARGIN) : LAZY_MARGIN;
      let observer: IntersectionObserver | undefined;
      const watch = (scroller: Element | null) => {
        watchedScroller = scroller;
        observer = new IntersectionObserver(
          (entries) => {
            const entry = entries.find((item) => item.isIntersecting);
            if (!entry) return;
            // The root's bounds take in the margin; the view starts `margin` below their top.
            cameFromAbove = entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0) + margin;
            setNear(true);
          },
          { root: scroller ?? wrapper.ownerDocument, rootMargin: `${margin}px 0px` },
        );
        observer.observe(wrapper);
      };
      const root = typeof lazy === "object" ? lazy.root : undefined;
      let cancel: (() => void) | undefined;
      if (root === undefined) cancel = findScroller(wrapper, watch);
      else watch(root);
      return () => {
        cancel?.();
        observer?.disconnect();
      };
    },
  );

  /** Puts this diff's highlights on the lines Pierre drew; Pierre's onPostRender calls it again after each draw. */
  function paintHighlights() {
    const root = wrapper.querySelector("diffs-container")?.shadowRoot;
    const ranges = new Map<string, Range[]>();
    for (const highlight of (root ? untrack(() => props.highlights) : null) ?? []) {
      const row = root!.querySelector(codeRow(highlight.line, highlight.old === true));
      const range = row && rangeIn(row, highlight.start, highlight.end);
      if (range) ranges.set(highlight.name, [...(ranges.get(highlight.name) ?? []), range]);
    }
    setHighlights(owner, ranges);
  }
  createEffect(() => props.highlights, paintHighlights);

  // After the render above, which the same change runs first. A new target changes only Diff's
  // styles, so this scrolls now. Only while a draw is still to finish, such as once Shiki loads,
  // which empties the file for a moment, does the target stay pending for it; otherwise a later
  // draw, such as for a new comment thread, would scroll back to it.
  createEffect(() => props.target, (target) => {
    pending = target ?? null;
    scrollToPending(!drawPending);
  });
  onSettled(() => () => {
    stopParts();
    instance?.cleanUp();
    setHighlights(owner, new Map());
  });

  return (
    <div class="pt-diff">
      <Show when={props.file && !file()}>
        <p class="pt-diff-empty">None of these lines are in the patch.</p>
      </Show>
      <div ref={wrapper} />
      <For each={[...placed()]} keyed={([key]) => key}>
        {(entry) => {
          // A Portal draws its children anew each time its mount is read again, even as the same
          // element, so it reads the element only when it changes, not with each new annotation.
          const mount = createMemo(() => entry()[1].element);
          return (
            <Portal mount={mount()}>
              <Errored fallback={(error) => <p class="pt-diff-thread-error">This comment could not be shown: {String(error())}</p>}>
                {untrack(() => props.renderAnnotation?.(() => entry()[1].annotation))}
              </Errored>
            </Portal>
          );
        }}
      </For>
    </div>
  );
}

/** The ring on a column of code that has the focus, drawn inside it, as Pierre's columns clip. */
const FOCUS_STYLES = "[data-code]:focus-visible{outline:var(--s-focus-ring-width) solid var(--s-focus-ring-color);outline-offset:calc(-1 * var(--s-focus-ring-width))}";

/** The annotations of a diff that has none, one array, so a draw with none again matches the last. */
const NO_ANNOTATIONS: readonly never[] = [];
