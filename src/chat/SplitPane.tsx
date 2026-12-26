import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, createUniqueId, onSettled, Show, untrack } from "solid-js";
import { readStorage, writeStorage } from "../storage";

export interface SplitPaneProps {
  /** The main content, which takes the width the pane leaves. */
  children: JSX.Element;
  /** The pane the user resizes, such as the chat. */
  pane: JSX.Element;
  /** Which end the pane sits at: "end" (right, as a chat beside the page) or "start". */
  side: "start" | "end";
  /** The pane's width in pixels before the user resizes it, and after a double-click on the border. Default 400. */
  defaultSize?: number;
  /** The pane's narrowest width in pixels. Default 280. */
  minSize?: number;
  /** The pane's widest width in pixels; the main content's `mainMinSize` can hold it narrower. Default 720. */
  maxSize?: number;
  /** The main content's narrowest width in pixels: the pane never grows into it. Default 320. */
  mainMinSize?: number;
  /** Below this container width in pixels the pane stacks under (or, at "start", over) the main content, with no border to drag. Default 640. */
  stackBelow?: number;
  /** Remembers the width in localStorage under this key, read once when the split is drawn. Where storage throws, as in a sandboxed iframe, the width lasts while the split is on screen. */
  storageKey?: string;
  /** The user resized the pane, by dragging, a key, or a double-click: its new width in pixels. */
  onResize?: (size: number) => void;
  /**
   * Keeps the pane and its border in view while the main content scrolls: side by side, they stick
   * to the top of the scrolling view and are as tall as it, 100dvh unless `--sc-split-sticky-height`
   * says otherwise (with `--sc-split-sticky-top` below a fixed header), and the pane scrolls inside
   * itself. Stacked, nothing sticks. Default true.
   */
  sticky?: boolean;
  /** The border's accessible name. Default "Resize the side pane". */
  label?: string;
  /**
   * What the split does below `stackBelow`: "stack" (the default) puts the pane under (or, at
   * "start", over) the main content; "tabs" makes the two tabs, `mainLabel` and `paneLabel`, one
   * shown at a time; "cover" hides the pane behind a button named `paneLabel` that opens it over
   * the main content, which keeps its place and goes inert, with a Close button and Esc to close
   * it. In "tabs" and "cover" both parts stay drawn, so a draft or a scroll position lasts.
   */
  narrow?: "stack" | "tabs" | "cover";
  /** The pane's name: its tab, or the button that opens it, and its region. Default "Side pane". */
  paneLabel?: string;
  /** The main content's tab, in "tabs". Default "Page". */
  mainLabel?: string;
  /**
   * Whether the pane shows while narrow, in "tabs" and "cover". Leave it out for the split to keep
   * it, starting closed; pass it with `onPaneOpenChange` to keep it yourself.
   */
  paneOpen?: boolean;
  /** The pane opened or closed while narrow: by its tab, its button, Close, or Esc. */
  onPaneOpenChange?: (open: boolean) => void;
  /**
   * Draw the tabs ("tabs") or the open and Close buttons ("cover"). False when the page draws its
   * own, such as the pane as a tab beside its own tabs, and sets `paneOpen`; the focus still moves
   * as with the split's own. Default true.
   */
  narrowControls?: boolean;
  /** The split became narrower than `stackBelow`, or wide again, as the page may lay itself out differently. */
  onNarrowChange?: (narrow: boolean) => void;
  class?: string;
}

/** What a part's first control is, where the focus goes when the pane opens over the page. */
const FOCUSABLE = 'textarea, input:not([type="hidden"]), select, button, [href], [tabindex]:not([tabindex="-1"])';

/** The pane and the border, side by side, stuck to the top of the scrolling view and as tall as it. */
const STUCK = {
  position: "sticky",
  top: "var(--sc-split-sticky-top, 0px)",
  height: "calc(var(--sc-split-sticky-height, 100dvh) - var(--sc-split-sticky-top, 0px))",
  "align-self": "start",
} as const;

/** How far each Left or Right arrow moves the border. */
const KEY_STEP = 16;

/**
 * The main content and a pane beside it, such as a plugin's page and its chat, with a border the
 * user drags to resize the pane. The border is a focusable separator: Left and Right move it by 16
 * pixels, Home and End make the pane its narrowest and widest, and a double-click puts back
 * `defaultSize`. While the main content scrolls, the pane and the border stay in view (`sticky`).
 * In a container narrower than `stackBelow`, the two stack, the border goes, and nothing sticks.
 * Left and Right assume a left-to-right page.
 */
