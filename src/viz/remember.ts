// A section's open state, kept under the app's key so it survives a reload. Plain Solid, no DOM.
import { createSignal, type Accessor } from "solid-js";
import { readStorage, writeStorage } from "../storage";

/** The reader's choice per key while the page is open, for when storage throws. */
const chosen = new Map<string, boolean>();
/** Keys a first_visit section has opened for while the page is open, for when storage throws. */
const seen = new Set<string>();

/**
 * Whether a section is open. Without a key, it starts as `initial` says and lasts while it is on
 * screen. With one, the reader's choice is kept in localStorage under it ("1" open, "0" folded),
 * and "first_visit" opens only when the key has nothing saved, saving "0" so later visits start
 * folded. Where storage throws, as on a page sandboxed to an opaque origin, the choice lasts while
 * the page is open, and "first_visit" opens once per page load.
 */
export function rememberedOpen(key: string | undefined, initial: "open" | "closed" | "first_visit"): [Accessor<boolean>, (open: boolean) => void] {
  if (key === undefined) return createSignal(initial !== "closed");
  const saved = readStorage(key);
  let start: boolean;
  if (chosen.has(key)) start = chosen.get(key)!;
  else if (saved === "1" || saved === "0") start = saved === "1";
  else if (initial === "first_visit") {
    start = !seen.has(key);
    seen.add(key);
    writeStorage(key, "0");
  } else start = initial === "open";
  const [open, setOpenNow] = createSignal(start);
  const setOpen = (next: boolean) => {
    setOpenNow(next);
    chosen.set(key, next);
    writeStorage(key, next ? "1" : "0");
  };
  return [open, setOpen];
}
