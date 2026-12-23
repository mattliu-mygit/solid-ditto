import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { contrast, hex, over } from "../test/contrast";

const viz = readFileSync("src/viz/viz.css", "utf8");
const chat = readFileSync("src/chat/chat.css", "utf8");

/** The custom properties one rule sets, by the start of its selector. */
function tokens(css: string, selectorStart: string): Record<string, string> {
  const at = css.indexOf(selectorStart);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const THEMES = {
  light: { ...tokens(chat, ":where(:root),"), ...tokens(viz, ":where(:root),") },
  dark: { ...tokens(chat, ':where([data-theme="dark"])'), ...tokens(viz, ':where([data-theme="dark"])') },
};
const FILLS = ["--dt-fill-danger", "--dt-fill-warning", "--dt-fill-neutral", "--dt-fill-success"];
const SERIES = Array.from({ length: 16 }, (_, i) => `--dt-series-${i + 1}`);
const DARKEST = Number(/const DARKEST = (\d+);/.exec(readFileSync("src/viz/Heatmap.tsx", "utf8"))![1]) / 100;

describe("viz colors", () => {
  it("sets the same colors in light, dark, and the system's dark", () => {
    const light = tokens(viz, ":where(:root),");
    const dark = tokens(viz, ':where([data-theme="dark"])');
    expect(Object.keys(light)).toEqual([...SERIES, "--dt-good", "--dt-bad", "--dt-warn", "--dt-neutral", "--dt-heat", ...FILLS, "--dt-fill-text"]);
    expect(Object.keys(dark)).toEqual(Object.keys(light));
    expect(tokens(viz, ':where(:root:not([data-theme="light"]))')).toEqual(dark);
    expect(new Set(SERIES.map((name) => light[name])).size).toBe(16);
    expect(new Set(SERIES.map((name) => dark[name])).size).toBe(16);
  });

  for (const [name, theme] of Object.entries(THEMES)) {
    it(`keeps the series colors at 4.5:1 on the background, for the numbers written in them, and 3:1 on the surface in ${name}`, () => {
      for (const token of SERIES) {
        expect({ token, ok: contrast(hex(theme[token]), hex(theme["--sc-bg"])) >= 4.5 }).toEqual({ token, ok: true });
        expect({ token, ok: contrast(hex(theme[token]), hex(theme["--sc-surface"])) >= 3 }).toEqual({ token, ok: true });
      }
    });

    it(`keeps the tone words at 4.5:1 or more on the background and the surface in ${name}`, () => {
      for (const token of ["--dt-good", "--dt-bad", "--dt-warn", "--dt-neutral"])
        for (const background of ["--sc-bg", "--sc-surface"]) {
          expect({ token, background, ok: contrast(hex(theme[token]), hex(theme[background])) >= 4.5 }).toEqual({ token, background, ok: true });
        }
    });

    it(`keeps treemap labels at 4.5:1 or more on each fill and on a busy tile's lighter stripe in ${name}`, () => {
      for (const token of FILLS) {
        const fill = hex(theme[token]);
        // A busy tile's stripes: the fill, and color-mix(in srgb, fill 50%, --sc-bg).
        for (const [part, color] of [["fill", fill], ["stripe", over(fill, 0.5, hex(theme["--sc-bg"]))]] as const) {
          expect({ token, part, ok: contrast(hex(theme["--dt-fill-text"]), color) >= 4.5 }).toEqual({ token, part, ok: true });
        }
      }
    });

    it(`keeps the four treemap fills apart from each other in ${name}`, () => {
      expect(new Set(FILLS.map((token) => theme[token])).size).toBe(4);
    });

    it(`keeps heatmap text at 4.5:1 or more on the darkest cell in ${name}`, () => {
      const cell = over(hex(theme["--dt-heat"]), DARKEST, hex(theme["--sc-bg"]));
      expect(contrast(hex(theme["--sc-text"]), cell)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
