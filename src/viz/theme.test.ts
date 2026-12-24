import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { themeCss } from "../../theme";
import { contrast, over, themeColor } from "../test/contrast";

const FILLS = ["fill-danger", "fill-warning", "fill-neutral", "fill-success", "fill-accent", "fill-accent-muted", "fill-neutral-subtle"];
const SERIES = Array.from({ length: 16 }, (_, i) => `series-${i + 1}`);
const DARKEST = Number(/const DARKEST = (\d+);/.exec(readFileSync("src/viz/Heatmap.tsx", "utf8"))![1]) / 100;

describe("viz colors", () => {
  for (const mode of ["light", "dark"] as const) {
    const color = (name: string) => themeColor(themeCss, name, mode);
    const background = color("background");
    // A chart's surface: a card or a dialog the chart sits on.
    const surface = color("surface-elevated");

    it(`gives the 16 series 16 colors, at 4.5:1 on the background, for the numbers written in them, and 3:1 on the surface in ${mode}`, () => {
      expect(new Set(SERIES.map((name) => color(`chart-${name}`).join())).size).toBe(16);
      for (const name of SERIES) {
        expect({ name, ok: contrast(color(`chart-${name}`), background) >= 4.5 }).toEqual({ name, ok: true });
        expect({ name, ok: contrast(color(`chart-${name}`), surface) >= 3 }).toEqual({ name, ok: true });
      }
    });

    it(`keeps the tone words at 4.5:1 or more on the background and the surface in ${mode}`, () => {
      for (const name of ["chart-positive", "chart-negative", "chart-warning", "chart-neutral"])
        for (const [under, on] of [["background", background], ["surface", surface]] as const) {
          expect({ name, under, ok: contrast(color(name), on) >= 4.5 }).toEqual({ name, under, ok: true });
        }
    });

    it(`keeps treemap labels at 4.5:1 or more on each fill and on a busy tile's lighter stripe in ${mode}`, () => {
      for (const name of FILLS) {
        const fill = color(`chart-${name}`);
        // A busy tile's stripes: the fill, and color-mix(in srgb, fill 50%, --s-background).
        for (const [part, under] of [["fill", fill], ["stripe", over(fill, 0.5, background)]] as const) {
          expect({ name, part, ok: contrast(color("chart-fill-text"), under) >= 4.5 }).toEqual({ name, part, ok: true });
        }
      }
    });

    it(`keeps the treemap fills apart from each other in ${mode}`, () => {
      expect(new Set(FILLS.map((name) => color(`chart-${name}`).join())).size).toBe(FILLS.length);
    });

    it(`keeps heatmap text at 4.5:1 or more on the darkest cell in ${mode}`, () => {
      const cell = over(color("chart-heat"), DARKEST, background);
      expect(contrast(color("text"), cell)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
