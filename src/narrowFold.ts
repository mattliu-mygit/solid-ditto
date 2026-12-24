import { createSignal, onSettled } from "solid-js";

/**
 * Whether a view is too narrow for a side column beside a readable one, as a plugin's page in
 * Prompting Time's pane in a small window, so the column folds to a rail rather than squeezing the
 * view until its text breaks a word per line. Pass the view's element to `observe`, as its `ref`;
 * a view drawn later, or a different element, is observed once its ref runs. The user may unfold
 * the column while the view is narrow (`open`), which lasts until they fold it (`close`) or the view
 * widens again. A hidden view measures 0 wide and keeps its fold.
 */
export function createNarrowFold(minRem: number) {
  const [narrow, setNarrow] = createSignal(false);
  const [opened, setOpened] = createSignal(false);
  let box: HTMLElement | undefined;
  let observer: ResizeObserver | undefined;
  onSettled(() => {
    observer = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentRect.width ?? 0;
      if (width === 0) return;
      const now = width < minRem * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
      setNarrow(now);
      if (!now) setOpened(false);
    });
    if (box) observer.observe(box);
    return () => observer?.disconnect();
  });
  return {
    /** Whether the view is narrower than `minRem`. */
    narrow,
    /** Whether the user unfolded the column while the view is narrow. */
    opened: () => narrow() && opened(),
    /** Whether to show the rail in place of the column: narrow, and not unfolded. */
    folded: () => narrow() && !opened(),
    /** Unfolds the column; does nothing while the view is wide, where the column shows anyway. */
    open: () => {
      if (narrow()) setOpened(true);
    },
    /** Folds the column again. */
    close: () => setOpened(false),
    /** Takes the view's element, as its `ref`. */
    observe: (element: HTMLElement) => {
      if (box && box !== element) observer?.unobserve(box);
      box = element;
      observer?.observe(element);
    },
  };
}
