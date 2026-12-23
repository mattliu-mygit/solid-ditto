/** Light or dark, as Prompting Time sends it to a plugin's page in its `theme` message. */
export type ThemeMode = "light" | "dark";

/**
 * Shows the page in `mode`: sets `data-theme` on the root element, whose color scheme src/base.css sets
 * from it, and every color in src/theme/sigil.css follows. Before the first call, the page follows the system's light or dark setting.
 * A plugin page calls it with the `mode` of each `theme` message Prompting Time sends.
 *
 * The colors change at once: transitions, such as a button's background, are off while they change.
 */
export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  if (root.dataset.theme === mode) return;
  root.toggleAttribute("data-theme-changing", true);
  root.dataset.theme = mode;
  // Reading layout makes the browser apply the new colors now, while transitions are still off.
  void root.offsetHeight;
  root.toggleAttribute("data-theme-changing", false);
}
