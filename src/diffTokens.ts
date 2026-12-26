import { areDiffRenderOptionsEqual, FileDiff, getFiletypeFromFileName, getHighlighterIfLoaded, type DiffsHighlighter, type FileContents, type FileDiffMetadata, type FileDiffOptions, type ThemedToken } from "@pierre/diffs";
import type { WorkerPoolManager } from "@pierre/diffs/worker";
import { scopedTokens, type CodeToken } from "./highlight";
import { lazyTokenizing, stillTokenizing, whenTokenized } from "./lazyTokens";

/**
 * The tokens of the lines one Diff draws, with their scopes, as Pierre's highlighter made them:
 * each line's tokens by its line number, the new file's in `new` and the old file's in `old`.
 * Pierre highlights each hunk's side as one piece of code, so a line's tokens are those it has in
 * its hunk, as highlightCode would give for the hunk's lines.
 */
export interface DiffTokens {
  /** The grammar Pierre picked from the file's name, such as "typescript". */
  language: string;
  new: ReadonlyMap<number, CodeToken[]>;
  old: ReadonlyMap<number, CodeToken[]>;
}

type Collect = (code: string, language: string, tokens: ThemedToken[][]) => void;
type CodeToTokens = DiffsHighlighter["codeToTokens"];

/** What collects the tokens of the codeToTokens calls being made now: the Diff whose Pierre render is running, if it asked for tokens. */
let collecting: Collect | null = null;
const patched = new WeakSet<DiffsHighlighter>();

/**
 * Makes the shared highlighter's codeToTokens, while a Diff collects, ask Shiki for each token's
 * scopes too and hand the tokens to that Diff. Shiki then tokenizes each line a second time for
 * the scopes, which costs less than highlighting the file again; it colors the same.
 */
function patch(highlighter: DiffsHighlighter) {
  if (patched.has(highlighter)) return;
  patched.add(highlighter);
  const original: CodeToTokens = highlighter.codeToTokens.bind(highlighter);
  highlighter.codeToTokens = ((code, options) => {
    const collect = collecting;
    if (!collect) return original(code, options);
    // Pierre's types leave out Shiki's includeExplanation, which its Shiki highlighter passes on.
    const result = original(code, { ...options, includeExplanation: "scopeName" } as unknown as Parameters<CodeToTokens>[1]);
    collect(code, String(options.lang ?? "text"), result.tokens);
    return result;
  }) as CodeToTokens;
}

/** Runs work with collect collecting the tokens of the highlighter calls it makes. */
function collectingWith<R>(collect: Collect, work: () => R): R {
  const before = collecting;
  collecting = collect;
  try {
    return work();
  } finally {
    collecting = before;
  }
}

/** Lines joined as Pierre joins them for the highlighter: each with its own line ending, but the last's. */
const joined = (lines: readonly string[]) => lines.join("").replace(/\r?\n$/, "");

/** What Diff gives Pierre to draw: one file of a patch, or a file's old and new contents. */
export type TokenSource = { fileDiff: FileDiffMetadata } | { oldFile: FileContents; newFile: FileContents };

/**
 * The pieces of code Pierre highlights for a file, with the line numbers of their lines: each
 * hunk's old and new side, for a file of a patch, and the whole old and new file, for a file Pierre
 * has whole. Keyed by the code, each with its line numbers, in the order Pierre highlights them.
 */
function piecesOf(source: TokenSource): Map<string, { old: boolean; numbers: number[] }[]> {
  const pieces = new Map<string, { old: boolean; numbers: number[] }[]>();
  const add = (old: boolean, code: string, count: number, first = 1) => {
    if (count === 0) return;
    pieces.set(code, [...(pieces.get(code) ?? []), { old, numbers: Array.from({ length: count }, (_, index) => first + index) }]);
  };
  if (!("fileDiff" in source)) {
    for (const [old, contents] of [[true, source.oldFile.contents], [false, source.newFile.contents]] as const) {
      const code = contents.replace(/\r?\n$/, "");
      if (contents !== "") add(old, code, code.split("\n").length);
    }
    return pieces;
  }
  const file = source.fileDiff;
  for (const hunk of file.hunks) {
    const olds: string[] = [];
    const news: string[] = [];
    for (const part of hunk.hunkContent) {
      const context = part.type === "context";
      const deletions = context ? part.lines : part.deletions;
      const additions = context ? part.lines : part.additions;
      for (let index = 0; index < deletions; index += 1) olds.push(file.deletionLines[part.deletionLineIndex + index] ?? "");
      for (let index = 0; index < additions; index += 1) news.push(file.additionLines[part.additionLineIndex + index] ?? "");
    }
    add(true, joined(olds), olds.length, hunk.deletionStart);
    add(false, joined(news), news.length, hunk.additionStart);
  }
  return pieces;
}

