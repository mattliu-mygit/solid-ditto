import { areLanguagesAttached } from "@pierre/diffs";
import { describe, expect, it, vi } from "vitest";
import { highlightCode, warmHighlighter } from "./index";

describe("highlightCode", () => {
  it("gives the grammar's own tokens with their scopes, for a page that reads the code's structure", async () => {
    const lines = await highlightCode("func limit(n int) int {\n\treturn n // }\n}\n", "go", { scopes: true });
    const first = lines![0]!.map((token) => [token.content, token.scopes!.at(-1)]);
    expect(first.slice(0, 3)).toEqual([
      ["func", "keyword.function.go"],
      [" ", "source.go"],
      ["limit", "entity.name.function.go"],
    ]);
    // Without scopes, Shiki joins tokens of one color, such as "(n " here.
    expect((await highlightCode("func limit(n int) int {}", "go"))![0]!.map((token) => token.content)).toContain("(n ");
    expect(lines![1]!.find((token) => token.content.includes("}"))!.scopes).toContain("comment.line.double-slash.go");
  });

  it("returns null for a language Shiki has no grammar for", async () => {
    expect(await highlightCode("x", "no-such-language", { scopes: true })).toBeNull();
  });
});

describe("configureHighlighter", () => {
  it("uses the WebAssembly engine when asked and the page allows it, and the JavaScript engine when the page refuses it", async () => {
    vi.resetModules();
    const allowed = await import("./highlight");
    allowed.configureHighlighter({ engine: "wasm" });
    expect(allowed.highlighterType()).toBe("shiki-wasm");
    allowed.configureHighlighter({});
    expect(allowed.highlighterType()).toBe("shiki-js");

    // Pierre's canUseWASM compiles a tiny module, which a policy without 'wasm-unsafe-eval' refuses;
    // scripts/bench.mjs checks that in Chrome and WebKit under the plugin page's policy.
    vi.resetModules();
    vi.doMock("@pierre/diffs", async (original) => ({ ...(await original<typeof import("@pierre/diffs")>()), canUseWASM: () => false }));
    const refused = await import("./highlight");
    refused.configureHighlighter({ engine: "wasm" });
    expect(refused.highlighterType()).toBe("shiki-js");
    vi.doUnmock("@pierre/diffs");
  });
});

describe("warmHighlighter", () => {
  it("loads the grammars of the languages and files named, skipping a language Shiki has no grammar for", async () => {
    await warmHighlighter({ languages: ["rust", "no-such-language"], paths: ["src/limits.go", "README"] });
    expect(areLanguagesAttached(["rust", "go"])).toBe(true);
    expect(areLanguagesAttached("python")).toBe(false);
  });
});
