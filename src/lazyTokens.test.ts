import { describe, expect, it, vi } from "vitest";
import { DIFF_THEME } from "./diffTheme";
import { sharedHighlighter } from "./highlight";
import { lazyTokenizing, whenTokenized, withLazyTokens } from "./lazyTokens";

/** TypeScript of `count` lines, with comments and template strings that run across lines, so a slice must continue its grammar state. */
const code = (count: number) =>
  Array.from({ length: count }, (_, index) => (index % 40 === 10 ? "/* a comment" : index % 40 === 12 ? "that ends */ const t = `a template" : index % 40 === 13 ? "still ${index} in it` ;" : `const v${index} = "s" + ${index}; // note`)).join("\n");

describe("lazy tokens", () => {
  it("tokenize a big file a slice at a time as its lines are read, exactly as one call does", async () => {
    const highlighter = await sharedHighlighter(["typescript"]);
    lazyTokenizing(highlighter);
    const raw = (highlighter as unknown as { raw: { codeToTokens: (...args: unknown[]) => unknown } }).raw;
    const options = { lang: "typescript", theme: DIFF_THEME, includeExplanation: "scopeName" } as Parameters<typeof highlighter.codeToTokens>[1];
    const source = code(2400);
    const whole = highlighter.codeToTokens(source, options).tokens;
    const calls = vi.spyOn(raw, "codeToTokens");
    const lazy = withLazyTokens(() => highlighter.codeToTokens(source, options).tokens);
    expect(lazy.length).toBe(2400);
    const done = vi.fn();
    whenTokenized(lazy, done);
    // Reading a line tokenizes only the slices through it.
    expect(lazy[600]![0]!.content).toBe(whole[600]![0]!.content);
    const sliced = calls.mock.calls.length;
    expect(sliced).toBeLessThan(5);
    expect(done).not.toHaveBeenCalled();
    expect(lazy.map((line) => [...line])).toEqual(whole);
    expect(done).toHaveBeenCalledOnce();
    calls.mockRestore();
  });

  it("leave small code and calls outside a big draw as one call", async () => {
    const highlighter = await sharedHighlighter(["typescript"]);
    lazyTokenizing(highlighter);
    const options = { lang: "typescript", theme: DIFF_THEME } as Parameters<typeof highlighter.codeToTokens>[1];
    expect(Array.isArray(Object.getPrototypeOf(withLazyTokens(() => highlighter.codeToTokens(code(50), options).tokens)))).toBe(true);
    const outside = highlighter.codeToTokens(code(2400), options).tokens;
    const then = vi.fn();
    whenTokenized(outside, then);
    expect(then).toHaveBeenCalledOnce();
  });
});
