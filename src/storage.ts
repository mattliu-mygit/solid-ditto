// localStorage for a page that may have none: Prompting Time sandboxes a plugin's page to scripts
// only, which gives it an opaque origin, where reading localStorage throws a SecurityError.

/** The item localStorage keeps under key, or null when it has none or the page has no storage. */
export function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps value under key in localStorage, or removes the item for null; does nothing where the page has no storage or it is full. */
export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.localStorage.removeItem(key);
    else globalThis.localStorage.setItem(key, value);
  } catch {
    // The value lasts only in the caller's memory.
  }
}
