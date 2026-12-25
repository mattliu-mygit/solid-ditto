/** Words in model ids that read as capitals, such as gpt in gpt-6-sol. */
const ACRONYMS = new Set(["gpt", "swe"]);

const VERSION = /^\d{1,2}$/;

/**
 * A model's id in words, for a model no list names: the id split on "-", each word capitalized, a
 * short number after another joined by a dot, and a number after an acronym joined by "-". So
 * claude-opus-5-5-medium-fast reads "Claude Opus 5.5 Medium Fast" and gpt-6-sol-high-priority
 * "GPT-6 Sol High Priority". A long number, such as a date, stays its own word. The compact
 * AgentPicker's face names a model its AI's list doesn't have this way, then shortens it with
 * shortModel; a page naming a model as the face does, such as what Auto ran last turn, does the same.
 */
export function readableModel(id: string): string {
  const words: string[] = [];
  let last = "";
  for (const token of id.split("-").filter(Boolean)) {
    if (VERSION.test(token) && VERSION.test(last)) words[words.length - 1] += `.${token}`;
    else if (/^\d/.test(token) && ACRONYMS.has(last)) words[words.length - 1] += `-${token}`;
    else words.push(ACRONYMS.has(token) ? token.toUpperCase() : token.charAt(0).toUpperCase() + token.slice(1));
    last = token;
  }
  return words.join(" ");
}

/**
 * Leading words that only name a model's maker, such as Claude in "Claude Opus 5.5": the family
 * after it, Opus, Sonnet, or Haiku, already says whose model it is. Add a word here when a listed
 * model's label starts with another maker's name that its family repeats.
 */
const MAKER_WORDS = new Set(["Claude"]);

/**
 * A model's label without a leading maker word, for a narrow place, as the compact AgentPicker's
 * face writes the chosen model's label, listed or from readableModel: "Claude Opus 5.5 Medium Fast"
 * reads "Opus 5.5 Medium Fast". A label whose next word is a number keeps it, so "Claude 4" stays,
 * as does a label whose first word is its family, such as "GPT-6 Sol High".
 */
export function shortModel(label: string): string {
  const [first = "", ...rest] = label.split(" ");
  return MAKER_WORDS.has(first) && /^\p{L}/u.test(rest[0] ?? "") ? rest.join(" ") : label;
}

/** An MCP tool's name as the CLIs write it, `mcp__<server>__<tool>`, as a word of its own. */
const MCP_TOOL = /\bmcp__([\w-]+?)__([\w-]+)/g;

/**
 * A step's title with each MCP tool's name in words: its server, then the tool with its `_` and `-`
 * as spaces, so "mcp__golem__experiment_new" reads "golem · experiment new" and "Called
 * mcp__cua__get_window_state" "Called cua · get window state". Other titles stay as they are.
 */
export function toolWords(title: string): string {
  return title.replace(MCP_TOOL, (_, server: string, tool: string) => `${server} · ${tool.replace(/[_-]+/g, " ").trim()}`);
}

/** A count of tokens in a few characters: 850, 312k, 1M, 1.5M. */
export function formatTokens(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  // Under 999 500, so a count that would round to "1000k" reads "1M".
  if (tokens < 999_500) return `${Math.round(tokens / 1000)}k`;
  return `${Number((tokens / 1_000_000).toFixed(1))}M`;
}

/**
 * The sizes a "Compacts at" choice offers, in tokens, least first: `budgets`, and the chosen one
 * among them when they lack it, so a size set elsewhere still shows as chosen.
 */
export function budgetSizes(budgets: readonly number[], chosen: number | undefined): readonly number[] {
  return chosen === undefined || budgets.includes(chosen) ? budgets : [...budgets, chosen].sort((a, b) => a - b);
}

/** The model makers the compact picker groups models under, in the order it lists them. */
export const MAKERS = ["Anthropic", "OpenAI", "Google", "Cognition", "xAI", "Other"] as const;
export type Maker = (typeof MAKERS)[number];

/**
 * Whose model a family is, from the start of its id or label: claude, opus, sonnet, and haiku are
 * Anthropic's; gpt, codex, and o with a number (o3) OpenAI's; gemini Google's; swe Cognition's; grok
 * xAI's; anything else, such as a router like Fusion, Other. Add a prefix here when a CLI lists a
 * maker's model under a name these miss.
 */
export function makerOf(family: { id: string; label: string }): Maker {
  for (const name of [family.id, family.label].map((text) => text.toLowerCase())) {
    if (/^(claude|opus|sonnet|haiku)\b/.test(name)) return "Anthropic";
    if (/^(gpt|codex)|^o\d/.test(name)) return "OpenAI";
    if (name.startsWith("gemini")) return "Google";
    if (name.startsWith("swe")) return "Cognition";
    if (name.startsWith("grok")) return "xAI";
  }
  return "Other";
}