/** The diffs whose file a worker is highlighting, by their hunk renderer, until the worker answers. */
const askedWorkers = new Map<object, TokenFileDiff<unknown>>();
/** Each hunk renderer's diff. */
const owners = new WeakMap<object, TokenFileDiff<unknown>>();
const watchedPools = new WeakSet<WorkerPoolManager>();

/** Whether Pierre colors none of the file, as for a name it finds no grammar for (its isDiffPlainText). */
const plainText = (diff: FileDiffMetadata) =>
  (diff.lang ?? getFiletypeFromFileName(diff.name)) === "text" && (diff.lang ?? (diff.prevName != null ? getFiletypeFromFileName(diff.prevName) : "text")) === "text";

/**
 * Notes each diff whose file the pool starts highlighting, so the diff knows its colors are on
 * their way, and draws those files again if the pool's workers fail: Pierre then drops their asks
 * unanswered and leaves a file it drew plain meanwhile plain, where drawing it again colors it on
 * the main thread.
 */
function watchPool(pool: WorkerPoolManager) {
  if (watchedPools.has(pool)) return;
  watchedPools.add(pool);
  const ask = pool.highlightDiffAST.bind(pool);
  pool.highlightDiffAST = (instance, diff) => {
    // The pool answers nothing for a plain-text file or one whose colors it holds.
    const cached = pool.getDiffResultCache(diff);
    const owner = owners.get(instance);
    if (owner && !plainText(diff) && !(cached && areDiffRenderOptionsEqual(cached.options, pool.getDiffRenderOptions()))) askedWorkers.set(instance, owner);
    ask(instance, diff);
  };
  // The pool's one initialization, which creating it may already have started, so this gets the
  // promise it runs rather than wrapping the method. A pool that already failed would start again.
  if (pool.isWorkingPool()) pool.initialize().catch(() => {
    for (const [renderer, owner] of askedWorkers) {
      askedWorkers.delete(renderer);
      owner.rerender();
    }
  });
}

/**
 * Pierre's FileDiff that hands the tokens its highlighter makes to `onTokens`, once per highlight
 * of its file. Pierre highlights either in render, with the highlighter loaded, or once it has
 * loaded, through the renderer's initializeHighlighter; both run here with this diff collecting.
 * A call whose code is none of the file's pieces, such as the plain text of a file too big to
 * highlight, is left out.
 */
export class TokenFileDiff<T> extends FileDiff<T> {
  /** Whether Pierre is highlighting this file on the main thread, after drawing it plain. */
  private highlighting = false;
  private onTokens: ((tokens: DiffTokens) => void) | null = null;
  private source: TokenSource | null = null;
  private pieces = new Map<string, { old: boolean; numbers: number[] }[]>();
  private tokens: { language: string; new: Map<number, CodeToken[]>; old: Map<number, CodeToken[]> } | null = null;
  private queued = false;

  /** Hands the tokens of `source`, what Pierre draws, to onTokens, or to nothing with null. */
  setTokenTarget(onTokens: ((tokens: DiffTokens) => void) | null, source: TokenSource) {
    this.onTokens = onTokens;
    const same = this.source && ("fileDiff" in source ? "fileDiff" in this.source && this.source.fileDiff === source.fileDiff : "oldFile" in this.source && this.source.oldFile === source.oldFile && this.source.newFile === source.newFile);
    if (same && (this.pieces.size > 0 || !onTokens)) return;
    this.source = source;
    this.pieces = onTokens ? piecesOf(source) : new Map();
    this.tokens = null;
    this.waiting = new Set();
  }

