import type { DiffsHighlighter, ThemedToken } from "@pierre/diffs";

/**
 * Tokenizing a big file for Diff, a slice of lines at a time, as Pierre reads them.
 *
 * Pierre asks Shiki for a whole hunk side's tokens in one call, and Shiki takes about 40 ms per
 * thousand lines in WebKit, twice that with scopes, all in the task that draws the file's first
 * rows. While Diff draws a big file in parts, the highlighter hands Pierre a list of lines that
 * tokenizes a slice the first time Pierre reads a line past those done, continuing from the last
 * slice's grammar state, which tokenizes exactly as one call does. Pierre builds a row's elements
 * only when it draws the row, so each part tokenizes its own lines.
 */

/** Code of more lines than this tokenizes in slices while Diff draws a big file in parts. */
export const LAZY_FROM = 1000;
/** The lines one slice tokenizes. */
const SLICE = 250;

/** How the lines of a lazy result say how far they are tokenized, and call back once done. */
const LAZY = Symbol("ditto.lazyTokens");

interface Lazy {
  done(): boolean;
  /** Runs `then` once every line is tokenized: at once if they are. */
  whenDone(then: () => void): void;
}

type Tokenize = (code: string, options: Record<string, unknown>) => { tokens: ThemedToken[][]; grammarState?: unknown; [key: string]: unknown };

/** How many draws of a big file are running: while any is, big code tokenizes lazily. */
let lazyDraws = 0;
const patched = new WeakSet<object>();

/** Runs work, such as Pierre's render of a big file's first part, with big code tokenizing as Pierre reads it. */
export function withLazyTokens<R>(work: () => R): R {
  lazyDraws += 1;
  try {
    return work();
  } finally {
    lazyDraws -= 1;
  }
}

/**
 * Makes the shared highlighter tokenize big code lazily inside withLazyTokens. Only Shiki's
 * highlighters, whose `raw` Shiki core takes a grammar state; Pierre's own "highlights" engine
 * tokenizes as before.
 */
export function lazyTokenizing(highlighter: DiffsHighlighter) {
  const raw = (highlighter as unknown as { raw?: { codeToTokens: Tokenize } }).raw;
  if (!raw || typeof raw.codeToTokens !== "function" || patched.has(raw)) return;
  patched.add(raw);
  const original: Tokenize = raw.codeToTokens.bind(raw);
  raw.codeToTokens = (code, options) => {
    if (lazyDraws === 0 || options.grammarState !== undefined) return original(code, options);
    const starts = lineStarts(code);
    return starts.length > LAZY_FROM ? lazyResult(code, starts, options, original) : original(code, options);
  };
}

/** Where each line of code starts, as Shiki splits lines (at \n, after any \r). */
function lineStarts(code: string): number[] {
  const starts = [0];
  for (let at = code.indexOf("\n"); at !== -1; at = code.indexOf("\n", at + 1)) starts.push(at + 1);
  return starts;
}

/** Code's tokens as a list of lines that tokenizes them a slice at a time as they are read. */
function lazyResult(code: string, starts: number[], options: Record<string, unknown>, tokenize: Tokenize) {
  const count = starts.length;
  const lines: ThemedToken[][] = new Array(count);
  let done = 0;
  let state: unknown;
  let waiting: (() => void)[] = [];
  /** The end of line `index`, before its line break. */
  const end = (index: number) => (index + 1 < count ? starts[index + 1]! - 1 - (code[starts[index + 1]! - 2] === "\r" ? 1 : 0) : code.length);
  const slice = () => {
    const last = Math.min(count, done + SLICE) - 1;
    const result = tokenize(code.slice(starts[done], end(last)), done === 0 ? options : { ...options, grammarState: state });
    const offset = starts[done]!;
    result.tokens.forEach((line, index) => {
      lines[done + index] = offset === 0 ? line : line.map((token) => ({ ...token, offset: token.offset + offset }));
    });
    state = result.grammarState;
    done = last + 1;
    return result;
  };
  /** Tokenizes slices until line `index` is done. */
  const through = (index: number) => {
    while (done <= index && done < count) slice();
    if (done >= count && waiting.length > 0) {
      const then = waiting;
      waiting = [];
      for (const run of then) run();
    }
  };
  const lazy: Lazy = {
    done: () => done >= count,
    whenDone(then) {
      if (done >= count) then();
      else waiting.push(then);
    },
  };
  /** A line not yet tokenized: reading anything of it tokenizes through it. */
  const pendingLine = (index: number) =>
    new Proxy([] as ThemedToken[], {
      get: (_target, property) => {
        through(index);
        const line = lines[index]!;
        const value = Reflect.get(line, property, line) as unknown;
        return value;
      },
      has: (_target, property) => (through(index), Reflect.has(lines[index]!, property)),
      ownKeys: () => (through(index), Reflect.ownKeys(lines[index]!)),
      getOwnPropertyDescriptor: (_target, property) => {
        through(index);
        const descriptor = Reflect.getOwnPropertyDescriptor(lines[index]!, property);
        // A proxy over an empty array must say its length can't be deleted, as the array's is.
        return descriptor && property === "length" ? { ...descriptor, configurable: false } : descriptor ? { ...descriptor, configurable: true } : undefined;
      },
    });
  const pending = new Map<number, ThemedToken[]>();
  const first = slice();
  const tokens = new Proxy(lines, {
    get: (target, property, receiver) => {
      if (property === LAZY) return lazy;
      if (property === "length") return count;
      if (typeof property === "string" && /^\d+$/.test(property)) {
        const index = Number(property);
        if (index < done || index >= count) return target[index];
        let line = pending.get(index);
        if (!line) pending.set(index, (line = pendingLine(index)));
        return line;
      }
      // Anything else, such as map or an iterator, reads every line.
      through(count - 1);
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
  return {
    ...first,
    tokens,
    get grammarState() {
      through(count - 1);
      return state;
    },
  };
}

/** Runs `then` once every line of `tokens` is tokenized: at once, unless they are a lazy result's lines still being read. */
export function whenTokenized(tokens: readonly unknown[], then: () => void) {
  const lazy = (tokens as unknown as { [LAZY]?: Lazy })[LAZY];
  if (lazy && !lazy.done()) lazy.whenDone(then);
  else then();
}

/** Whether `tokens` are a lazy result's lines not all tokenized yet. */
export function stillTokenizing(tokens: readonly unknown[]): boolean {
  const lazy = (tokens as unknown as { [LAZY]?: Lazy })[LAZY];
  return !!lazy && !lazy.done();
}
