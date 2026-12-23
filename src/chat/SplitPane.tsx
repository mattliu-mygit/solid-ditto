import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, createUniqueId, onSettled, untrack } from "solid-js";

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
  class?: string;
}

/** The pane and the border, side by side, stuck to the top of the scrolling view and as tall as it. */
const STUCK = {
  position: "sticky",
  top: "var(--sc-split-sticky-top, 0px)",
  height: "calc(var(--sc-split-sticky-height, 100dvh) - var(--sc-split-sticky-top, 0px))",
  "align-self": "start",
} as const;

/** How far each Left or Right arrow moves the border. */
const KEY_STEP = 16;

const stored = <T,>(use: () => T): T | undefined => {
  try {
    return use();
  } catch {
    return undefined;
  }
};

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
    const saved = props.storageKey === undefined ? undefined : Number(stored(() => globalThis.localStorage.getItem(props.storageKey!)) ?? Number.NaN);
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
    if (props.storageKey !== undefined) stored(() => globalThis.localStorage.setItem(props.storageKey!, String(value)));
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
    if (props.storageKey !== undefined) stored(() => globalThis.localStorage.removeItem(props.storageKey!));
    props.onResize?.(value);
  };

  const main = <div class="sc-split-main">{props.children}</div>;
  const pane = (
    <div class="sc-split-pane" id={`${id}-pane`} style={stuck() ? { ...STUCK, "overflow-y": "auto" } : undefined}>
      {props.pane}
    </div>
  );
  const handle = (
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
      hidden={stacked()}
      style={stuck() ? STUCK : undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onDblClick={reset}
    />
  );
  return (
    <div
      ref={(element: HTMLDivElement) => (root = element)}
      class={["sc-split", props.class]}
      data-side={props.side}
      data-stacked={stacked() ? "" : undefined}
      data-dragging={dragging() ? "" : undefined}
      style={{ "--sc-split-size": `${shown()}px` }}
    >
      {props.side === "start" ? [pane, handle, main] : [main, handle, pane]}
    </div>
  );
}
