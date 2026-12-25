import { canUseWASM, getFiletypeFromFileName, getSharedHighlighter, type DiffsHighlighter, type HighlighterTypes, type ThemedToken } from "@pierre/diffs";
import { getOrCreateWorkerPoolSingleton, type WorkerPoolManager } from "@pierre/diffs/worker";
import { DIFF_THEME, registerDiffTheme } from "./diffTheme";

/**
 * One colored piece of a highlighted line. `color` is a Sigil variable, such as var(--s-code-string-color).
 * With `scopes`, each piece is one token of the grammar, with its TextMate scope names from the
 * outermost, such as ["source.ts", "meta.function.ts", "entity.name.function.ts"].
 */
export interface CodeToken {
  content: string;
  color?: string;
  scopes?: string[];
}

/** A Shiki token with includeExplanation: the grammar's tokens it joins, each with its scopes. */
type ExplainedToken = Pick<ThemedToken, "content" | "color"> & { explanation?: { content: string; scopes: { scopeName: string }[] }[] };

/** Shiki's tokens with includeExplanation: "scopeName" as CodeTokens, one per grammar token, each with its scopes. */
export function scopedTokens(lines: readonly ExplainedToken[][]): CodeToken[][] {
  return lines.map((line) =>
    line.flatMap(({ content, color, explanation }) =>
      explanation ? explanation.map((part) => ({ content: part.content, color, scopes: part.scopes.map((scope) => scope.scopeName) })) : [{ content, color, scopes: [] }],
    ),
  );
}

/** How Diff, Markdown, and highlightCode highlight code; see configureHighlighter. */
export interface HighlighterSettings {
  /**
   * Shiki's regex engine. "js" (the default) runs the grammars' regexes as JavaScript RegExps.
   * "wasm" runs them in Oniguruma compiled to WebAssembly, as VS Code does, which needs
   * 'wasm-unsafe-eval' in the page's Content Security Policy; where the policy or the browser
   * refuses WebAssembly, Ditto uses "js" instead.
   */
  engine?: "js" | "wasm";
  /**
   * Highlights Diff's files in a pool of Web Workers, off the page's main thread. `create` makes
   * one worker running @pierre/diffs' worker, such as, with Vite,
   * `import DiffWorker from "@pierre/diffs/worker/worker-portable.js?worker&inline"` and
   * `create: () => new DiffWorker()`; `size` is how many (default 2). Where the page's policy or
   * the browser refuses the workers, Diff highlights on the main thread. A Diff with `onTokens`
   * always highlights on the main thread, which hands it the tokens.
   */
  workers?: { create(): Worker; size?: number };
}

let settings: HighlighterSettings = {};
let type: HighlighterTypes | undefined;
let pool: WorkerPoolManager | null | undefined;

/**
 * Chooses how Ditto highlights code, for the whole page. Call it once, before the first Diff or
 * Markdown draws: Shiki keeps the engine it first loads with.
 */
export function configureHighlighter(next: HighlighterSettings): void {
  settings = { ...next };
  type = undefined;
  pool = undefined;
}

/** The Shiki engine the settings ask for and the page allows, as Pierre names it. */
export function highlighterType(): HighlighterTypes {
  // canUseWASM compiles a tiny module, which a policy without 'wasm-unsafe-eval' refuses.
  return (type ??= settings.engine === "wasm" && canUseWASM() ? "shiki-wasm" : "shiki-js");
}

/**
 * The workers that highlight Diff's files, or undefined when the settings name none or they failed
 * to start, as when the page's policy refuses them: Diff then highlights on the main thread. A
 * failed pool is never handed out again, since starting it again would ask for the workers again
 * and leave the files drawn meanwhile plain.
 */
export function diffWorkers(): WorkerPoolManager | undefined {
  if (pool === undefined) {
    const workers = settings.workers;
    pool = workers
      ? getOrCreateWorkerPoolSingleton({
          poolOptions: {
            workerFactory: workers.create,
            poolSize: workers.size ?? 2,
            // A refused worker is the expected fallback, not an error worth the console.
            onWorkerError: (event) => event.preventDefault(),
          },
          highlighterOptions: { theme: DIFF_THEME, preferredHighlighter: highlighterType() },
        })
      : null;
  }
  return pool?.isWorkingPool() ? pool : undefined;
}

/** The shared Shiki highlighter, with the Sigil theme and `languages` loaded. */
export function sharedHighlighter(languages: readonly string[]): Promise<DiffsHighlighter> {
  registerDiffTheme();
  return getSharedHighlighter({ themes: [DIFF_THEME], langs: [...languages], preferredHighlighter: highlighterType() });
}

/**
 * Highlights code with the Shiki highlighter Diff already uses and the same Sigil theme, so the app
 * has one highlighter. Returns the lines' tokens, or null when Shiki has no grammar for the
 * language. Shiki loads each grammar the first time it is needed. With `scopes`, the tokens are the
 * grammar's own, which Shiki otherwise joins while they share a color, each with its scopes, for a
 * page that reads the code's structure, such as where its functions start. A Diff's `onTokens`
 * hands over the same tokens of the lines it draws, without highlighting them again.
 */
export async function highlightCode(code: string, language: string, options: { scopes?: boolean } = {}): Promise<CodeToken[][] | null> {
  try {
    const highlighter = await sharedHighlighter([language]);
    if (!options.scopes) {
      return highlighter.codeToTokens(code, { lang: language, theme: DIFF_THEME }).tokens.map((line) => line.map(({ content, color }) => ({ content, color })));
    }
    // Pierre's types leave out Shiki's includeExplanation, which its Shiki highlighter passes on;
    // highlight.test checks that the scopes come back.
    const { tokens } = highlighter.codeToTokens(code, { lang: language, theme: DIFF_THEME, includeExplanation: "scopeName" } as Parameters<typeof highlighter.codeToTokens>[1]);
    return scopedTokens(tokens as ExplainedToken[][]);
  } catch {
    return null;
  }
}

/** Resolves once the browser is idle, or at the latest after `timeout` ms; WebKit has no requestIdleCallback, so there it waits a task. */
const idle = (timeout = 1000) =>
  new Promise<void>((resolve) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => resolve(), { timeout }) : setTimeout(resolve, 0)));

/**
 * Loads Shiki, the Sigil theme, and the grammars of `languages` (Shiki's names, such as
 * "typescript") and of the files `paths` names (by extension, as Diff picks a file's grammar)
 * while the page is idle, so the first Diff or code block draws its colors without waiting for
 * them; with workers, starts them too. Resolves once they are loaded; a language Shiki has no
 * grammar for is skipped.
 */
export async function warmHighlighter(options: { languages?: readonly string[]; paths?: readonly string[] } = {}): Promise<void> {
  const languages = [...new Set([...(options.languages ?? []), ...(options.paths ?? []).map((path) => getFiletypeFromFileName(path))])].filter((language) => language !== "text");
  await idle();
  const highlighter = await sharedHighlighter([]);
  for (const language of languages) {
    await idle();
    try {
      await sharedHighlighter([language]);
      // A first line compiles the grammar's opening rules, which the first draw would otherwise pay for.
      highlighter.codeToTokens("x", { lang: language, theme: DIFF_THEME });
    } catch {
      // No grammar by this name; Diff draws such a file as plain text.
    }
  }
  await diffWorkers()?.initialize(languages as Parameters<WorkerPoolManager["initialize"]>[0]).catch(() => undefined);
}
