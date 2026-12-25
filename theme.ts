// Ditto's theme, which the core, the chat, and the charts all read: Sigil's `default` preset with
// these overrides: Katagami Text for all text and Katagami Mono for code; a night palette for dark
// mode (warm near-neutral grays, body text at 16.0:1 on the background instead of Sigil's 18.9:1,
// and syntax colors in rose, sage, gold, and peach); muted and subtle text, the status colors, and
// syntax colors in light mode darker than Sigil's, for contrast; a card border that names its color; and the charts'
// palette in Sigil's chart tokens. Light mode keeps Sigil's other colors. Every color that differs
// in dark mode is light-dark() of its two values, so each is written once. src/theme.test.ts checks
// that src/theme/sigil.css equals what this produces; `npx vitest run src/theme.test.ts -u` rewrites it.
import { compileToCss, mergePresets, type ColorTokens, type DeepPartial } from "@sigil-ui/tokens";
import { defaultPreset } from "@sigil-ui/presets";

const text = "'Katagami Text', system-ui, sans-serif";
const mono = "'Katagami Mono', ui-monospace, monospace";

// The dark palette. Sigil accepts only functional color syntax, so each color is OKLCH, with the hex
// it equals beside it.
const night = {
  background: "oklch(0.1871 0.0043 84.5917)", // #141311
  surface: "oklch(0.2488 0.0063 78.2094)", // #23211e
  "surface-elevated": "oklch(0.3048 0.0072 95.2966)", // #302f2b
  "surface-sunken": "oklch(0.1582 0.0041 106.8627)", // #0d0d0b
  secondary: "oklch(0.3442 0.007 95.2622)", // #3a3935
  "secondary-hover": "oklch(0.3938 0.0067 95.229)", // #474642
  text: "oklch(0.9502 0.0176 73.0745)", // #f6ede2, 16.0:1 on the background
  "primary-hover": "oklch(0.9813 0.0175 81.3328)", // #fff8ec
  "text-secondary": "oklch(0.8041 0.013 75.3456)", // #c4beb6, 10.1:1
  // Muted text keeps 4.5:1 on every fill Ditto draws it on, a hovered button's or a highlighted menu
  // item's included (4.55:1); subtle text on the background and every surface (4.70:1 or more).
  "text-muted": "oklch(0.77 0.0108 58.1594)", // #bab3ae, 8.9:1
  "text-subtle": "oklch(0.683 0.0112 67.6385)", // #9e9892, 6.5:1
  "text-disabled": "oklch(0.4694 0.0108 78.222)", // #5e5a54
  border: "oklch(0.4208 0.007 84.5858)", // #4f4d49, 2.2:1
  "border-muted": "oklch(0.367 0.0085 97.5574)", // #403f3a
  "border-strong": "oklch(0.4857 0.0083 88.6967)", // #615f5a
  // A true green rather than a yellow-green, so it stays apart from the orange warning for a reader
  // with red-green color blindness.
  success: "oklch(0.8207 0.1203 148.2061)", // #8cda98
  warning: "oklch(0.7893 0.1405 70.2513)", // #f3a948
  error: "oklch(0.6991 0.1447 30.8757)", // #ea7865
  // Selection and a diff's modified-file icon: the palette's one cool color, a muted gray-violet.
  info: "oklch(0.7674 0.0347 298.9015)", // #b6afc7
  // A diff's added and deleted line backgrounds come from these two.
  "success-muted": "oklch(0.2909 0.0557 147.8464)", // #16331b
  "error-muted": "oklch(0.2751 0.0643 24.9929)", // #421917
  "warning-muted": "oklch(0.2804 0.0445 77.9324)", // #35260d
  "info-muted": "oklch(0.2706 0.032 300.4562)", // #292334
};

/** `color` with the given opacity, as Sigil writes its own translucent colors. */
const alpha = (color: string, opacity: number) => color.replace(")", ` / ${opacity})`);

const darkColors: Record<string, string> = {
  ...night,
  // The primary button is the body text color on the background: 16.0:1 rather than a white button.
  primary: night.text,
  "primary-muted": alpha(night.text, 0.1),
  "primary-contrast": night.background,
  "secondary-muted": alpha(night.secondary, 0.6),
  accent: night.secondary,
  "accent-hover": night["secondary-hover"],
  "accent-muted": alpha(night.secondary, 0.6),
  "text-inverse": night.background,
  "border-interactive": night["text-secondary"],
  highlight: alpha(night.warning, 0.15),
};

