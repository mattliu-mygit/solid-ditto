import { defaultPreset } from "@sigil-ui/presets";
import { describe, expect, it } from "vitest";
import { theme, themeCss } from "../theme";
import { contrast, mixLab, oklch, over, themeColor } from "./test/contrast";

const text = "'Katagami Text', system-ui, sans-serif";
const mono = "'Katagami Mono', ui-monospace, monospace";

/** The dotted paths of the leaves that differ between two token objects. */
function changedPaths(before: unknown, after: unknown, path = ""): string[] {
  if (typeof before !== "object" || before === null || typeof after !== "object" || after === null) {
    return Object.is(before, after) ? [] : [path];
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].flatMap((key) =>
    changedPaths((before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key], path ? `${path}.${key}` : key),
  );
}

/** The code token colors that color syntax, as opposed to the code's font and selection. */
const SYNTAX = ["comment-color", "keyword-color", "string-color", "number-color", "function-color"];

describe("theme", () => {
  it("matches the committed CSS variables", async () => {
    await expect(themeCss).toMatchFileSnapshot("./theme/sigil.css");
  });

  it("writes one :root block, with each color that differs in dark mode once, as light-dark()", () => {
    expect(themeCss.match(/\{/g)).toEqual(["{"]);
    const value = (name: string) => new RegExp(`^  --s-${name}: (.+);$`, "m").exec(themeCss)?.[1];
    expect(value("background")).toBe("light-dark(oklch(1 0 0), oklch(0.1871 0.0043 84.5917))");
    for (const [name, color] of Object.entries(theme.tokens.colors as Record<string, string | { light: string; dark: string }>)) {
      if (typeof color === "object") expect([name, value(name)]).toEqual([name, `light-dark(${color.light}, ${color.dark})`]);
    }
  });

  it("uses Katagami Text for text and Katagami Mono for code in every font variable", () => {
    const fonts = Object.fromEntries(
      [...themeCss.matchAll(/^\s*(--s-[\w-]*(?:font|family)[\w-]*):\s*([^;]+);/gm)]
        .filter(([, name]) => !/size|weight/.test(name))
        .map(([, name, value]) => [name, value]),
    );
    expect(fonts).toEqual({
      "--s-font-display": text,
      "--s-font-body": text,
      "--s-font-mono": mono,
      "--s-heading-family": text,
      "--s-button-font-family": "inherit",
      "--s-code-font-family": mono,
    });
  });

  it("changes Sigil's default preset only in the fonts, the dark colors, the code colors, the chart colors, and the card border", () => {
    const fonts = ["code.font-family", "typography.font-body", "typography.font-display", "typography.font-mono", "typography.heading-family"];
    const changed = changedPaths(defaultPreset.tokens, theme.tokens);
    expect(changed.filter((path) => !/^colors\.|^code\.(?!font-family)|^dataViz\./.test(path)).sort()).toEqual([...fonts, "borders.card-border"].sort());
    expect(changed.filter((path) => path.startsWith("dataViz.")).sort()).toEqual(
      ["series-1", "series-2", "series-3", "series-4", "series-5", "positive", "negative", "neutral"].map((name) => `dataViz.${name}`).sort(),
    );
  });

  it("keeps Sigil's light colors, except the muted and subtle text and the syntax colors", () => {
    // A color that has one value in Sigil, such as success or a code color, becomes light-dark() of
    // Sigil's color and the night one; any other color has a light and a dark value.
    const light = (value: string | { light: string }, sigil: string) =>
      typeof value === "object" ? value.light : value.startsWith(`light-dark(${sigil}, `) ? sigil : value;
    const sigilColors = defaultPreset.tokens.colors as unknown as Record<string, string | { light: string }>;
    for (const [name, value] of Object.entries(theme.tokens.colors as Record<string, string | { light: string }>)) {
      if (name === "text-muted" || name === "text-subtle") continue;
      const sigil = sigilColors[name];
      const sigilLight = typeof sigil === "object" ? sigil.light : sigil;
      expect([name, light(value, sigilLight)]).toEqual([name, sigilLight]);
    }
    const sigilCode = defaultPreset.tokens.code as Record<string, string>;
    for (const [name, value] of Object.entries(theme.tokens.code as Record<string, string>)) {
      if (name === "font-family" || SYNTAX.includes(name)) continue;
      expect([name, light(value, sigilCode[name])]).toEqual([name, sigilCode[name]]);
    }
  });

  it("draws every light syntax color at 4.5:1 or more on the code background, on added and deleted lines, and on a changed word in them", () => {
    const colors = defaultPreset.tokens.colors as unknown as Record<string, string | { light: string }>;
    const light = (name: string) => {
      const value = colors[name];
      return oklch(typeof value === "object" ? value.light : value);
    };
    // The code background is Sigil's surface. Pierre mixes an added or deleted line's background in
    // Lab, 88% of the code background with success or error, and tints a changed word in it with
    // success or error at 15% opacity.
    const code = light("surface");
    const backgrounds = { code, added: mixLab(code, light("success"), 0.88), deleted: mixLab(code, light("error"), 0.88) };
    const all = { ...backgrounds, "added word": over(light("success"), 0.15, backgrounds.added), "deleted word": over(light("error"), 0.15, backgrounds.deleted) };
    const tokens = theme.tokens.code as Record<string, string>;
    const low = SYNTAX.flatMap((name) => {
      const color = oklch(/^light-dark\((oklch\([^)]*\)), /.exec(tokens[name])![1]);
      return Object.entries(all)
        .map(([background, value]) => [name, background, Math.round(contrast(color, value) * 100) / 100] as const)
        .filter(([, , ratio]) => ratio < 4.5);
    });
    expect(low).toEqual([]);
  });

  for (const mode of ["light", "dark"] as const) {
    const color = (name: string) => themeColor(themeCss, name, mode);

    it(`keeps text at 4.5:1 or more on what the chat and the controls draw it on in ${mode}`, () => {
      const pairs: [string, string][] = [
        ["text", "background"],
        ["text", "surface-elevated"],
        ["text", "secondary-hover"],
        ["text", "code-bg"],
        ["text-muted", "background"],
        ["text-muted", "surface-elevated"],
        ["error", "background"],
        ["error", "surface-elevated"],
        ["primary-contrast", "primary"],
        ["primary-contrast", "primary-hover"],
      ];
      for (const [text, under] of pairs) expect({ text, under, ok: contrast(color(text), color(under)) >= 4.5 }).toEqual({ text, under, ok: true });
    });

    // Quiet text, Ditto's and the pages', sits on the background and every surface: cards and code
    // on the surface, menus and hovered rows on the elevated one, wells and included draft comments
    // on the sunken one. Muted text also sits on a button's fill and on a hovered button's or a
    // highlighted menu item's, the darkest fill in light mode and the lightest in dark mode. Each
    // stays lighter than the text above it, so the hierarchy holds.
    it(`keeps muted and subtle text at 4.5:1 or more on every surface they sit on in ${mode}`, () => {
      const surfaces = ["background", "surface", "surface-elevated", "surface-sunken", "code-bg"];
      const under = { "text-muted": [...surfaces, "secondary", "secondary-hover"], "text-subtle": surfaces };
      const low = Object.entries(under).flatMap(([text, fills]) =>
        fills.map((fill) => [text, fill, Math.round(contrast(color(text), color(fill)) * 100) / 100] as const).filter(([, , ratio]) => ratio < 4.5),
      );
      expect(low).toEqual([]);
      const ratio = (text: string) => contrast(color(text), color("background"));
      expect(ratio("text-secondary")).toBeGreaterThan(ratio("text-muted"));
      expect(ratio("text-muted")).toBeGreaterThan(ratio("text-subtle"));
    });

    it(`keeps the focus ring at 3:1 or more on the background in ${mode}`, () => {
      expect(contrast(color("focus-ring-color"), color("background"))).toBeGreaterThanOrEqual(3);
    });
  }
});
