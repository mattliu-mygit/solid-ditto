// Search over a settings form's fields, as VS Code's settings editor searches: the query splits on
// spaces, and a setting matches when every word, ignoring case, appears somewhere in its title,
// description, unit, choice options, its path joined with dots ("review.timeout_minutes") and with
// spaces ("review timeout minutes"), or the titles of the groups it sits in, the words in the same
// text or in different ones. A group whose own title and description between them hold every word
// keeps all its fields. Words are plain text, so "." and "(" match themselves. SettingsSearch draws
// the box, and Highlight marks the words in a field's label or hint or a group's title.
import { leafFields, type SettingField } from "./settingsForm";

export interface SettingsSearchResult {
  /** The fields that match, in their order, inside the groups they sit in; groups with no match are left out. */
  fields: SettingField[];
  /** How many settings (fields that aren't groups) match. */
  count: number;
  /** How many settings there are. */
  total: number;
  /** The query's words, lowercased, for Highlight; empty for an empty or blank query. */
  words: string[];
}

/** The fields that match `query`. An empty or blank query matches every field. */
export function searchSettingFields(fields: readonly SettingField[], query: string): SettingsSearchResult {
  const total = leafFields(fields).length;
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  if (words.length === 0) return { fields: [...fields], count: total, total, words };
  const matches = (texts: readonly (string | null)[]) => {
    // One line per text, so a word can't match across the end of one and the start of the next.
    const text = texts.filter((part) => part !== null).join("\n").toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const prune = (fields: readonly SettingField[], groups: readonly string[]): SettingField[] =>
    fields.flatMap((field): SettingField[] => {
      if (field.kind === "group") {
        if (matches([field.title, field.description])) return [field];
        const kept = prune(field.fields, [...groups, field.title]);
        return kept.length > 0 ? [{ ...field, fields: kept }] : [];
      }
      const unit = field.kind === "integer" || field.kind === "number" ? field.unit : null;
      const options = field.kind === "choice" || field.kind === "choices" ? field.options : [];
      const path = [field.path.join("."), field.path.join(" ").replace(/[_-]+/g, " ")];
      return matches([field.title, field.description, unit, ...options, ...path, ...groups]) ? [field] : [];
    });
  const kept = prune(fields, []);
  return { fields: kept, count: leafFields(kept).length, total, words };
}