// Sigil's light muted and subtle text are 3.4:1 and 2.4:1 on the background, under the 4.5:1 small
// text needs, and the chat, the charts, the controls, and pages write hints, metadata, counts, and
// step lists in them. Muted text here is 5.8:1 on the background and 4.56:1 on the darkest fill it
// sits on, a hovered button's or a highlighted menu item's; subtle text, a little lighter, 5.2:1 on
// the background and 4.56:1 on the sunken surface. Both stay lighter than the secondary text, 8.7:1.
//
// Sigil's green and orange are 3.8:1 and 3.2:1 on the background, and its red 4.3:1 on the sunken
// surface, yet a form's error, a failed step, a Diff's added and deleted line numbers, and a Diff
// mark's line numbers are text in them. These keep Sigil's green and orange hues, and the red is the
// chat's and the charts' (--s-chart-negative): each is 4.5:1 or more on the background, every
// surface, its own tint, and a Diff's lines and line numbers, the orange on a mark's tint too, and
// 3:1 or more on a button's fills and a highlighted ListRow's, where status dots and the context
// ring draw them. Dark mode's were already.
// src/theme.test.ts checks each on every surface.
const lightColors: Record<string, string> = {
  "text-muted": "oklch(0.51 0.0163 285.9285)", // #65656f
  "text-subtle": "oklch(0.535 0.0157 286.0072)", // #6c6c76
  success: "oklch(0.49 0.12 163.2254)", // #00754c, 5.8:1 (Sigil's #059669, 3.8:1)
  warning: "oklch(0.5 0.15 58.3183)", // #9f4600, 6.3:1 (Sigil's #d97706, 3.2:1)
  error: "oklch(0.5054 0.1905 27.52)", // #b91c1c, 6.5:1 (Sigil's #dc2626, 4.8:1)
};

// Each color keeps Sigil's light value, except those above, and takes the dark one above. Sigil allows only one value for
// success, warning, error, and info, so its dark mode had no red, orange, or green of its own; those
// four become light-dark() of the light color and the night one, as the code colors below do. Sigil
// wants the others as { light, dark }, and themeCss writes them as light-dark() too.
const sigilColors = defaultPreset.tokens.colors as unknown as Record<string, string | { light: string }>;
const colors = Object.fromEntries(
  Object.entries(darkColors).map(([name, dark]) => {
    const sigil = sigilColors[name];
    const light = lightColors[name] ?? (typeof sigil === "string" ? sigil : sigil.light);
    return [name, typeof sigil === "string" ? `light-dark(${light}, ${dark})` : { light, dark }];
  }),
) as unknown as DeepPartial<ColorTokens>;

// Sigil's code colors also have one value for both modes. In light-dark(), the page's color-scheme
// (light or dark as data-theme or the system says, in src/base.css) picks which value applies.
const sigilCode = defaultPreset.tokens.code;
const lightDark = (name: keyof typeof sigilCode, dark: string) => `light-dark(${sigilCode[name]}, ${dark})`;

// Sigil's syntax colors are Tailwind's 500 shades, 1.8:1 (yellow) to 3.7:1 (purple) on its light
// code background. These keep each one's hue and are darker, at least 4.6:1 on the code background,
// on added and deleted lines, and on a changed word's stronger tint within them (src/theme.test.ts).
const lightSyntax = {
  "comment-color": "oklch(0.463 0.0163 285.9285)", // #585862, the hue of Sigil's muted text
  "keyword-color": "oklch(0.4928 0.2325 303.9004)", // #8022c9, purple
  "string-color": "oklch(0.4467 0.13 149.5793)", // #006728, green
  "number-color": "oklch(0.4632 0.0977 86.0468)", // #715400, dark gold, also types
  "function-color": "oklch(0.4711 0.188 259.8145)", // #0352c2, blue
};
const syntax = (name: keyof typeof lightSyntax, dark: string) => `light-dark(${lightSyntax[name]}, ${dark})`;