  private collect: Collect = (code, language, tokens) => {
    const found = this.pieces.get(code)?.shift();
    if (!found || !this.onTokens) return;
    // A big file's lines tokenize as Diff draws its parts, so the file's tokens are handed over
    // once every side's are, not when a short side is done first.
    if (!stillTokenizing(tokens)) return this.collected(found, language, tokens);
    const sides = this.waiting;
    const side = {};
    sides.add(side);
    whenTokenized(tokens, () => {
      sides.delete(side);
      if (sides === this.waiting) this.collected(found, language, tokens);
    });
  };

  /** The sides of this source still tokenizing, which hold the hand-over until they are done. */
  private waiting = new Set<object>();

  private collected(found: { old: boolean; numbers: number[] }, language: string, tokens: ThemedToken[][]) {
    if (this.tokens?.language !== language) this.tokens = { language, new: new Map(), old: new Map() };
    const lines = this.tokens[found.old ? "old" : "new"];
    scopedTokens(tokens).forEach((line, index) => lines.set(found.numbers[index]!, line));
    // A file's pieces come in one render or one highlight; hand them over once it ends.
    if (this.queued || this.waiting.size > 0) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      // A side that started tokenizing after this was queued hands everything over once it is done.
      if (this.waiting.size > 0) return;
      // The next highlight of the same file finds its pieces again.
      if (this.source) this.pieces = piecesOf(this.source);
      if (this.tokens) this.onTokens?.({ language: this.tokens.language, new: new Map(this.tokens.new), old: new Map(this.tokens.old) });
    });
  }

  /**
   * Whether Pierre drew the file plain and is highlighting it, on the main thread or in a worker,
   * so it will draw the file again, colored, which empties it for a moment.
   */
  colorsPending(): boolean {
    return this.highlighting || askedWorkers.has(this.hunksRenderer);
  }

  override cleanUp(...args: Parameters<FileDiff<T>["cleanUp"]>) {
    askedWorkers.delete(this.hunksRenderer);
    return super.cleanUp(...args);
  }

  /** Draws the file again in Pierre's place, as Diff draws a big file in parts; true when it did. */
  onRerender: (() => boolean) | null = null;

  override rerender() {
    if (this.onRerender?.()) return;
    super.rerender();
  }

  /** Puts the options' unsafeCSS into the shadow DOM without drawing the file again, as Pierre's own render does last. */
  applyStyles() {
    this.injectUnsafeCSS();
  }

  override render(...args: Parameters<FileDiff<T>["render"]>): boolean {
    const loaded = getHighlighterIfLoaded();
    if (loaded) lazyTokenizing(loaded);
    if (!this.onTokens) return super.render(...args);
    if (loaded) patch(loaded);
    return collectingWith(this.collect, () => super.render(...args));
  }

  protected override createHunksRenderer(options: FileDiffOptions<T, undefined>) {
    const renderer = super.createHunksRenderer(options);
    // Pierre's renderer highlights a file it drew plain through asyncHighlight on the main
    // thread, or asks the pool, which answers with onHighlightSuccess or onHighlightError.
    const internals = renderer as unknown as { asyncHighlight(...args: unknown[]): Promise<unknown> };
    const highlight = internals.asyncHighlight.bind(renderer);
    internals.asyncHighlight = (...args) => {
      this.highlighting = true;
      const done = highlight(...args);
      const settle = () => (this.highlighting = false);
      done.then(settle, settle);
      return done;
    };
    owners.set(renderer, this as TokenFileDiff<unknown>);
    if (this.workerManager) watchPool(this.workerManager);
    for (const name of ["onHighlightSuccess", "onHighlightError"] as const) {
      const answer = renderer[name].bind(renderer) as (...args: unknown[]) => void;
      (renderer[name] as (...args: unknown[]) => void) = (...args) => {
        askedWorkers.delete(renderer);
        answer(...args);
      };
    }
    const initialize = renderer.initializeHighlighter.bind(renderer);
    // Pierre highlights with the highlighter this resolves to once it has loaded, outside render.
    renderer.initializeHighlighter = async () => {
      const highlighter = await initialize();
      if (!this.onTokens) return highlighter;
      patch(highlighter);
      const collect = this.collect;
      return Object.create(highlighter, {
        codeToTokens: { value: ((code, codeOptions) => collectingWith(collect, () => highlighter.codeToTokens(code, codeOptions))) as CodeToTokens },
      }) as DiffsHighlighter;
    };
    return renderer;
  }
}
