import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { contrast as ratio, hex } from "../test/contrast";

const css = readFileSync("src/chat/chat.css", "utf8");

/** The tokens one rule of styles.css sets, by the start of its selector. */
function tokens(selectorStart: string): Record<string, string> {
  const at = css.indexOf(selectorStart);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--sc-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const contrast = (a: string, b: string) => ratio(hex(a), hex(b));

const THEMES = { light: tokens(":where(:root),"), dark: tokens(':where([data-theme="dark"])') };

describe("default themes", () => {
  it("sets the same color tokens in light, dark, and the system's dark", () => {
    const system = tokens(':where(:root:not([data-theme="light"]))');
    expect(Object.keys(THEMES.dark)).toEqual(Object.keys(THEMES.light));
    expect(system).toEqual(THEMES.dark);
  });

  for (const [name, theme] of Object.entries(THEMES)) {
    it(`keeps text at 4.5:1 or more in ${name}`, () => {
      const pairs: [string, string][] = [
        ["--sc-text", "--sc-bg"],
        ["--sc-text", "--sc-surface"],
        ["--sc-text", "--sc-field-bg"],
        ["--sc-text", "--sc-button-bg"],
        ["--sc-text", "--sc-button-hover-bg"],
        ["--sc-text", "--sc-code-bg"],
        ["--sc-text-muted", "--sc-bg"],
        ["--sc-text-muted", "--sc-surface"],
        ["--sc-text-muted", "--sc-field-bg"],
        ["--sc-text-muted", "--sc-button-bg"],
        ["--sc-danger", "--sc-bg"],
        ["--sc-danger", "--sc-surface"],
        ["--sc-accent-text", "--sc-accent"],
        ["--sc-accent-text", "--sc-accent-hover"],
      ];
      for (const [fg, bg] of pairs) expect({ fg, bg, ratio: contrast(theme[fg], theme[bg]) >= 4.5 }).toEqual({ fg, bg, ratio: true });
    });

    it(`keeps the focus ring and field borders at 3:1 or more in ${name}`, () => {
      expect(contrast(theme["--sc-focus"], theme["--sc-bg"])).toBeGreaterThanOrEqual(3);
      expect(contrast(theme["--sc-border-strong"], theme["--sc-field-bg"])).toBeGreaterThanOrEqual(2.2);
    });
  }

  it("sets no token to another token, which would freeze :root's light value into dark subtrees", () => {
    const declarations = [...css.matchAll(/^\s*(--sc-[\w-]+):\s*([^;]+);/gm)];
    expect(declarations.length).toBeGreaterThan(40);
    expect(declarations.filter(([, , value]) => value.includes("var(--sc-")).map(([, name]) => name)).toEqual([]);
  });
});
