import { defaultPreset } from "@sigil-ui/presets";
import { readFileSync } from "node:fs";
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

/** The light colors theme.ts sets in place of Sigil's, for contrast. */
const LIGHT_OVERRIDES = ["text-muted", "text-subtle", "success", "warning", "error"];

/** The colors that say a status: a StatusDot, a form's error, a Diff's added and deleted lines, a mark. */
const STATUS = ["success", "warning", "error"];

/** Each rule of a CSS file: its selectors, comments dropped, and its declarations. */
const rulesOf = (file: string) =>
  [...readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector.split(",").map((part) => part.trim()),
    declarations: Object.fromEntries([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])),
  }));
const componentRules = rulesOf("src/components.css");
const chatRules = rulesOf("src/chat/chat.css");

/** The value of `property` in the last rule of `rules` (src/components.css's by default) that names `selector` and sets it. */
function componentValue(selector: string, property: string, rules = componentRules): string {
  const rule = [...rules].reverse().find((each) => each.selectors.includes(selector) && property in each.declarations);
  if (!rule) throw new Error(`no rule sets ${property} on ${selector}`);
  return rule.declarations[property];
}

/** The --s-* variable a CSS value reads in `mode`: var(--s-name), or light-dark() of two of them. */
function variableOf(value: string, mode: "light" | "dark"): string {
  const pair = /^light-dark\(var\(--s-([\w-]+)\), var\(--s-([\w-]+)\)\)$/.exec(value);
  const one = /var\(--s-([\w-]+)\)/.exec(value);
  const name = pair ? pair[mode === "light" ? 1 : 2] : one?.[1];
  if (!name) throw new Error(`not a Sigil variable: ${value}`);
  return name;
}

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

  it("keeps Sigil's light colors, except the muted and subtle text, the status colors, and the syntax colors", () => {
    // A color that has one value in Sigil, such as success or a code color, becomes light-dark() of
    // Sigil's color and the night one; any other color has a light and a dark value.
    const light = (value: string | { light: string }, sigil: string) =>
      typeof value === "object" ? value.light : value.startsWith(`light-dark(${sigil}, `) ? sigil : value;
    const sigilColors = defaultPreset.tokens.colors as unknown as Record<string, string | { light: string }>;
    for (const [name, value] of Object.entries(theme.tokens.colors as Record<string, string | { light: string }>)) {
      if (LIGHT_OVERRIDES.includes(name)) continue;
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
    const light = (name: string) => themeColor(themeCss, name, "light");
    // The code background is Sigil's surface. Pierre mixes an added or deleted line's background in
    // Lab, 88% of the code background with the success-muted or error-muted tint src/components.css
    // hands it, and tints a changed word in it with success or error at 15% opacity.
    const code = light("surface");
    const backgrounds = { code, added: mixLab(code, light("success-muted"), 0.88), deleted: mixLab(code, light("error-muted"), 0.88) };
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

    // A status color is text in a form's error, a failed step, a Diff's line numbers and +/- signs,
    // and a Diff mark's line numbers, on the background, every surface, and its own tint. Pierre
    // draws an added or deleted line's background as color-mix(in lab) of the code background, 88%
    // in light mode and 80% in dark, with the success-muted or error-muted tint src/components.css
    // hands it, and a line number's as 91% and 85% of it with the success or error color itself; a
    // mark draws the warning color over its line numbers at 16% opacity (src/Diff.tsx). As a status
    // dot, the context ring, or the context bar, it is a graphic that needs 3:1 on a button's fills
    // and a highlighted ListRow's.
    it(`keeps the status colors at 4.5:1 or more as text and 3:1 or more as marks on what they sit on in ${mode}`, () => {
      const code = color("code-bg");
      const [line, number] = mode === "light" ? [0.88, 0.91] : [0.8, 0.85];
      const surfaces = ["background", "surface", "surface-elevated", "surface-sunken", "code-bg"];
      const row = variableOf(componentValue('.pt-list-row[aria-selected="true"]', "background"), mode);
      const low = STATUS.flatMap((status) => {
        const text: [string, ReturnType<typeof color>][] = [...surfaces, `${status}-muted`].map((fill) => [fill, color(fill)]);
        if (status === "warning") text.push(["a Diff mark", over(color(status), 0.16, code)]);
        else text.push(["a Diff line", mixLab(code, color(`${status}-muted`), line)], ["a Diff line number", mixLab(code, color(status), number)]);
        const marks = ["secondary", "secondary-hover", row].map((fill) => [fill, color(fill)] as const);
        return [...text.map(([fill, under]) => [status, fill, under, 4.5] as const), ...marks.map(([fill, under]) => [status, fill, under, 3] as const)]
          .map(([name, fill, under, least]) => [name, fill, Math.round(contrast(color(name), under) * 100) / 100, least] as const)
          .filter(([, , ratio, least]) => ratio < least);
      });
      expect(low).toEqual([]);
    });

    // A hovered or selected ListRow's fill shows on the page, its text keeps 4.5:1 on it, its status
    // dot 3:1, and a selected row's bar 3:1.
    it(`draws a hovered or selected ListRow on a fill that shows, with its text, dot, and bar readable on it, in ${mode}`, () => {
      const fills = [":hover", '[aria-current="true"]', '[aria-selected="true"]'].map((state) => variableOf(componentValue(`.pt-list-row${state}`, "background"), mode));
      expect(new Set(fills).size).toBe(1);
      const fill = color(fills[0]);
      const bars = ['[aria-current="true"]', '[aria-selected="true"]'].map((state) => {
        const shadow = componentValue(`.pt-list-row${state}`, "box-shadow");
        expect(shadow).toMatch(/^inset [1-9]\d*px 0 0 var\(--s-[\w-]+\)$/);
        return variableOf(shadow, mode);
      });
      const parts = {
        title: componentValue(".pt-list-row-title", "color"),
        "count and children": componentValue(".pt-list-row", "color"),
        meta: componentValue(".pt-list-row-meta", "color"),
      };
      const ratio = (name: string) => Math.round(contrast(color(name), fill) * 100) / 100;
      const low = [
        ...Object.entries(parts).map(([part, value]) => [part, variableOf(value, mode), 4.5] as const),
        ...STATUS.map((status) => ["status dot", status, 3] as const),
        ...bars.map((bar) => ["selected bar", bar, 3] as const),
      ]
        .map(([part, name, least]) => [part, name, ratio(name), least] as const)
        .filter(([, , value, least]) => value < least);
      expect(low).toEqual([]);
      // A step a reader sees from the page, as Radix's and Carbon's hover fills are (1.2:1 or more).
      expect(contrast(fill, color("background"))).toBeGreaterThanOrEqual(1.2);
    });

    // The user's message is a bubble on the page: its fill shows against the background (1.1:1 or
    // more, as a light chat's gray bubble does on white), and its text and muted time read on it.
    it(`draws the user's message on a fill that shows on the page, with its text readable on it, in ${mode}`, () => {
      const fill = variableOf(componentValue('.sc-message[data-role="user"]', "background", chatRules), mode);
      expect(Math.round(contrast(color(fill), color("background")) * 100) / 100).toBeGreaterThanOrEqual(1.1);
      for (const text of ["text", "text-muted"]) expect({ text, ok: contrast(color(text), color(fill)) >= 4.5 }).toEqual({ text, ok: true });
    });

    it(`keeps the focus ring at 3:1 or more on the background in ${mode}`, () => {
      expect(contrast(color("focus-ring-color"), color("background"))).toBeGreaterThanOrEqual(3);
    });
  }
});