// The charts' colors, light and dark, each at 4.5:1 or more on the background (src/viz/theme.test.ts).
// Sigil's chart tokens hold the first five series and the good and bad tone words; the rest have no
// key in Sigil's schema, so they follow its tokens in the same --s-chart-* group.
//   series-1 … 16: the categorical palette, neighbors apart in hue and lightness, and 3:1 or more
//     on the surface; marker shapes and numbers go with them, so color is never the only key.
//   positive, negative, warning, neutral: tone words, always written beside the mark.
//   heat: the color heatmap cells mix toward.
//   fill-danger, -warning, -neutral, -success: the treemap's tile fills (red, amber, gray, green),
//     strong enough to stand apart from a white page; fill-text: the labels on them, 4.5:1 or more on
//     each fill and on a busy tile's lighter stripes.
//   fill-accent, -accent-muted, -neutral-subtle: calm fills for a map whose tiles aren't alarms, such
//     as what can go (accent), what to check first (accent-muted), and the rest (neutral-subtle),
//     strongest to faintest in both modes.
const SERIES: [string, string][] = [
  ["#2971c6", "#6dadff"],
  ["#884103", "#ffb88d"],
  ["#068090", "#00c0d7"],
  ["#982649", "#feb2c0"],
  ["#078661", "#37c695"],
  ["#7d3488", "#f5acfe"],
  ["#687c02", "#a0b747"],
  ["#474aa9", "#bdc6ff"],
  ["#986600", "#de9c31"],
  ["#016083", "#88d6ff"],
  ["#b94739", "#f68675"],
  ["#016660", "#2be7db"],
  ["#ac4785", "#e885bf"],
  ["#0c6b0a", "#93e28c"],
  ["#8059bb", "#b995f6"],
  ["#675802", "#e4cb53"],
];
const series = (from: number, to: number) => Object.fromEntries(SERIES.slice(from, to).map((pair, i) => [`series-${from + i + 1}`, pair]));
const SIGIL_CHART: Record<string, [string, string]> = {
  ...series(0, 5),
  positive: ["#15803d", "#4ade80"],
  negative: ["#b91c1c", "#f87171"],
  neutral: ["#52525b", "#a1a1aa"],
};
const DITTO_CHART: Record<string, [string, string]> = {
  ...series(5, 16),
  warning: ["#b45309", "#fb923c"],
  heat: ["#2563eb", "#60a5fa"],
  "fill-danger": ["#fca5a5", "#991b1b"],
  "fill-warning": ["#fcd34d", "#92400e"],
  "fill-neutral": ["#d4d4d8", "#52525b"],
  "fill-success": ["#86efac", "#166534"],
  "fill-accent": ["#a5b4fc", "#4f46e5"],
  "fill-accent-muted": ["#dbe0fb", "#35326a"],
  "fill-neutral-subtle": ["#e4e4e7", "#3a3a40"],
  "fill-text": ["#18181b", "#fafafa"],
};

export const theme = mergePresets(
  defaultPreset,
  {
    colors,
    typography: { "font-display": text, "font-body": text, "heading-family": text, "font-mono": mono },
    code: {
      // The preset sets the code font a second time here.
      "font-family": mono,
      "selection-bg": lightDark("selection-bg", "color-mix(in srgb, var(--s-info) 25%, transparent)"),
      "comment-color": syntax("comment-color", "#aea7bc"), // lavender-gray, 8.0:1
      "keyword-color": syntax("keyword-color", "#e9aec4"), // rose, 10.0:1
      "string-color": syntax("string-color", "#a6c7a4"), // sage, 10.0:1
      "number-color": syntax("number-color", "#e9ce81"), // gold, also types, 12.0:1
      "function-color": syntax("function-color", "#f9b99c"), // peach, 11.0:1
    },
    // Sigil's card border names no color, so it took the text color: a bright white outline.
    borders: { "card-border": "1px solid var(--s-border)" },
    dataViz: Object.fromEntries(Object.entries(SIGIL_CHART).map(([name, [light, dark]]) => [name, `light-dark(${light}, ${dark})`])),
  },
  "default-katagami",
);

const generatedNote = "Generated by theme.ts with @sigil-ui/tokens; do not edit.";

// One :root block, each color in it once: Sigil writes a { light, dark } color's light value, and
// this writes light-dark() of both in its place. The page's color-scheme (light or dark as
// data-theme or the system says, in src/base.css) picks the value, on the root or on any element
// under a data-theme of its own. Ditto's chart colors close the block.
const themed = Object.entries(theme.tokens.colors as Record<string, string | { light: string; dark: string }>).filter(
  (entry): entry is [string, { light: string; dark: string }] => typeof entry[1] === "object",
);
const sigilCss = themed.reduce(
  (css, [name, { light, dark }]) => css.replace(`  --s-${name}: ${light};`, `  --s-${name}: light-dark(${light}, ${dark});`),
  compileToCss(theme.tokens, { selector: ":root", includeDark: false }).trimEnd(),
);
const dittoChart = Object.entries(DITTO_CHART).map(([name, [light, dark]]) => `  --s-chart-${name}: light-dark(${light}, ${dark});`);

export const themeCss = `/* ${generatedNote} */
${sigilCss.replace(/\n\}$/, `\n${dittoChart.join("\n")}\n}`)}
`;
