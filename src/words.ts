// Word search, as CommandPalette and searchSettingFields search: the query splits on spaces, and a
// text matches when every word, ignoring case, appears somewhere in it. Words are plain text, so
// "." and "(" match themselves.

/** The query's words, lowercased, each once; none for an empty or blank query. */
export const queryWords = (query: string): string[] => [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];

/** Whether every word appears in one of `texts`, the words in the same text or in different ones.
 * A word never spans the end of one text and the start of the next. */
export function matchesAllWords(words: readonly string[], texts: readonly (string | null | undefined)[]): boolean {
  const text = texts.filter((part) => part != null).join("\n").toLowerCase();
  return words.every((word) => text.includes(word));
}