export function SplitPane(props: SplitPaneProps) {
  const id = createUniqueId();
  const min = () => props.minSize ?? 280;
  const initial = untrack(() => {
    const saved = props.storageKey === undefined ? undefined : Number(readStorage(props.storageKey!) ?? Number.NaN);
    return saved !== undefined && Number.isFinite(saved) ? saved : (props.defaultSize ?? 400);
  });
  // The width the user chose; the pane shows it within the bounds the container allows now, so a
  // window that narrows and widens again gives the pane back its width.
  const [size, setSize] = createSignal(initial);
  const [width, setWidth] = createSignal(0);
  const [dragging, setDragging] = createSignal(false);
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    if (!root || typeof ResizeObserver === "undefined") return;
    const target = root;
    setWidth(target.clientWidth);
    const observer = new ResizeObserver(() => setWidth(target.clientWidth));
    observer.observe(target);
    return () => observer.disconnect();
  });
  // A hidden split measures 0 wide; it neither stacks nor caps the pane by the main content.
  const stacked = () => width() > 0 && width() < (props.stackBelow ?? 640);
  const stuck = () => props.sticky !== false && !stacked();
  const max = createMemo(() => {
    const most = props.maxSize ?? 720;
    return width() > 0 ? Math.max(min(), Math.min(most, width() - (props.mainMinSize ?? 320))) : most;
  });
  const clamp = (value: number) => Math.round(Math.min(max(), Math.max(min(), value)));
  const shown = () => clamp(size());

  const resize = (next: number) => {
    const value = clamp(next);
    setSize(value);
    if (props.storageKey !== undefined) writeStorage(props.storageKey!, String(value));
    props.onResize?.(value);
  };
  // Moving the border right by `delta` pixels widens a pane at the start and narrows one at the end.
  const moved = (from: number, delta: number) => (props.side === "start" ? from + delta : from - delta);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft") resize(moved(shown(), -KEY_STEP));
    else if (event.key === "ArrowRight") resize(moved(shown(), KEY_STEP));
    else if (event.key === "Home") resize(min());
    else if (event.key === "End") resize(max());
    else return;
    event.preventDefault();
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    // Keeps the drag from selecting the text it passes over.
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture?.(event.pointerId);
    const [startX, startSize] = [event.clientX, shown()];
    setDragging(true);
    const move = (next: PointerEvent) => resize(moved(startSize, next.clientX - startX));
    const stop = () => {
      setDragging(false);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };
  const reset = () => {
    const value = clamp(props.defaultSize ?? 400);
    setSize(props.defaultSize ?? 400);
    if (props.storageKey !== undefined) writeStorage(props.storageKey!, null);
    props.onResize?.(value);
  };

  // Narrow, as tabs or a covering panel: which part shows, and where the focus goes.
  const mode = () => (stacked() ? (props.narrow ?? "stack") : "wide");
  const folding = () => mode() === "tabs" || mode() === "cover";
  const controls = () => props.narrowControls !== false;
  const [kept, setKept] = createSignal(false);
  const open = () => props.paneOpen ?? kept();
  const paneShown = () => !folding() || open();
  const mainShown = () => !folding() || mode() === "cover" || !open();
  let mainElement: HTMLDivElement | undefined;
  let paneElement: HTMLDivElement | undefined;
  let opener: HTMLButtonElement | undefined;
  let mainTab: HTMLButtonElement | undefined;
  let paneTab: HTMLButtonElement | undefined;
  /** The element in the split that had the focus last, while the focus is in the split. */
  let lastFocused: Element | null = null;
  /** Where the focus was when the pane opened over the page, to give it back on close. */
  let before: HTMLElement | null = null;
  const setOpen = (next: boolean) => {
    if (next === open()) return;
    if (next && mode() === "cover") {
      const active = document.activeElement;
      before = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    setKept(next);
    props.onPaneOpenChange?.(next);
  };
  createEffect(
    () => stacked(),
    (narrow, was) => {
      if (was !== undefined || narrow) props.onNarrowChange?.(narrow);
    },
  );
  // A part that hides with the focus in it, or goes inert, gives the focus to what took its place:
  // the pane opened over the page takes it to its first control; closed, it goes back to where it
  // was, or to the button that opens the pane; as tabs, it goes to the shown part's tab.
  createEffect(
    () => ({ mode: mode(), open: open(), paneShown: paneShown(), mainShown: mainShown() }),
    (now, was) => {
      if (!was || (now.mode === was.mode && now.open === was.open)) return;
      if (now.mode === "cover" && now.open && was.mode === "cover") {
        // The pane's own first control, else its Close button, else the pane.
        const controls = [...(paneElement?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
        (controls.find((element) => !element.closest(".sc-split-cover-bar")) ?? controls[0] ?? paneElement)?.focus();
        return;
      }
      // Only a focus inside the part that hid moves, so a page that loads or narrows with the
      // focus elsewhere keeps it there.
      const active = document.activeElement;
      const hiddenPart = !now.paneShown ? paneElement : !now.mainShown ? mainElement : undefined;
      const lost = (active === null || active === document.body) && !!lastFocused && (!lastFocused.isConnected || !!hiddenPart?.contains(lastFocused));
      if (!lost && !(hiddenPart && active && hiddenPart.contains(active))) return;
      if (now.mode === "cover") {
        const back = before?.isConnected ? before : (opener ?? null);
        before = null;
        back?.focus();
      } else if (now.mode === "tabs") (now.open ? paneTab : mainTab)?.focus();
    },
  );
  const onPaneKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || mode() !== "cover" || !open()) return;
    event.preventDefault();
    setOpen(false);
  };
  const onTabKeyDown = (event: KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const toPane = event.key === "End" || ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !open());
    const first = props.side === "start";
    // The tabs read in the parts' order: the pane first at "start".
    const pane = event.key === "Home" ? first : event.key === "End" ? !first : toPane;
    setOpen(pane);
    (pane ? paneTab : mainTab)?.focus();
  };
  const paneName = () => props.paneLabel ?? "Side pane";

  const main = (
    <div
      class="sc-split-main"
      id={`${id}-main`}
      ref={(element: HTMLDivElement) => (mainElement = element)}
      role={mode() === "tabs" && controls() ? "tabpanel" : undefined}
      aria-labelledby={mode() === "tabs" && controls() ? `${id}-main-tab` : undefined}
      hidden={!mainShown()}
      inert={mode() === "cover" && open() ? true : undefined}
    >
      {props.children}
    </div>
  );
  const pane = (
    <div
      class="sc-split-pane"
      id={`${id}-pane`}
      ref={(element: HTMLDivElement) => (paneElement = element)}
      role={mode() === "tabs" && controls() ? "tabpanel" : mode() === "cover" ? "region" : undefined}
      aria-labelledby={mode() === "tabs" && controls() ? `${id}-pane-tab` : undefined}
      aria-label={mode() === "cover" ? paneName() : undefined}
      tabindex={mode() === "cover" ? -1 : undefined}
      hidden={!paneShown()}
      style={stuck() || (mode() === "cover" && open()) ? { ...STUCK, "overflow-y": "auto" } : undefined}
      onKeyDown={onPaneKeyDown}
    >
      <Show when={mode() === "cover" && controls()}>
        <div class="sc-split-cover-bar">
          <span class="sc-split-cover-title">{paneName()}</span>
          <button type="button" class="sc-button" aria-label={`Close ${paneName()}`} onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      </Show>
      {props.pane}
    </div>
  );
  const tab = (part: "main" | "pane") => (
    <button
      type="button"
      role="tab"
      class="pt-tab sc-split-tab"
      id={`${id}-${part}-tab`}
      ref={(element: HTMLButtonElement) => (part === "main" ? (mainTab = element) : (paneTab = element))}
      aria-controls={`${id}-${part}`}
      aria-selected={(part === "pane") === open() ? "true" : "false"}
      tabindex={(part === "pane") === open() ? 0 : -1}
      onClick={() => setOpen(part === "pane")}
      onKeyDown={onTabKeyDown}
    >
      {part === "main" ? (props.mainLabel ?? "Page") : paneName()}
    </button>
  );
  const narrowControls = (
    <Show when={controls() && (mode() === "tabs" || mode() === "cover")}>
      <Show
        when={mode() === "tabs"}
        fallback={
          <button
            type="button"
            class="sc-button sc-split-open"
            ref={(element: HTMLButtonElement) => (opener = element)}
            aria-expanded={open() ? "true" : "false"}
            aria-controls={`${id}-pane`}
            hidden={open()}
            onClick={() => setOpen(true)}
          >
            {paneName()}
          </button>
        }
      >
        <div class="pt-tablist sc-split-tabs" role="tablist">
          {props.side === "start" ? [tab("pane"), tab("main")] : [tab("main"), tab("pane")]}
        </div>
      </Show>
    </Show>
  );
  // The border sits in a small region of its own, named as it is, so a page whose main content
  // and pane are its landmarks has no control outside them (axe's "region"); a landmark around the
  // pane would hold the pane's own, such as an aside, which must stay at the top level.
  const handle = (
    <div class="sc-split-handle-region" role="region" aria-label={props.label ?? "Resize the side pane"} hidden={stacked()} style={stuck() ? STUCK : undefined}>
      <div
        class="sc-split-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={props.label ?? "Resize the side pane"}
        aria-controls={`${id}-pane`}
        aria-valuenow={shown()}
        aria-valuemin={min()}
        aria-valuemax={max()}
        aria-valuetext={`${shown()} pixels wide`}
        tabindex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onDblClick={reset}
      />
    </div>
  );
  return (
    <div
      ref={(element: HTMLDivElement) => (root = element)}
      class={["sc-split", props.class]}
      data-side={props.side}
      data-stacked={stacked() ? "" : undefined}
      data-dragging={dragging() ? "" : undefined}
      data-narrow={folding() ? mode() : undefined}
      onFocusIn={(event: FocusEvent) => (lastFocused = event.target as Element)}
      onFocusOut={(event: FocusEvent) => {
        if (!root?.contains(event.relatedTarget as Node | null) && event.relatedTarget !== null) lastFocused = null;
      }}
      data-open={folding() && open() ? "" : undefined}
      style={{ "--sc-split-size": `${shown()}px` }}
    >
      {narrowControls}
      {props.side === "start" ? [pane, handle, main] : [main, handle, pane]}
    </div>
  );
}
