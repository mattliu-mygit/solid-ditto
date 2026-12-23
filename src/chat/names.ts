/** Words in model ids that read as capitals, such as gpt in gpt-6-sol. */
const ACRONYMS = new Set(["gpt", "swe"]);

const VERSION = /^\d{1,2}$/;

/**
 * A model's id in words, for a model no list names: the id split on "-", each word capitalized, a
 * short number after another joined by a dot, and a number after an acronym joined by "-". So
 * claude-opus-5-5-medium-fast reads "Claude Opus 5.5 Medium Fast" and gpt-6-sol-high-priority
 * "GPT-6 Sol High Priority". A long number, such as a date, stays its own word.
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
